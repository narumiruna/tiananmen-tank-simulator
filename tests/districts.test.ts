import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Raycaster,
  ShaderMaterial,
  Vector3,
} from "three"
import { expect, test, vi } from "vitest"
import { cityClear } from "../src/city"
import { createDistricts, frontage, nearbyInstances } from "../src/districts"

test("street furniture retains color, ray hits and matrix ranges after a distant return", () => {
  const batch = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 3)
  const poses = [-1900, 0, 192].map((x) => new Matrix4().makeTranslation(x, 1, 0))
  const update = nearbyInstances(batch, poses, [0xff0000, 0x00ff00, 0x0000ff])
  function pick(x: number) {
    const ray = new Raycaster(new Vector3(x, 5, 0), new Vector3(0, -1, 0))
    return ray.intersectObject(batch)[0]?.instanceId
  }
  function color(index: number) {
    const result = new Color()
    batch.getColorAt(index, result)
    return result.getHex()
  }
  update({ x: 0, z: 0 })
  expect(batch.count).toBe(2)
  expect(color(0)).toBe(0x00ff00)
  expect(pick(192)).toBe(1)
  const version = batch.instanceMatrix.version
  update({ x: 191, z: 0 })
  expect(batch.instanceMatrix.version).toBe(version)
  update({ x: -1900, z: 0 })
  expect(batch.count).toBe(1)
  expect(color(0)).toBe(0xff0000)
  expect(pick(-1900)).toBe(0)
  expect(pick(0)).toBeUndefined()
  expect(batch.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 }])
  expect(batch.instanceColor?.updateRanges).toEqual([{ start: 0, count: 3 }])
  update({ x: 1600, z: 0 })
  expect(batch.count).toBe(0)
  expect(batch.visible).toBe(false)
  update({ x: 0, z: 0 })
  expect(batch.visible).toBe(true)
  expect(pick(192)).toBe(1)
  expect(color(1)).toBe(0x0000ff)
})

test("street frontage never covers the plaza, a lane or an intersecting side street", () => {
  const point = new Vector3()
  let count = 0
  for (const blocks of frontage().values()) {
    for (const transform of blocks) {
      count++
      for (const edge of [-0.5, 0.5]) {
        for (let t = -25; t <= 25; t++) {
          for (const [x, z] of [
            [edge, t / 50],
            [t / 50, edge],
          ]) {
            point.set(x, 0, z).applyMatrix4(transform)
            if (cityClear(point.x, point.z, 0))
              throw new Error(`Building in street at ${point.x},${point.z}`)
          }
        }
      }
    }
  }
  expect(count).toBeGreaterThan(500)
})

test("a distant resume, district crossings and cutaways preserve picks and release old batches", () => {
  const buildings = new Group()
  const facade = new ShaderMaterial({ uniforms: { cutaway: { value: false } } })
  const update = createDistricts(buildings, facade)
  const wangfujing = { x: 1195.7, z: -40.4 }
  const xidan = { x: -2004.5, z: -64.7 }
  update(wangfujing, false)
  const first = buildings.children.slice()
  expect(first.length).toBeGreaterThan(0)
  expect(first.length).toBeLessThanOrEqual(25)
  const disposed = vi.fn()
  for (const batch of first) {
    if (!(batch instanceof InstancedMesh)) throw new Error("Expected building batch")
    batch.addEventListener("dispose", disposed)
  }
  const batch = first[0] as InstancedMesh
  const matrix = new Matrix4()
  batch.getMatrixAt(0, matrix)
  const above = new Vector3(0, 0.5, 0).applyMatrix4(matrix)
  const ray = new Raycaster(above.clone().add(new Vector3(0, 10, 0)), new Vector3(0, -1, 0))
  const hit = () => {
    buildings.updateMatrixWorld()
    return ray.intersectObject(buildings)[0]?.point.y
  }
  const roof = hit()
  expect(roof).toBeGreaterThan(6)
  update(wangfujing, true)
  expect(facade.uniforms.cutaway.value).toBe(true)
  expect(hit()).toBe(roof)
  expect(disposed).not.toHaveBeenCalled()
  update(xidan, false)
  expect(disposed).toHaveBeenCalledTimes(first.length)
  expect(hit()).toBeUndefined()
  for (let trip = 0; trip < 3; trip++) {
    update(xidan, false)
    for (let x = -2010; x < 1195; x += 40) {
      update({ x, z: -40 }, false)
      expect(buildings.children.length).toBeLessThanOrEqual(25)
    }
    update(wangfujing, false)
    expect(buildings.children).toHaveLength(first.length)
    expect(hit()).toBe(roof)
  }
})
