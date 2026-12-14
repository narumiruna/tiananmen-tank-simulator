export class Engine {
  private context?: AudioContext
  private motor?: OscillatorNode
  private volume?: GainNode
  private master?: GainNode
  private noise?: AudioBuffer
  enabled = true

  unlock() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.context) {
      const ctx = new AudioContext()
      this.context = ctx
      this.motor = ctx.createOscillator()
      this.motor.type = "sawtooth"
      const filter = ctx.createBiquadFilter()
      filter.frequency.value = 190
      this.volume = ctx.createGain()
      this.volume.gain.value = 0
      this.master = ctx.createGain()
      this.master.connect(ctx.destination)
      this.motor.connect(filter).connect(this.volume).connect(this.master)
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
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(Number(this.enabled), this.context.currentTime, 0.015)
    }
  }
  update(speed: number) {
    if (!this.enabled || !this.context || !this.motor || !this.volume) return
    const t = this.context.currentTime
    this.motor.frequency.setTargetAtTime(29 + speed * 3.1 + Math.sin(61 * t) * 1.2, t, 0.054)
    this.volume.gain.setTargetAtTime(0.075 + speed * 0.009, t, 0.03)
  }
  stop() {
    if (this.volume && this.context)
      this.volume.gain.setTargetAtTime(0, this.context.currentTime, 0.02)
  }
  burst() {
    const ctx = this.context
    if (!this.enabled || !ctx || !this.master) return
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    const t = ctx.currentTime
    tone.frequency.setValueAtTime(205, t)
    tone.frequency.exponentialRampToValueAtTime(42, t + 0.22)
    gain.gain.setValueAtTime(0.28, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4)
    tone.connect(gain).connect(this.master)
    tone.start()
    tone.stop(t + 0.41)
    this.impact(false)
  }
  impact(wood: boolean) {
    const ctx = this.context
    if (!this.enabled || !ctx || !this.master || !this.noise) return
    const source = ctx.createBufferSource()
    source.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.frequency.value = wood ? 1150 : 355
    source.connect(filter).connect(this.master)
    source.start()
  }
}
