import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { instruments } from "../src/hud"

afterEach(() => {
  vi.unstubAllGlobals()
})

function speedometer() {
  const gear = { textContent: "N" }
  const speed = { textContent: "0" }
  const meter = { style: { width: "5%" } }
  // The compass and minimap share this update but don't affect the readout.
  const context = new Proxy(
    { createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  )
  const canvas = { getContext: () => context }
  const elements = new Map<string, object>([
    ["#gear", gear],
    ["#speed", speed],
    ["#meter", meter],
    ["#map", canvas],
    ["#compass", canvas],
  ])
  vi.stubGlobal("document", {
    querySelector: (selector: string) => elements.get(selector),
    createElement: () => canvas,
  })
  const hud = instruments()
  const labels = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
  return (car: Simulation) => {
    hud(car, 0, labels)
    return [gear.textContent, speed.textContent, meter.style.width]
  }
}

test.each([-1, 1])("gear changes when reversing at a displayed 1 km/h (sign %i)", (sign) => {
  const read = speedometer()
  const car = new Simulation()
  const drive = (forward: number) => car.step({ forward, turn: 0, brake: false }, 1 / 12, () => {})
  drive(sign)
  expect(car.speed).toBeCloseTo((sign * 47) / 120, 10)
  expect(read(car)).toEqual([sign > 0 ? "D" : "R", "1", "5%"])
  drive(-sign)
  expect(car.speed).toBeCloseTo((-sign * 2491) / 12000, 10)
  expect(read(car)).toEqual([sign > 0 ? "R" : "D", "1", "5%"])
  car.reset()
  expect(read(car)).toEqual(["N", "0", "5%"])
})

test("neutral ends at half a km/h in either direction", () => {
  const read = speedometer()
  const car = new Simulation()
  for (const sign of [1, -1]) {
    car.speed = sign * (5 / 36 - 1e-9)
    expect(read(car)).toEqual(["N", "0", "5%"])
    car.speed = sign * (5 / 36)
    expect(read(car)).toEqual([sign > 0 ? "D" : "R", "1", "5%"])
  }
  car.speed = 12
  expect(read(car)).toEqual(["D", "43", "100%"])
  car.step({ forward: -1, turn: 0, brake: false }, 0.1, () => {})
  expect(read(car)).toEqual(["D", "40", "95%"])
})
