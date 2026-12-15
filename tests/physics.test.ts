import { InstancedMesh, Matrix4, Scene, Sprite, Texture, Vector3 } from "three"
import { expect, test, vi } from "vitest"
import { contact, limits, maxSpeed, Simulation, startZ, trackOffset } from "../src/game"
import { createProps } from "../src/props"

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

test.each([-1, 1])("changing direction from %i uses only the time left after stopping", (sign) => {
  const car = new Simulation()
  car.heading = 0
  car.speed = sign * 0.04
  car.step({ ...forward, forward: -sign }, 0.01, vi.fn())
  // 4 ms to stop, then 6 ms to accelerate in the opposite direction.
  expect(car.speed).toBeCloseTo(-sign * 4.7 * 0.006, 10)
  expect(startZ - car.z).toBeCloseTo((sign * (0.04 * 0.004 - 4.7 * 0.006 ** 2)) / 2, 10)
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
    return { props, objects, dust }
  } finally {
    vi.unstubAllGlobals()
  }
}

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
