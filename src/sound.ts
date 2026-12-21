import type { CombatCue } from "./pulse"
import type { SurfaceKind } from "./surfaces"

const contacts: Record<SurfaceKind, [frequency: number, rate: number, level: number]> = {
  masonry: [1800, 0.8, 0.72],
  pavement: [680, 0.58, 1.1],
  foliage: [3500, 0.54, 0.38],
  wood: [1150, 1, 1],
  plastic: [355, 1, 1],
}

export class Engine {
  private effects = new Set<AudioScheduledSourceNode>()
  private context?: AudioContext
  private motor?: OscillatorNode
  private volume?: GainNode
  private master?: GainNode
  private effectsGain?: GainNode
  private masterLevel = 1
  private effectsLevel = 1
  private noise?: AudioBuffer
  private lastBurst = -Infinity
  private nextCue = 0
  private cuePriority = 0
  enabled = true

  setVolume(master: number, effects: number) {
    this.masterLevel = master / 100
    this.effectsLevel = effects / 100
    this.applyVolume()
  }
  private applyVolume() {
    if (!this.context || !this.master || !this.effectsGain) return
    const t = this.context.currentTime
    this.master.gain.setTargetAtTime(this.enabled ? this.masterLevel : 0, t, 0.015)
    this.effectsGain.gain.setTargetAtTime(this.effectsLevel, t, 0.015)
  }
  unlock() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.context) {
      let ctx: AudioContext
      try {
        ctx = new AudioContext()
      } catch {
        // Audio output may be temporarily unavailable. Retry on the next gesture.
        return
      }
      this.context = ctx
      this.motor = ctx.createOscillator()
      this.motor.type = "sawtooth"
      const filter = ctx.createBiquadFilter()
      filter.frequency.value = 190
      this.volume = ctx.createGain()
      this.volume.gain.value = 0
      this.master = ctx.createGain()
      this.master.gain.value = this.masterLevel
      this.effectsGain = ctx.createGain()
      this.effectsGain.gain.value = this.effectsLevel
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -17
      limiter.knee.value = 9
      limiter.ratio.value = 8
      limiter.attack.value = 0.004
      limiter.release.value = 0.13
      limiter.connect(this.master).connect(ctx.destination)
      this.motor.connect(filter).connect(this.volume).connect(limiter)
      this.effectsGain.connect(limiter)
      this.motor.start()
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.35, ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++)
        data[i] = (Math.random() - 0.5) * (1 - i / data.length) ** 4
    }
    if (this.context.state !== "running") void this.context.resume().catch(() => {})
  }
  toggle() {
    this.enabled = !this.enabled
    if (this.enabled) this.unlock()
    else this.stop()
    this.applyVolume()
  }
  update(speed: number) {
    if (!this.enabled || !this.context || !this.motor || !this.volume) return
    const t = this.context.currentTime
    this.motor.frequency.setTargetAtTime(29 + speed * 3.1 + Math.sin(61 * t) * 1.2, t, 0.054)
    this.volume.gain.setTargetAtTime(0.075 + speed * 0.009, t, 0.03)
  }
  stop() {
    for (const source of this.effects) source.stop()
    this.effects.clear()
    this.lastBurst = -Infinity
    this.nextCue = 0
    if (this.volume && this.context)
      this.volume.gain.setTargetAtTime(0, this.context.currentTime, 0.02)
  }
  private startEffect(source: AudioScheduledSourceNode, when: number) {
    this.effects.add(source)
    source.onended = () => this.effects.delete(source)
    source.start(when)
  }
  autoBurst() {
    if (!this.enabled || !this.context) return
    const t = this.context.currentTime
    if (t - this.lastBurst < 0.065) return
    this.lastBurst = t
    this.playNoise(1600, 2.8, 0.35)
  }
  enemy(kind: CombatCue) {
    if (!this.enabled || !this.context) return
    const t = this.context.currentTime
    // Let a kill cut through automatic hits without layering a sound per victim.
    const priority = kind === "multi" ? 3 : kind === "hit" ? 1 : 2
    if (t < this.nextCue && priority <= this.cuePriority) return
    this.nextCue = t + 0.12
    this.cuePriority = priority
    if (kind === "crush") {
      this.playNoise(410, 0.43, 1.3)
      this.playNoise(1150, 0.8, 0.86, 0.06)
    } else {
      this.playNoise(2450, 1.9, 0.75)
      if (kind !== "hit") this.playNoise(780, 0.72, 1.15, 0.024)
      if (kind === "multi") this.playNoise(370, 0.37, 1.65, 0.085)
    }
  }
  burst() {
    const ctx = this.context
    if (!this.enabled || !ctx || !this.effectsGain) return
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    const t = ctx.currentTime
    const rapid = t - this.lastBurst < 0.5
    this.lastBurst = t
    tone.frequency.setValueAtTime(158, t)
    tone.frequency.exponentialRampToValueAtTime(61, t + 0.09)
    tone.frequency.exponentialRampToValueAtTime(37, t + 0.5)
    gain.gain.setValueAtTime(0.001, t)
    gain.gain.linearRampToValueAtTime(rapid ? 0.36 : 0.48, t + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.62)
    tone.connect(gain).connect(this.effectsGain)
    this.startEffect(tone, t)
    tone.stop(t + 0.63)
    this.playNoise(2700, 1.4, 1)
    this.playNoise(360, rapid ? 0.6 : 0.31, rapid ? 1 : 1.55, 0.027)
  }
  bookBlast() {
    // A sharp crack, then a rolling low rumble that outlasts the fireball.
    this.playNoise(4200, 1.8, 0.84)
    this.playNoise(920, 0.48, 1.65, 0.018)
    this.playNoise(225, 0.14, 2.35, 0.06)
  }
  crush(kind: "wood" | "soil") {
    if (kind === "wood") {
      this.playNoise(320, 0.64, 0.78)
      this.playNoise(2400, 1.75, 0.55, 0.025)
      this.playNoise(1350, 1.2, 0.44, 0.115)
    } else {
      this.playNoise(580, 0.86, 0.36)
      this.playNoise(2850, 1.45, 0.14, 0.055)
    }
  }
  impact(kind: SurfaceKind) {
    this.playNoise(...contacts[kind])
  }
  private playNoise(frequency: number, rate: number, level: number, delay = 0) {
    const ctx = this.context
    if (!this.enabled || !ctx || !this.effectsGain || !this.noise) return
    const source = ctx.createBufferSource()
    source.buffer = this.noise
    source.playbackRate.value = rate
    const filter = ctx.createBiquadFilter()
    filter.frequency.value = frequency
    const gain = ctx.createGain()
    gain.gain.value = level
    source.connect(filter).connect(gain).connect(this.effectsGain)
    this.startEffect(source, ctx.currentTime + delay)
  }
}
