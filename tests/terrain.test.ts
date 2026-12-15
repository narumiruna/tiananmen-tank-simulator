import * as T from "three"
import { expect, test, vi } from "vitest"
import { positionCamera } from "../src/camera"
import { limits, Simulation } from "../src/game"
import { createRailMeshes } from "../src/rail-mesh"
import { bridgeSouth, bridges, deckHeight } from "../src/terrain"

function start(x: number, z: number, heading = 0) {
  return Object.assign(new Simulation(), { x, z, heading })
}

function drive(car: Simulation, seconds: number, forward = 1, turn = 0) {
  car.step({ forward, turn, brake: false }, seconds, vi.fn())
}

test.each(bridges)("drive up and down the bridge at x=$x, then back onto the avenue", ({ x }) => {
  const car = start(x, -60)
  drive(car, 3.2)
  expect(car.z).toBeLessThan(bridgeSouth)
  expect(car.ground.tilt).toBeGreaterThan(0)
  expect(car.ground.height).toBeCloseTo(deckHeight(car.z))
  const broken = [...car.brokenRails.keys()]
  expect(broken.length).toBeGreaterThan(0)
  expect(broken.every((rail) => rail.kind === "avenue")).toBe(true)
  drive(car, 0.5)
  expect(car.ground.height).toBeGreaterThan(0.64)
  drive(car, 2)
  expect(car.z).toBeCloseTo(limits.north, 5)
  expect(car.speed).toBe(0)
  expect(car.ground.tilt).toBeLessThan(0)
  const camera = new T.PerspectiveCamera(47, 16 / 9)
  positionCamera(camera, car, Math.PI, { high: false, zoom: 1, height: 0 })
  expect(camera.position.toArray().every(Number.isFinite)).toBe(true)
  expect(camera.position.z).toBeGreaterThan(-98)
  drive(car, 6, -1)
  expect(car.z).toBeGreaterThan(-70)
  expect(car.ground).toEqual({ height: 0, tilt: 0 })
  expect([...car.brokenRails.keys()]).toEqual(broken)
})

test("the riverbank and deck edges still stop the vehicle after the rail falls", () => {
  const bank = start(7, -60)
  drive(bank, 6)
  expect(bank.z).toBeGreaterThan(bridgeSouth)
  expect(bank.speed).toBe(0)
  expect(bank.brokenRails.size).toBeGreaterThan(0)
  const car = start(13, -87, Math.PI / 2)
  drive(car, 2)
  expect([...car.brokenRails.keys()].some((r) => r.kind === "bridge")).toBe(true)
  expect(car.x).toBeCloseTo(14.35, 5)
  expect(car.speed).toBe(0)
  drive(car, 0.5, -1)
  expect(car.x).toBeLessThan(14)
})

test.each([-1, 1])("side %i: only the nearby garden panels fall, not the flower bed", (side) => {
  const car = start(side * 21, -10, (side * Math.PI) / 2)
  drive(car, 3)
  expect(Math.abs(car.x)).toBeCloseTo(31.1, 5)
  expect(car.speed).toBe(0)
  const broken = [...car.brokenRails.keys()]
  expect(broken).toHaveLength(2)
  expect(broken.every((r) => r.kind === "garden" && Math.sign(r.x) === side)).toBe(true)
  drive(car, 3, -1)
  expect([...car.brokenRails.keys()]).toEqual(broken)
  car.reset()
  expect(car.brokenRails.size).toBe(0)
})

test.each([1, -1])(
  "oblique contact knocks the fence away from the approaching side (%i)",
  (sign) => {
    const car = start(0, -73 + sign * 5, Math.PI / 6)
    drive(car, 1.25, sign)
    const panels = [...car.brokenRails]
    expect(panels.length).toBeGreaterThan(0)
    expect(panels.every(([rail, direction]) => rail.kind === "avenue" && direction === -sign)).toBe(
      true,
    )
    drive(car, 1.25, -sign)
    for (const [rail, direction] of panels) expect(car.brokenRails.get(rail)).toBe(direction)
  },
)

test("a near miss leaves the fence standing, but a pivot can knock it down", () => {
  const car = start(0, -70.5, Math.PI / 2)
  drive(car, 0.4)
  expect(car.brokenRails.size).toBe(0)
  drive(car, 1.2, 0, 1)
  expect(car.brokenRails.size).toBeGreaterThan(0)
})

test("fallen panels leave a gap, including in reduced motion, and reset restores it", () => {
  const car = start(0, -65)
  const scenery = new T.Group()
  const rails = createRailMeshes(scenery, car)
  scenery.updateMatrixWorld()
  const blocked = (x: number) => {
    const ray = new T.Raycaster(new T.Vector3(x, 0.97, -70), new T.Vector3(0, 0, -1), 0, 5)
    return ray.intersectObject(scenery).length > 0
  }
  for (const reduced of [false, true]) {
    expect(blocked(0)).toBe(true)
    drive(car, 2)
    rails.update(0, reduced)
    expect(blocked(0)).toBe(!reduced)
    rails.update(0.5, reduced)
    expect(blocked(0)).toBe(false)
    expect(blocked(6)).toBe(true)
    car.reset()
    rails.reset()
    expect(blocked(0)).toBe(true)
    car.heading = 0
    car.z = -65
  }
})
