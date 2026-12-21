import { expect, test, vi } from "vitest"
import { footprint } from "../src/footprint"
import {
  clear,
  flagZ,
  lamps,
  limits,
  maxSpeed,
  monumentZ,
  Simulation,
  startZ,
  trackOffset,
} from "../src/game"
import { bridgeSouth, deckHeight, hallSteps, monumentCore } from "../src/terrain"

const north = { forward: 1, turn: 0, brake: false }
const east = { forward: 0, turn: 1, brake: false }

test.each([
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
])("input (%i, %i) moves immediately without turning the turret", (forward, turn) => {
  const car = new Simulation()
  car.heading = -2.4
  const azimuth = car.azimuth
  const speed = maxSpeed * 1.25
  const stride = speed / 60 / Math.hypot(forward, turn)
  car.stepOverhead({ forward, turn, brake: false }, 1 / 60, vi.fn(), 1.25)
  expect(car.x).toBeCloseTo(turn * stride, 9)
  expect(car.z).toBeCloseTo(startZ - forward * stride, 9)
  expect(car.heading).toBeCloseTo(Math.atan2(turn, forward), 9)
  expect(car.azimuth).toBe(azimuth)
  expect(car.speed).toBeCloseTo(speed, 9)
})

test("releasing the keys or braking stops both tracks without coasting", () => {
  const car = new Simulation()
  for (const stop of [
    { ...east, turn: 0 },
    { ...north, brake: true },
  ]) {
    car.stepOverhead(east, 0.25, vi.fn())
    const { x, z, heading, left, right } = car
    car.stepOverhead(stop, 0.5, vi.fn())
    expect(car).toMatchObject({ x, z, heading, left, right, speed: 0, turnRate: 0 })
  }
})

test("a long strafe crushes only props under a track and only once", () => {
  const car = new Simulation()
  car.props = [startZ, startZ + trackOffset].map((z) => ({ x: 6, z, kind: "cone", crushed: false }))
  const crush = vi.fn()
  car.stepOverhead(east, 1, crush)
  expect(car.left).toBeCloseTo(maxSpeed)
  expect(car.right).toBeCloseTo(maxSpeed)
  car.stepOverhead({ ...east, turn: -1 }, 1, crush)
  expect(crush.mock.calls).toEqual([[1]])
})

test("driving east knocks down the practice shed once, when the hull reaches its wall", () => {
  const car = Object.assign(new Simulation(), { x: 6, z: -15.5 })
  const shed = car.props.findIndex((prop) => prop.practiceShed)
  const crush = vi.fn()
  car.stepOverhead(east, 0.1, crush)
  expect(crush).not.toHaveBeenCalled()
  car.stepOverhead(east, 0.01, crush)
  expect(crush.mock.calls).toEqual([[shed]])
  car.stepOverhead(east, 1, crush)
  car.stepOverhead({ ...east, turn: -1 }, 1, crush)
  expect(crush).toHaveBeenCalledTimes(1)
})

test.each([10, 30, 60, 144, 240])(
  "a diagonal hit topples the pole without slowing or drifting at %i FPS",
  (fps) => {
    for (const turn of [-1, 1]) {
      const car = Object.assign(new Simulation(), { x: -1.5 * turn, z: flagZ + 4 })
      const input = { ...north, turn }
      const crush = vi.fn()
      for (let i = 0; i < fps; i++) car.stepOverhead(input, 1 / fps, crush)
      expect(car.flagFallAngle).toBeDefined()
      expect(car.speed).toBe(maxSpeed)
      expect(car.x * turn).toBeCloseTo(-1.5 + maxSpeed / Math.SQRT2, 9)
      expect(car.z).toBeCloseTo(flagZ + 4 - maxSpeed / Math.SQRT2, 9)
      expect(car.left).toBeCloseTo(maxSpeed, 9)
      expect(car.right).toBe(car.left)
      const { z } = car
      car.stepOverhead({ ...input, turn: -turn, forward: -1 }, 0.1, crush)
      expect(car.z).toBeGreaterThan(z)
      car.reset()
      expect(car.flagFallAngle).toBeUndefined()
      expect(car).toMatchObject({ x: 0, z: startZ, speed: 0, left: 0, right: 0 })
    }
  },
)

test.each([10, 60, 144])(
  "a glancing hit with the body corner knocks down the pole at %i FPS",
  (fps) => {
    const offset = 1.81
    const car = Object.assign(new Simulation(), {
      x: (offset - 5) / Math.SQRT2,
      z: flagZ + (offset + 5) / Math.SQRT2,
    })
    const input = { ...north, turn: 1 }
    const crush = vi.fn()
    for (let i = 0; i < fps; i++) car.stepOverhead(input, 1 / fps, crush, 1.25)
    expect(car.flagFallAngle).toBeDefined()
    expect(car.speed).toBe(maxSpeed * 1.25)
    expect((car.x + car.z - flagZ) / Math.SQRT2).toBeCloseTo(offset, 9)
    expect(clear(car.x, car.z, car.heading)).toBe(true)
  },
)

test.each([10, 60, 144])("a clear diagonal past the pole does not drift at %i FPS", (fps) => {
  const car = Object.assign(new Simulation(), { x: -6.7, z: flagZ + 4 })
  const input = { ...north, turn: 1 }
  const crush = vi.fn()
  for (let i = 0; i < fps; i++) car.stepOverhead(input, 1 / fps, crush)
  expect(car.flagFallAngle).toBeUndefined()
  expect(car.x).toBeCloseTo(-6.7 + maxSpeed / Math.SQRT2, 9)
  expect(car.z).toBeCloseTo(flagZ + 4 - maxSpeed / Math.SQRT2, 9)
  expect(car.left).toBeCloseTo(maxSpeed, 9)
})

test("diagonal input slides along the hall wall and can turn away", () => {
  const edge = limits.east - footprint(Math.PI / 4).halfX
  const car = Object.assign(new Simulation(), { x: edge - 0.1, z: hallSteps.z })
  car.stepOverhead({ ...north, turn: 1 }, 1, vi.fn())
  expect(car.x).toBeCloseTo(edge, 5)
  expect(car.ground.height).toBeGreaterThan(0)
  expect(car.z).toBeCloseTo(hallSteps.z - maxSpeed / Math.SQRT2)
  car.stepOverhead({ ...east, turn: -1 }, 0.25, vi.fn())
  expect(car.x).toBeCloseTo(edge - maxSpeed / 4, 5)
})

test("a blocked turn beside the monument still permits moving away", () => {
  const edge = monumentCore.width / 2
  const car = Object.assign(new Simulation(), { x: edge + 1.8, z: monumentZ, heading: 0 })
  car.stepOverhead({ ...east, turn: -1 }, 2, vi.fn())
  expect(car.x).toBeCloseTo(edge + 1.75, 5)
  expect(car.speed).toBe(0)
  expect(clear(car.x, car.z, car.heading)).toBe(true)
  const stop = car.x
  car.stepOverhead(east, 1 / 60, vi.fn())
  expect(car.x).toBeCloseTo(stop + maxSpeed / 60)
  expect(clear(car.x, car.z, car.heading)).toBe(true)
  car.stepOverhead(east, 0.25, vi.fn())
  expect(car.heading).toBeCloseTo(Math.PI / 2)
})

test("the avenue rails fall but the narrow bridge edge still blocks travel", () => {
  const car = Object.assign(new Simulation(), { x: 13, z: -67 })
  car.stepOverhead(north, 1.5, vi.fn())
  expect(car.z).toBeLessThan(bridgeSouth)
  expect(car.ground.height).toBeCloseTo(deckHeight(car.z))
  expect(car.ground.tilt).toBeGreaterThan(0)
  car.stepOverhead(east, 2, vi.fn())
  expect(car.x + 3.05).toBeCloseTo(16.1, 5)
  expect(car.speed).toBe(0)
  expect(clear(car.x, car.z, car.heading)).toBe(true)
  expect(new Set([...car.brokenRails.keys()].map((rail) => rail.kind))).toEqual(
    new Set(["avenue", "bridge"]),
  )
  car.stepOverhead({ ...north, forward: -1 }, 2, vi.fn())
  expect(car.z).toBeGreaterThan(bridgeSouth)
  expect(car.ground).toEqual({ height: 0, tilt: 0, roll: 0 })
})

test("Wangfujing turns north past the bridge latitude but stops at the street edge", () => {
  const car = Object.assign(new Simulation(), { x: 1180, z: -40 })
  car.stepOverhead(east, 1.5, vi.fn())
  expect(car.x).toBeCloseTo(1198, 8)
  car.stepOverhead(north, 8, vi.fn())
  expect(car.z).toBeCloseTo(-136, 8)
  expect(car.speed).toBe(maxSpeed)
  car.stepOverhead(east, 2, vi.fn())
  expect(car.x).toBeGreaterThan(1204)
  expect(car.speed).toBe(0)
  expect(clear(car.x, car.z, car.heading)).toBe(true)
  expect(clear(car.x + 0.00001, car.z, car.heading)).toBe(false)
  car.stepOverhead({ ...east, turn: -1 }, 0.25, vi.fn())
  expect(car.speed).toBe(maxSpeed)
})

test("strafing across the plaza flattens flowers and knocks down a streetlight", () => {
  const car = Object.assign(new Simulation(), { x: 31, z: -7 })
  car.stepOverhead(east, 1.5, vi.fn())
  expect(car.x).toBeCloseTo(49)
  expect(car.crushedFlowers.size).toBeGreaterThan(0)
  const lamp = lamps.findIndex(({ x, z }) => x === 46 && z === -7)
  expect(car.brokenLamps.has(lamp)).toBe(true)
})
