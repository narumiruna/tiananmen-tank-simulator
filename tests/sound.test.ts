import { afterEach, expect, test, vi } from "vitest"
import { Engine } from "../src/sound"

afterEach(() => vi.unstubAllGlobals())

class NodeStub {
  output?: NodeStub
  connect(node: NodeStub) {
    this.output = node
    return node
  }
  get level(): number {
    return this.gain.value * (this.output?.level ?? 1)
  }
  frequency = {
    value: 0,
    setTargetAtTime() {},
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  }
  gain = {
    value: 1,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime(value: number) {
      this.value = value
    },
  }
}

class Source extends NodeStub {
  start = vi.fn()
  stop = vi.fn()
  onended?: () => void
  playbackRate = { value: 1 }
}

test("unavailable audio output does not block play or change the mute preference", () => {
  let attempts = 0
  class AudioContext {
    constructor() {
      attempts++
      throw new DOMException("No audio output", "NotSupportedError")
    }
  }
  vi.stubGlobal("window", { AudioContext })
  vi.stubGlobal("AudioContext", AudioContext)
  const sound = new Engine()
  sound.unlock()
  expect(sound.enabled).toBe(true)
  sound.update(10)
  sound.bookBlast()
  sound.stop()
  sound.toggle()
  sound.unlock()
  expect(sound.enabled).toBe(false)
  expect(attempts).toBe(1)
  sound.toggle()
  expect(sound.enabled).toBe(true)
  expect(attempts).toBe(2)
})

function fixture() {
  const sources: Source[] = []
  function source() {
    const node = new Source()
    sources.push(node)
    return node
  }
  class AudioContext {
    state = "running"
    currentTime = 0
    createBuffer = () => ({ getChannelData: () => new Float32Array(1) })
    createOscillator = source
    createBufferSource = source
    createGain = () => new NodeStub()
    createBiquadFilter = () => new NodeStub()
    createDynamicsCompressor = () =>
      Object.assign(new NodeStub(), {
        threshold: {},
        knee: {},
        ratio: {},
        attack: {},
        release: {},
      })
  }
  vi.stubGlobal("window", { AudioContext })
  vi.stubGlobal("AudioContext", AudioContext)
  return { sound: new Engine(), sources }
}

test("master scales all audio; effects scale the first audition but not the motor", () => {
  const { sound, sources } = fixture()
  sound.setVolume(50, 25)
  expect(sources).toHaveLength(0)
  sound.unlock()
  sound.burst()
  const [motor, tone, attack, tail] = sources
  expect(motor.level).toBe(0)
  expect(tone.level).toBeCloseTo(0.5 * 0.25)
  expect(attack.level).toBeCloseTo(0.5 * 0.25)
  expect(tail.level).toBeCloseTo(1.55 * 0.5 * 0.25)

  sound.update(10)
  const engineLevel = motor.level
  expect(engineLevel).toBeGreaterThan(0)
  sound.setVolume(50, 0)
  expect(motor.level).toBe(engineLevel)
  for (const node of [tone, attack, tail]) expect(node.level).toBe(0)
  sound.setVolume(100, 100)
  expect(motor.level).toBeCloseTo(engineLevel * 2)
  expect(tone.level).toBe(1)
  sound.setVolume(0, 100)
  for (const node of sources) expect(node.level).toBe(0)
})

test("auditioning while paused does not restart the motor", () => {
  const { sound, sources } = fixture()
  sound.unlock()
  sound.update(10)
  const [motor] = sources
  expect(motor.level).toBeGreaterThan(0)
  sound.stop()
  sound.setVolume(80, 75)
  sound.unlock()
  sound.burst()
  expect(sources).toHaveLength(4)
  expect(motor.level).toBe(0)
  expect(sources[1].level).toBeCloseTo(0.8 * 0.75)
})

test("editing both levels while muted stays silent and restores the new mix on unmute", () => {
  const { sound, sources } = fixture()
  sound.unlock()
  sound.burst()
  sound.toggle()
  sound.setVolume(40, 50)
  sound.unlock()
  sound.burst()
  expect(sound.enabled).toBe(false)
  expect(sources).toHaveLength(4)
  expect(sources[1].level).toBe(0)
  sound.toggle()
  sound.burst()
  expect(sources[4].level).toBeCloseTo(0.4 * 0.5)
})

test("book explosions overlap cannon fire and respect stop and mute", () => {
  const { sound, sources } = fixture()
  sound.unlock()
  sound.burst()
  const cannon = sources.slice(1)
  sound.bookBlast()
  const blast = sources.slice(1 + cannon.length)
  expect(blast).toHaveLength(3)
  expect(blast[0].start).toHaveBeenCalledWith(0)
  expect(blast[2].start).toHaveBeenCalledWith(0.06)
  expect(blast[2].playbackRate.value).toBeLessThan(cannon[2].playbackRate.value)
  for (const node of cannon.slice(1)) expect(node.stop).not.toHaveBeenCalled()
  sound.stop()
  for (const node of blast) expect(node.stop).toHaveBeenCalledOnce()
  sound.bookBlast()
  sound.toggle()
  for (const node of sources.slice(-3)) expect(node.stop).toHaveBeenCalledOnce()
  const before = sources.length
  sound.bookBlast()
  expect(sources).toHaveLength(before)
})

test("stop cancels playing and scheduled effects, but not the motor or finished effects", () => {
  const { sound, sources } = fixture()
  sound.unlock()
  sound.burst()
  expect(sources).toHaveLength(4)
  const [motor, tone, attack, tail] = sources
  expect(tail.start).toHaveBeenCalledWith(0.027)
  sound.stop()
  expect(motor.stop).not.toHaveBeenCalled()
  for (const node of [tone, attack, tail]) expect(node.stop).toHaveBeenLastCalledWith()
  sound.impact("wood")
  sound.impact("plastic")
  sources[4].onended?.()
  sound.stop()
  expect(sources[4].stop).not.toHaveBeenCalled()
  expect(sources[5].stop).toHaveBeenCalledOnce()
  expect(tail.stop).toHaveBeenCalledOnce()
  sound.crush("wood")
  sound.crush("soil")
  expect(sources).toHaveLength(11)
  sound.toggle()
  for (const node of sources.slice(6)) expect(node.stop).toHaveBeenCalledOnce()
  sound.crush("wood")
  sound.crush("soil")
  expect(sources).toHaveLength(11)
})
