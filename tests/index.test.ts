import { readFile } from "node:fs/promises"
import { InstancedMesh, Scene } from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { expect, test, vi } from "vitest"
import {
  contact,
  lamps,
  limits,
  monumentZ,
  Simulation,
  startHeading,
  startZ,
  trackOffset,
} from "../src/game"
import { createPedestrians, plazaWalks } from "../src/pedestrians"
import { groundAt } from "../src/terrain"

function drive(car: Simulation, seconds: number, forward: number, turn = 0) {
  const crushed: number[] = []
  car.step({ forward, turn, brake: false }, seconds, (index) => crushed.push(index))
  return crushed
}

test("drive and reverse follow the new heading after a pivot", () => {
  const car = new Simulation()
  drive(car, 0.85, 0, 1)
  drive(car, 0.5, 0)
  expect(car.x).toBe(0)
  expect(car.z).toBe(startZ)
  expect(car.heading).toBeGreaterThan(startHeading)
  expect(car.left).toBeCloseTo(-car.right)
  const { heading } = car
  drive(car, 1, 1)
  const distance = Math.hypot(car.x, startZ - car.z)
  expect(car.x).toBeCloseTo(distance * Math.sin(heading))
  expect(car.z).toBeCloseTo(startZ - distance * Math.cos(heading))
  drive(car, 2, -1)
  expect(car.x).toBeLessThan(0)
  expect(car.z).toBeGreaterThan(startZ)
})

test.each([
  [1, -1, -1],
  [1, 1, 1],
  [-1, -1, 1],
  [-1, 1, -1],
  [0, -1, -1],
  [0, 1, 1],
])("throttle %i and steering %i rotate the hull toward %i", (forward, turn, rotation) => {
  const car = new Simulation()
  car.heading = 0
  drive(car, 1, forward, turn)
  expect(Math.sign(car.heading)).toBe(rotation)
  expect(Math.sign(car.turnRate)).toBe(rotation)
  expect(Math.sign(car.left - car.right)).toBe(rotation)
  expect(Math.sign(car.speed)).toBe(forward)
  if (forward) expect(car.x * turn).toBeGreaterThan(0)
  else expect([car.x, car.z]).toEqual([0, startZ])
  car.step({ forward, turn: 0, brake: true }, 1, vi.fn())
  expect(car.speed).toBe(0)
})

test("changing the visual turret angle does not steer or stop the vehicle", () => {
  const original = new Simulation()
  const rotating = new Simulation()
  for (let i = 0; i < 90; i++) {
    rotating.azimuth += 0.053
    drive(original, 1 / 30, 1)
    drive(rotating, 1 / 30, 1)
  }
  expect(rotating).toEqual({ ...original, azimuth: rotating.azimuth })
})

test("either track can hit a prop, but neither the gap nor a near miss triggers it", () => {
  const car = { x: 1, z: -3, heading: Math.PI / 2 }
  const cone = { kind: "cone", x: 1, z: -3, crushed: false } as const
  expect(contact(car, cone)).toBe(false)
  for (const side of [1, -1]) {
    expect(contact(car, { ...cone, z: car.z + trackOffset * side })).toBe(true)
    expect(contact(car, { ...cone, z: car.z + 2 * side })).toBe(false)
  }
})

test("the starting drive hits the crate, cone and shed only once, even after reversing", () => {
  const car = new Simulation()
  expect(drive(car, 2, 1)).toEqual([])
  expect(drive(car, 1, 1).map((i) => car.props[i].kind)).toEqual(["crate", "cone"])
  expect(drive(car, 0.6, 1)).toEqual([car.props.findIndex((prop) => prop.practiceShed)])
  expect(car.speed).toBeGreaterThan(0)
  const crushed = car.props.filter((p) => p.crushed)
  expect(drive(car, 6, -1)).toEqual([])
  expect(car.z).toBeGreaterThan(crushed[0].z)
  expect(car.props.filter((p) => p.crushed)).toEqual(crushed)
  car.reset()
  expect(car).toEqual(new Simulation())
  expect(drive(car, 3, 1)).toEqual([0, 1])
})

test("a burst and the tracks can each break a prop only once until reset", () => {
  const car = new Simulation()
  expect(car.breakProp(-1)).toBe(false)
  expect(car.breakProp(0)).toBe(true)
  expect(car.breakProp(0)).toBe(false)
  expect(drive(car, 3, 1)).toEqual([1])
  expect(car.breakProp(1)).toBe(false)
  car.reset()
  expect(car.breakProp(0)).toBe(true)
  expect(car.props[1].crushed).toBe(false)
})

test("bounds and permanent scenery block the body but allow backing away", () => {
  for (const { x, z } of [
    { x: 0, z: limits.north },
    { x: 0, z: monumentZ },
  ]) {
    const car = new Simulation()
    car.x = x
    car.z = z + 18
    car.heading = 0
    drive(car, 4, 1)
    expect(car.z).toBeGreaterThanOrEqual(z)
    expect(car.z).toBeLessThan(z + 18)
    expect(car.speed).toBe(0)
    const stop = car.z
    drive(car, 1, -1)
    expect(car.z).toBeGreaterThan(stop)
  }
})

test("pedestrians move on game time, hold their pose on pause and return on reset", () => {
  const scene = new Scene()
  const walk = createPedestrians(scene)
  const people = scene.getObjectByName("Walkers")
  if (!(people instanceof InstancedMesh)) throw new Error("Missing pedestrians")
  const initial = people.instanceMatrix.array.slice()
  walk(1)
  expect(people.instanceMatrix.array).not.toEqual(initial)
  const version = people.instanceMatrix.version
  walk(1)
  expect(people.instanceMatrix.version).toBe(version)
  walk(0)
  expect(people.instanceMatrix.array).toEqual(initial)
})

test("plaza walks stay outside the garden enclosures and hall steps", () => {
  for (const route of plazaWalks) {
    const points = route.getSpacedPoints(400)
    expect(route.getLength()).toBeGreaterThan(250)
    expect(Math.max(...points.map((p) => p.z))).toBeGreaterThan(monumentZ + 20)
    for (const point of points) {
      const inEnclosure =
        point.z > -37.5 && point.z < 17.5 && Math.abs(point.x) > 30.2 && Math.abs(point.x) < 42.5
      expect(inEnclosure).toBe(false)
      expect(groundAt(point.x, point.z, 0).height).toBe(0)
      expect(lamps.some((p) => Math.hypot(p.x - point.x, p.z - point.z) < 1)).toBe(false)
      expect(Math.abs(point.x)).toBeLessThan(84)
    }
  }
})

test("the fictional practice shed breaks and resets as a prop", () => {
  const car = new Simulation()
  const i = car.props.findIndex((prop) => prop.practiceShed)
  expect(i).toBeGreaterThan(-1)
  expect(car.breakProp(i)).toBe(true)
  expect(car.props[i].crushed).toBe(true)
  expect(car.breakProp(i)).toBe(false)
  car.reset()
  expect(car.props[i].crushed).toBe(false)
})

test("the shipped Blender export includes a separately rotating turret and linked running gear", async () => {
  const file = await readFile("public/models/kestrel.glb")
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, "")
  const hull = scene.getObjectByName("Hull")
  expect(hull).toBeDefined()
  expect(scene.getObjectByName("Turret")?.parent).toBe(hull)
  for (const side of ["L", "R"]) {
    const pads = hull?.children.filter((n) => n.name.startsWith(`Pad${side}`))
    expect(pads).toHaveLength(64)
    expect(Math.abs(pads?.[0].position.x ?? 0)).toBeCloseTo(trackOffset)
    expect(hull?.children.filter((n) => n.name.startsWith(`Wheel${side}`))).toHaveLength(6)
  }
})
