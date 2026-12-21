import { InstancedMesh, Matrix4, Scene, Sprite, Texture, Vector3 } from "three"
import { expect, test, vi } from "vitest"
import {
  coneHalfWidth,
  contact,
  limits,
  maxSpeed,
  Simulation,
  startZ,
  trackHalfLength,
  trackOffset,
} from "../src/game"
import { createProps } from "../src/props"
import { rankLimit, value } from "../src/survival/rules"

const forward = { forward: 1, turn: 0, brake: false }
const brake = { ...forward, brake: true }

test.each([30, 60, 144])("straight travel and braking at %i FPS include partial steps", (fps) => {
  const car = new Simulation()
  car.heading = 0
  const crush = vi.fn()
  for (let i = 0; i < 2 * fps; i++) car.step(forward, 1 / fps, crush)
  expect(car.speed).toBeCloseTo(9.4, 9)
  expect(startZ - car.z).toBeCloseTo((4.7 * 2 ** 2) / 2, 9)
  const before = car.z
  for (let i = 0; i < fps; i++) car.step(brake, 1 / fps, crush)
  expect(car.speed).toBe(0)
  expect(before - car.z).toBeCloseTo(9.4 ** 2 / (2 * 10), 9)
})

test.each([10, 60, 144])("cruising crosses plaza and street seams at %i FPS", (fps) => {
  for (const side of [-1, 1]) {
    const car = Object.assign(new Simulation(), {
      x: side * 210,
      z: -35,
      heading: (side * Math.PI) / 2,
      speed: maxSpeed,
    })
    const crush = vi.fn()
    for (let i = 0; i < 5 * fps; i++) car.step(forward, 1 / fps, crush)
    expect(car.x).toBeCloseTo(side * 270, 8)
    expect(car.z).toBeCloseTo(-35, 8)
    expect(car.speed).toBe(maxSpeed)
    expect(car.left).toBeCloseTo(60, 8)
    expect(car.right).toBeCloseTo(60, 8)
    expect(car.ground).toEqual({ height: 0, tilt: 0, roll: 0 })
  }
})

test.each([-1, 1])("the avenue stays open beyond a kilometre on side %i", (side) => {
  const car = Object.assign(new Simulation(), {
    x: side * 960,
    z: -35,
    heading: (side * Math.PI) / 2,
    speed: maxSpeed,
  })
  car.step(forward, 10, vi.fn())
  expect(car.x).toBeCloseTo(side * 1080, 8)
  expect(car.speed).toBe(maxSpeed)
  expect(car.ground).toEqual({ height: 0, tilt: 0, roll: 0 })
})

test.each([-1, 1])("changing direction from %i uses only the time left after stopping", (sign) => {
  const car = new Simulation()
  car.heading = 0
  car.speed = sign * 0.04
  car.step({ ...forward, forward: -sign }, 0.01, vi.fn())
  // 4 ms to stop, then 6 ms to accelerate in the opposite direction.
  expect(car.speed).toBeCloseTo(-sign * 4.7 * 0.006, 10)
  expect(startZ - car.z).toBeCloseTo((sign * (0.04 * 0.004 - 4.7 * 0.006 ** 2)) / 2, 10)
})

test.each([-1, 1])("steering switches at the stop when reversing from %i", (sign) => {
  const car = new Simulation()
  car.speed = sign * 0.04
  car.step({ forward: -sign, turn: 1, brake: false }, 0.01, vi.fn())
  // The first 4 ms brake in the old direction. Only the last 6 ms steer the other way.
  expect(car.turnRate).toBeCloseTo(sign * 4.2 * (0.004 - 0.006), 10)
})

test("a short final braking step still moves the vehicle and both tracks", () => {
  const car = new Simulation()
  car.heading = 0
  car.speed = -0.05
  car.step(brake, 0.01, vi.fn())
  expect(car.speed).toBe(0)
  expect(car.z - startZ).toBeCloseTo(0.000125, 10)
  expect(car.left).toBeCloseTo(-0.000125, 10)
  expect(car.right).toBe(car.left)
})

test.each([-1, 1])("an impact stops at the boundary without creeping (drive %i)", (sign) => {
  const car = new Simulation()
  car.heading = 0
  const edge = sign > 0 ? limits.north : limits.south
  car.z = edge + sign * 0.035
  car.speed = sign > 0 ? maxSpeed : -6
  const input = { ...forward, forward: sign }
  const crush = vi.fn()
  car.step(input, 0.01, crush)
  expect(car.speed).toBe(0)
  expect(car.z).toBeCloseTo(edge, 5)
  expect(car.left).toBeCloseTo(sign * 0.035, 5)
  const stop = car.z
  for (let i = 0; i < 30; i++) {
    car.step(input, 1 / 60, crush)
    expect(car.speed).toBe(0)
    expect(car.z).toBe(stop)
  }
  car.step({ ...forward, forward: -sign }, 0.1, crush)
  expect(sign * (car.z - stop)).toBeGreaterThan(0)
})

test("track contact includes square bases but excludes the empty corners of a rotated box", () => {
  const car = { x: 0, z: 0, heading: 0 }
  const cone = { x: 1.9, z: 0, kind: "cone", crushed: false, angle: 0 } as const
  expect(contact(car, cone)).toBe(true)
  expect(contact(car, { ...cone, kind: "crate", x: -2.2 })).toBe(true)
  const rotated = { ...cone, x: trackOffset + 0.375 + 0.3, angle: Math.PI / 4 }
  expect(contact(car, rotated)).toBe(true)
  expect(contact(car, { ...rotated, angle: 0 })).toBe(false)
  expect(contact(car, { ...rotated, z: -2.5 })).toBe(false)
})

test("restored prop contacts do not replay or suppress the next real impact", () => {
  const car = Object.assign(new Simulation(), { heading: 0, z: 0 })
  const cone = { kind: "cone", x: -trackOffset, z: 0, crushed: false } as const
  const edge = trackHalfLength + coneHalfWidth
  car.props = [
    { kind: "crate", x: trackOffset, z: 0, crushed: false },
    { ...cone, z: edge },
    { ...cone, z: -edge - 0.0001 },
    { ...cone, x: 0 },
    { kind: "crate", x: -trackOffset, z: 0, crushed: false, practiceShed: true },
  ]
  const restored: number[] = []
  car.collideWithProps((index) => restored.push(index))
  expect(restored).toEqual([0, 1, 4])
  expect([car.x, car.z, car.left, car.right]).toEqual([0, 0, 0, 0])

  const impacts: number[] = []
  const crush = (index: number) => impacts.push(index)
  car.step(forward, 2, crush)
  car.step({ ...forward, forward: -1 }, 4, crush)
  expect(impacts).toEqual([2])
  expect(car.props.map((prop) => prop.crushed)).toEqual([true, true, true, false, true])
})

function makeScene(car: Simulation) {
  const ctx = {
    fillRect() {},
    clearRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  }
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) })
  try {
    const scene = new Scene()
    const props = createProps(scene, car, new Texture())
    const objects = scene.children.filter(
      (mesh): mesh is InstancedMesh => mesh instanceof InstancedMesh && mesh.castShadow,
    )
    const dust = scene.children.filter((child) => child instanceof Sprite)
    const trails = scene.children.find(
      (mesh): mesh is InstancedMesh =>
        mesh instanceof InstancedMesh && mesh.geometry.hasAttribute("birth"),
    )
    if (!trails) throw new Error("Missing track prints")
    return { props, objects, dust, trails }
  } finally {
    vi.unstubAllGlobals()
  }
}

test.each([10, 30, 60, 144])("track prints finish fading before reuse at %i FPS", (fps) => {
  const scale = value("speed", rankLimit("speed")) / 100
  const car = Object.assign(new Simulation(), {
    x: 18,
    z: 120,
    heading: 0,
    speed: maxSpeed * scale,
  })
  const { props, trails } = makeScene(car)
  const birth = trails.geometry.getAttribute("birth")
  const first = new Matrix4()
  const current = new Matrix4()
  let created = 0
  for (let frame = 1; frame <= fps * 12; frame++) {
    const time = frame / fps
    car.step(forward, 1 / fps, props.crush, scale)
    props.update(1 / fps, time)
    if (!trails.count) continue
    if (!created) {
      created = birth.getX(0)
      trails.getMatrixAt(0, first)
    }
    if (birth.getX(0) !== created) break
    trails.getMatrixAt(0, current)
  }
  expect(created).toBeGreaterThan(0)
  expect(current).toEqual(first)
  expect(birth.getX(0) - created).toBeGreaterThanOrEqual(9)
  props.reset()
  expect(trails.count).toBe(0)
})

test.each([-1, 1])(
  "only the track that touched the soil carries mud out (direction %i)",
  (sign) => {
    const car = Object.assign(new Simulation(), { x: 34, z: -10, heading: 0 })
    const { props, trails } = makeScene(car)
    const move = (z: number) => {
      car.z = z
      car.left += sign * 0.42
      car.right += sign * 0.42
      props.update(0.07, Math.abs(car.left) / 6)
    }
    move(-10 + sign * 26)
    expect(props.mud).toEqual([0, 0])
    move(-10)
    expect(props.mud).toEqual([0, 1])
    const dirt = trails.geometry.getAttribute("dirt")
    expect(dirt.getX(0)).toBe(0)
    expect(dirt.getX(trails.count - 1)).toBe(1)
    move(-10 - sign * 31)
    expect(props.mud[1]).toBeGreaterThan(0)
    expect(props.mud[1]).toBeLessThan(1)
    for (let i = 1; i < 12; i++) move(-10 - sign * (31 + i * 0.42))
    expect(props.mud).toEqual([0, 0])
    move(-10)
    props.reset()
    expect(props.mud).toEqual([0, 0])
  },
)

test("opposite tracks tip cones in opposite directions during a pivot", () => {
  const car = new Simulation()
  car.heading = 0
  car.props = [-trackOffset, trackOffset].map((x) => ({
    x,
    z: car.z,
    kind: "cone",
    crushed: false,
  }))
  const { props, objects } = makeScene(car)
  const cones = objects.find((mesh) => mesh.count === 2)
  if (!cones) throw new Error("Missing cones")
  car.step({ forward: 0, turn: 1, brake: false }, 0.01, props.crush)
  props.update(0.5, 0.5)
  const pose = new Matrix4()
  cones.getMatrixAt(0, pose)
  expect(pose.elements[14]).toBeLessThan(car.z)
  cones.getMatrixAt(1, pose)
  expect(pose.elements[14]).toBeGreaterThan(car.z)
})

test.each([false, true])("reduced motion settles props immediately (mid-fall: %s)", (midFall) => {
  const car = new Simulation()
  car.props = car.props.filter((prop, i) => i < 2 || prop.practiceShed)
  const { props, objects, dust } = makeScene(car)
  const poses = () => objects.map((mesh) => mesh.instanceMatrix.array.slice(0, mesh.count * 16))
  const initial = poses()
  function topple() {
    for (const i of car.props.keys()) props.crush(i, true)
  }
  topple()
  props.update(0.1, 0.1, false)
  const moving = poses()
  expect(dust.some((sprite) => sprite.visible)).toBe(true)
  props.update(0.9, 1, false)
  const landed = poses()
  expect(moving).not.toEqual(landed)

  props.reset()
  expect(poses()).toEqual(initial)
  topple()
  if (midFall) props.update(0.1, 0.1, false)
  props.update(0, 0.1, true)
  expect(poses()).toEqual(landed)
  expect(dust.every((sprite) => !sprite.visible)).toBe(true)
  props.update(0.1, 0.2, false)
  expect(poses()).toEqual(landed)
  props.reset()
  expect(poses()).toEqual(initial)
})

test("tipping cones and tumbling boards stay above the pavement", () => {
  const car = new Simulation()
  car.props = car.props.slice(0, 2)
  const { props, objects } = makeScene(car)
  props.crush(0)
  props.crush(1)
  const matrix = new Matrix4()
  const point = new Vector3()
  expect(objects).toHaveLength(2)
  for (let frame = 1; frame <= 60; frame++) {
    props.update(1 / 60, frame / 60)
    for (const mesh of objects) {
      const vertices = mesh.geometry.getAttribute("position")
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        let bottom = Infinity
        for (let j = 0; j < vertices.count; j++) {
          point.fromBufferAttribute(vertices, j).applyMatrix4(matrix)
          bottom = Math.min(bottom, point.y)
        }
        expect(bottom).toBeGreaterThanOrEqual(-1e-6)
        if (frame === 60) expect(bottom).toBeLessThan(0.01)
      }
    }
  }
})
