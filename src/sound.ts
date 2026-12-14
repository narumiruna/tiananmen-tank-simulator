export class Engine {
  private context?: AudioContext
  private motor?: OscillatorNode
  private volume?: GainNode
  private noise?: AudioBuffer
  enabled = false

  toggle() {
    if (!this.context) {
      const ctx = new AudioContext()
      this.context = ctx
      this.motor = ctx.createOscillator()
      this.motor.type = "sawtooth"
      const filter = ctx.createBiquadFilter()
      filter.frequency.value = 190
      this.volume = ctx.createGain()
      this.volume.gain.value = 0
      this.motor.connect(filter).connect(this.volume).connect(ctx.destination)
      this.motor.start()
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.35, ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++)
        data[i] = (Math.random() - 0.5) * (1 - i / data.length) ** 4
    }
    this.enabled = !this.enabled
    if (this.enabled) void this.context.resume()
    else this.stop()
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
    if (!this.enabled || !ctx) return
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    const t = ctx.currentTime
    tone.frequency.setValueAtTime(205, t)
    tone.frequency.exponentialRampToValueAtTime(42, t + 0.22)
    gain.gain.setValueAtTime(0.48, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4)
    tone.connect(gain).connect(ctx.destination)
    tone.start()
    tone.stop(t + 0.41)
    this.impact(false)
  }
  impact(wood: boolean) {
    const ctx = this.context
    if (!this.enabled || !ctx || !this.noise) return
    const source = ctx.createBufferSource()
    source.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.frequency.value = wood ? 1150 : 355
    source.connect(filter).connect(ctx.destination)
    source.start()
  }
}
