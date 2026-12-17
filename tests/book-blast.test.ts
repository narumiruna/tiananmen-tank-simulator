import * as T from "three"
import { expect, test } from "vitest"
import { createBookBlast } from "../src/book-blast"

function fixture() {
  const scene = new T.Scene()
  const blast = createBookBlast(scene)
  const point = new T.Vector3(4, 2, -20)
  blast.start(point)
  const light = scene.getObjectByProperty("type", "PointLight") as T.PointLight
  function frame(age: number, reduced = false, overhead = false) {
    blast.update(age, reduced, overhead)
    const meshes: (T.Mesh | T.LineSegments)[] = []
    scene.traverseVisible((object) => {
      if (object instanceof T.Mesh || object instanceof T.LineSegments) meshes.push(object)
    })
    const ring = meshes.find((mesh) => mesh.geometry instanceof T.RingGeometry)
    return { ring, meshes }
  }
  return { blast, light, point, frame }
}

test("the blast expands at the fixed impact, fades in stages and reuses its geometry", () => {
  const { blast, light, point, frame } = fixture()
  point.set(10, 0, 10)
  const { ring, meshes } = frame(0.2)
  expect(ring?.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(4, 2, -20))).toBeLessThan(
    0.1,
  )
  expect(ring?.scale.x).toBeGreaterThan(0)
  expect(ring?.scale.x).toBeLessThan(15)
  expect(light.intensity).toBeGreaterThan(0)
  expect(frame(0.5).ring?.scale.x).toBe(15)
  expect(frame(1.7).ring).toBeUndefined()
  expect(light.intensity).toBe(0)
  expect(frame(1.7).meshes.length).toBeGreaterThan(0)
  expect(frame(4).meshes).toHaveLength(0)
  blast.start(point)
  const next = frame(0.2)
  expect(next.meshes.map((mesh) => mesh.id)).toEqual(meshes.map((mesh) => mesh.id))
  blast.reset()
  expect(light.intensity).toBe(0)
  expect(frame(0.3).meshes).toHaveLength(0)
})

test("switching overhead at the same game time lightens smoke without advancing particles", () => {
  const { frame } = fixture()
  function particles(overhead: boolean) {
    const positions: number[] = []
    let opacity = 0
    for (const { geometry } of frame(1.6, false, overhead).meshes) {
      if (!(geometry instanceof T.InstancedBufferGeometry)) continue
      for (let i = 0; i < geometry.instanceCount; i++) {
        positions.push(geometry.attributes.center.getY(i))
        opacity += geometry.attributes.tint.getW(i)
      }
    }
    return { positions, opacity }
  }
  const normal = particles(false)
  const overhead = particles(true)
  expect(overhead.positions).toEqual(normal.positions)
  expect(overhead.opacity).toBeLessThan(normal.opacity)
})

test("reduced motion keeps only a brief glow and a stationary full-radius ring", () => {
  const { frame, light } = fixture()
  frame(0.2)
  for (const age of [0, 0.4]) {
    const { ring, meshes } = frame(age, true)
    expect(ring?.scale.x).toBe(15)
    expect(meshes).toHaveLength(2)
    expect(light.intensity).toBe(0)
  }
  expect(frame(0.8, true).meshes).toHaveLength(0)
})
