import * as T from "three"
import { expect, test, vi } from "vitest"
import { createBuildingDamage } from "../src/building-damage"
import { pickSurface, type Surface } from "../src/surfaces"

function fixture() {
  const scene = new T.Scene()
  const buildings = new T.Group()
  const wall = new T.Mesh(new T.PlaneGeometry(200, 20))
  buildings.add(wall)
  scene.add(buildings)
  const damage = createBuildingDamage(scene, buildings, new T.Texture())
  const hit: Surface = {
    object: wall,
    point: new T.Vector3(),
    normal: new T.Vector3(0, 0, 1),
    distance: 10,
    kind: "masonry",
    index: -1,
  }
  const marks = () =>
    scene.children.filter(
      (c): c is T.Mesh => c instanceof T.Mesh && !(c instanceof T.InstancedMesh),
    )
  const chips = scene.children.find((c) => c instanceof T.InstancedMesh)
  if (!chips) throw new Error("Missing debris")
  return { damage, marks, chips, hit }
}

test("damage follows scaled instances and leaves gaps between columns open", () => {
  const scene = new T.Scene()
  const buildings = new T.Group()
  const pillars = new T.InstancedMesh(new T.BoxGeometry(1, 10, 1), new T.MeshBasicMaterial(), 2)
  pillars.setMatrixAt(0, new T.Matrix4().makeTranslation(-1, 0, 0))
  pillars.setMatrixAt(1, new T.Matrix4().makeTranslation(1, 0, 0))
  buildings.add(pillars)
  buildings.position.set(4, 0, -8)
  buildings.scale.set(0.8, 1.2, 1)
  const damage = createBuildingDamage(scene, buildings, new T.Texture())
  const camera = new T.PerspectiveCamera()
  camera.position.x = 4.8
  const hit = pickSurface(camera, [buildings])
  if (!hit) throw new Error("Missing column")
  expect(hit.instanceId).toBe(1)
  damage.hit({ ...hit, kind: "masonry", index: -1 }, 0, true)
  for (const x of [3.2, 4.8]) {
    camera.position.x = x
    expect(pickSurface(camera, scene.children)?.point.z).toBeCloseTo(-7.5)
  }
  camera.position.x = 4
  expect(pickSurface(camera, scene.children)).toBeUndefined()
})

test("other masonry does not receive building damage, and reset clears marks and debris", () => {
  const { damage, marks, chips, hit } = fixture()
  damage.hit({ ...hit, object: new T.Mesh() }, 0, false)
  expect(marks()).toHaveLength(0)
  expect(chips.visible).toBe(false)
  damage.hit(hit, 1, false)
  damage.update(1.25, false)
  expect(chips.visible).toBe(true)
  const dispose = vi.spyOn(marks()[0].geometry, "dispose")
  damage.reset()
  expect(chips.visible).toBe(false)
  expect(marks()).toHaveLength(0)
  expect(dispose).toHaveBeenCalledOnce()
})

test("repeated hits expand one mark, and reduced motion preserves it without flying debris", () => {
  const { damage, marks, chips, hit } = fixture()
  const radius = () => {
    const geometry = marks()[0].geometry
    geometry.computeBoundingSphere()
    return geometry.boundingSphere?.radius ?? 0
  }
  damage.hit(hit, 0, false)
  damage.update(2, false)
  expect(chips.visible).toBe(false)
  const first = radius()
  damage.hit(hit, 3, true)
  damage.update(3.1, true)
  expect(chips.visible).toBe(false)
  expect(marks()).toHaveLength(1)
  expect(radius()).toBeGreaterThan(first)
  for (let i = 4; i < 10; i++) damage.hit(hit, i, true)
  const capped = radius()
  damage.hit(hit, 10, true)
  expect(radius()).toBeCloseTo(capped)
})

test("a new spot replaces the oldest of 32 marks and frees its geometry", () => {
  const { damage, marks, hit } = fixture()
  damage.hit(hit, 0, true)
  const dispose = vi.spyOn(marks()[0].geometry, "dispose")
  for (let i = 1; i <= 32; i++) damage.hit({ ...hit, point: new T.Vector3(i * 2, 0, 0) }, i, true)
  expect(marks()).toHaveLength(32)
  expect(dispose).toHaveBeenCalledOnce()
})
