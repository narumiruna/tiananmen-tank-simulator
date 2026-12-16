import * as T from "three"
import { expect, test, vi } from "vitest"
import { positionCamera } from "../src/camera"
import { clear, flagZ, limits, maxSpeed, monumentZ, Simulation } from "../src/game"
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
  expect(bank.z - 3.05).toBeCloseTo(bridgeSouth, 5)
  expect(bank.speed).toBe(0)
  expect(bank.brokenRails.size).toBeGreaterThan(0)
  const car = start(13, -87, Math.PI / 2)
  drive(car, 2)
  expect([...car.brokenRails.keys()].some((r) => r.kind === "bridge")).toBe(true)
  expect(car.x + 3.05).toBeCloseTo(16.1, 5)
  expect(car.speed).toBe(0)
  drive(car, 0.5, -1)
  expect(car.x).toBeLessThan(13)
})

test.each([-1, 1])("a diagonal drive (%i) stops at the outer corner, not the center", (forward) => {
  const car = start(13, -87, Math.PI / 8)
  drive(car, 2, forward)
  const corner = 1.75 * Math.cos(car.heading) + 3.05 * Math.sin(car.heading)
  expect((car.x - 13) * forward + corner).toBeCloseTo(3.1, 5)
  expect(car.speed).toBe(0)
})

test.each([-1, 1])("a pivot (%i) stops at the deck edge and can turn back", (turn) => {
  const car = start(13, -87)
  drive(car, 2, 0, turn)
  const { heading, left, right } = car
  expect(heading * turn).toBeGreaterThan(0)
  expect(1.75 * Math.cos(heading) + 3.05 * Math.abs(Math.sin(heading))).toBeCloseTo(3.1, 5)
  expect(car.turnRate).toBe(0)
  drive(car, 1, 0, turn)
  expect([car.heading, car.left, car.right]).toEqual([heading, left, right])
  drive(car, 0.3, 0, -turn)
  expect(Math.abs(car.heading)).toBeLessThan(Math.abs(heading))
})

test("turning while driving keeps the whole body on the narrow bridge", () => {
  const car = start(13, -87)
  const body = new T.Box3(new T.Vector3(-1.75, 0, -3.05), new T.Vector3(1.75, 0, 3.05))
  for (let i = 0; i < 60; i++) {
    drive(car, 1 / 30, 1, 1)
    const pose = new T.Matrix4().makeRotationY(-car.heading).setPosition(car.x, 0, car.z)
    const bounds = body.clone().applyMatrix4(pose)
    expect(bounds.min.x).toBeGreaterThanOrEqual(9.9)
    expect(bounds.max.x).toBeLessThanOrEqual(16.1)
  }
  expect(car.x).toBeGreaterThan(13)
  expect(car.heading).toBeGreaterThan(0)
})

test("the wide center bridge still has room for a full pivot", () => {
  const car = start(0, -87)
  drive(car, 6, 0, 1)
  expect(car.heading).toBeGreaterThan(2 * Math.PI)
})

test.each([-1, 1])("side %i: only the nearby garden panels fall, not the flower bed", (side) => {
  const car = start(side * 21, -10, (side * Math.PI) / 2)
  drive(car, 3)
  expect(Math.abs(car.x) + 3.05).toBeCloseTo(34.05, 5)
  expect(car.speed).toBe(0)
  const broken = [...car.brokenRails.keys()]
  expect(broken).toHaveLength(2)
  expect(broken.every((r) => r.kind === "garden" && Math.sign(r.x) === side)).toBe(true)
  const { heading, left, right } = car
  drive(car, 0.6, 0, side)
  expect([car.heading, car.left, car.right]).toEqual([heading, left, right])
  expect(car.turnRate).toBe(0)
  drive(car, 3, -1)
  expect(Math.abs(car.x)).toBeLessThan(30)
  expect([...car.brokenRails.keys()]).toEqual(broken)
  car.reset()
  expect(car.brokenRails.size).toBe(0)
})

test.each([-1, 1])("the end of the flower bed stops travel in direction %i", (forward) => {
  const car = start(38, -10 + forward * 36)
  drive(car, 3, forward)
  expect((car.z + 10) * forward - 3.05).toBeCloseTo(27.4, 5)
  expect(car.speed).toBe(0)
})

const rates = [10, 30, 60, 144]

test.each(rates)("passing the monument keeps the camera level at %i FPS", (fps) => {
  for (const aspect of [16 / 10, 390 / 844]) {
    const camera = new T.PerspectiveCamera(47, aspect)
    for (const high of [false, true]) {
      const view = { high, zoom: 1.6, height: 0 }
      positionCamera(camera, start(25, monumentZ), 0, view)
      const height = camera.position.y
      const pitch = camera.rotation.x
      for (const side of [-1, 1]) {
        const car = start(side * 11.9, monumentZ + 0.5)
        car.speed = maxSpeed
        for (let i = 0; i < fps; i++) {
          drive(car, 1 / fps)
          positionCamera(camera, car, 0, view)
          expect(camera.rotation.x).toBeCloseTo(pitch, 9)
          expect(camera.position.y).toBeCloseTo(height, 9)
        }
        expect(car.z).toBeLessThan(monumentZ - 10)
      }
    }
  }
})

test("orbiting past the monument blends the lift without jumping at its edges", () => {
  const camera = new T.PerspectiveCamera(47, 390 / 844)
  const car = start(12.1, monumentZ)
  const view = { high: false, zoom: 1.6, height: 0 }
  function pitch(angle: number) {
    positionCamera(camera, car, angle, view)
    return camera.rotation.x
  }
  const edges = [7.5, 9.5].map((half) => Math.atan(car.x / half - 1))
  for (const angle of [0, Math.acos(12 / car.x), ...edges]) {
    expect(Math.abs(pitch(angle - 1e-6) - pitch(angle + 1e-6))).toBeLessThan(0.001)
  }
  const normal = pitch(0)
  const partial = pitch(0.45)
  const raised = pitch(Math.PI / 2)
  expect(partial).toBeLessThan(normal)
  expect(partial).toBeGreaterThan(raised)
  expect(camera.position.x).toBeCloseTo(8)
  expect(camera.position.distanceTo(new T.Vector3(car.x, 1.05, car.z))).toBeCloseTo(
    13.85 * view.zoom * (0.62 / camera.aspect),
  )
})

function lampGap(car: Simulation) {
  const base = new T.Vector3(46 - car.x, 0, 47 - car.z)
  base.applyAxisAngle(new T.Vector3(0, 1, 0), car.heading)
  const body = new T.Box3(new T.Vector3(-1.75, 0, -3.05), new T.Vector3(1.75, 0, 3.05))
  return body.distanceToPoint(base) - 0.52
}

test.each(rates)("lamp bases leave parallel lanes open at %i FPS", (fps) => {
  for (const side of [-1, 1]) {
    const car = start(side * 48.4, 57)
    for (let i = 0; i < 3 * fps; i++) drive(car, 1 / fps)
    expect(car.z).toBeLessThan(40)
    expect(car.speed).toBe(maxSpeed)
  }
})

test.each(rates)("a lamp stops a pivot at the body corner at %i FPS", (fps) => {
  for (const turn of [-1, 1]) {
    const car = start(49.8, 47)
    for (let i = 0; i < 2 * fps; i++) drive(car, 1 / fps, 0, turn)
    expect(car.heading * turn).toBeGreaterThan(0)
    expect(car.turnRate).toBe(0)
    expect(lampGap(car)).toBeGreaterThanOrEqual(0)
    expect(lampGap(car)).toBeLessThan(0.000006)
    const stopped = car.heading
    drive(car, 0.5, 0, turn)
    expect(car.heading).toBe(stopped)
    drive(car, 0.2, 0, -turn)
    expect(lampGap(car)).toBeGreaterThan(0.01)
  }
})

test.each(rates)("straight and oblique approaches stop at the round lamp base at %i FPS", (fps) => {
  for (const forward of [-1, 1]) {
    for (const offset of [2.01, 0]) {
      const heading = offset ? (forward * Math.PI) / 4 : 0
      const c = Math.cos(heading)
      const s = Math.sin(heading)
      const car = start(
        46 + forward * (offset * c - 10 * s),
        47 + forward * (offset * s + 10 * c),
        heading,
      )
      for (let i = 0; i < 3 * fps; i++) drive(car, 1 / fps, forward)
      expect(car.speed).toBe(0)
      expect(lampGap(car)).toBeGreaterThanOrEqual(0)
      expect(lampGap(car)).toBeLessThan(0.000002)
      const stopped = [car.x, car.z]
      drive(car, 0.5, forward)
      expect([car.x, car.z]).toEqual(stopped)
      drive(car, 0.5, -forward)
      expect(lampGap(car)).toBeGreaterThan(0.1)
      car.reset()
      expect(car).toEqual(new Simulation())
    }
  }
})

test("a diagonal near miss clears the round lamp base, not its bounding square", () => {
  expect(clear(48.15, 50.45, 0)).toBe(true)
  expect(clear(48.1, 50.4, 0)).toBe(false)
})

for (const [z, half] of [
  [flagZ, 4.5],
  [monumentZ, 10],
]) {
  test.each([10, 30, 60, 144])(`steps at z=${z} stop the whole body at %i FPS`, (fps) => {
    for (const [x, heading] of [
      [0, 0],
      [-6, Math.PI / 6],
    ]) {
      const car = start(x, z + 18, heading)
      const reach = 3.05 * Math.cos(heading) + 1.75 * Math.sin(heading)
      for (let i = 0; i < 4 * fps; i++) drive(car, 1 / fps)
      const gap = car.z - z - half - reach
      expect(gap).toBeGreaterThanOrEqual(0)
      expect(gap).toBeLessThan(0.000002)
      expect(car.speed).toBe(0)
      const stopped = car.z
      drive(car, 0.5)
      expect(car.z).toBe(stopped)
      drive(car, 0.5, -1)
      expect(car.z).toBeGreaterThan(stopped)
      car.reset()
      expect(car).toEqual(new Simulation())
    }
  })

  test(`a pivot stops at the steps at z=${z} and can turn away`, () => {
    const car = start(half + 1.8, z)
    drive(car, 0.5, 0, 1)
    expect(car.heading).toBeGreaterThan(0)
    expect(car.turnRate).toBe(0)
    const reach = 1.75 * Math.cos(car.heading) + 3.05 * Math.sin(car.heading)
    expect(car.x - reach).toBeGreaterThanOrEqual(half)
    expect(car.x - reach).toBeCloseTo(half, 5)
    const stopped = car.heading
    drive(car, 0.05, 0, -1)
    expect(car.heading).toBeLessThan(stopped)
  })

  test(`a clear lane and a diagonal near miss stay open beside the steps at z=${z}`, () => {
    const car = start(half + 1.8, z + 18)
    drive(car, 4)
    expect(car.z).toBeLessThan(z - half)
    expect(car.speed).toBe(maxSpeed)
    expect(clear(half + 2, z + half + 2, Math.PI / 4)).toBe(true)
    expect(clear(half + 1, z + half + 1, Math.PI / 4)).toBe(false)
  })
}

test("an angled body can pass a garden corner when only its bounding box overlaps", () => {
  const car = start(30, -38, Math.PI / 4)
  drive(car, 1.3)
  expect(car.x).toBeGreaterThan(32)
  expect(car.speed).toBeGreaterThan(0)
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
