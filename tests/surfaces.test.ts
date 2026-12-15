import * as T from "three"
import { expect, test } from "vitest"
import { pickSurface } from "../src/surfaces"

test("a nested facade receives the effect instead of the prop behind it", () => {
  const camera = new T.PerspectiveCamera()
  const prop = new T.Mesh(new T.BoxGeometry())
  prop.position.z = -8
  const scenery = new T.Group()
  const building = new T.Group()
  building.position.z = -5
  building.scale.set(2, 1, 0.5)
  const wall = new T.InstancedMesh(new T.PlaneGeometry(4, 4), new T.MeshBasicMaterial(), 2)
  wall.setMatrixAt(0, new T.Matrix4().makeTranslation(8, 0, 0))
  wall.setMatrixAt(1, new T.Matrix4().makeRotationY(Math.PI / 4))
  building.add(wall)
  scenery.add(building)
  const hit = pickSurface(camera, [prop, scenery])
  expect(hit?.object).toBe(wall)
  expect(hit?.instanceId).toBe(1)
  expect(hit?.point.z).toBeCloseTo(-5)
  const normal = new T.Vector3(1, 0, 4).normalize()
  expect(hit?.normal.distanceTo(normal)).toBeCloseTo(0)
})

test("ground hits follow the surface, while empty sky has no contact point", () => {
  const camera = new T.PerspectiveCamera()
  const ground = new T.Mesh(new T.PlaneGeometry(100, 100))
  ground.rotation.x = -Math.PI / 2
  camera.position.set(3, 5, 7)
  camera.lookAt(3, 0, -4)
  const hit = pickSurface(camera, [ground])
  expect(hit?.point.distanceTo(new T.Vector3(3, 0, -4))).toBeCloseTo(0)
  expect(hit?.normal.y).toBeCloseTo(1)
  camera.lookAt(3, 10, -4)
  expect(pickSurface(camera, [ground])).toBeUndefined()
})

test("effects face the viewer on both sides of a flag", () => {
  const camera = new T.PerspectiveCamera()
  const flag = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ side: T.DoubleSide }))
  for (const side of [-1, 1]) {
    camera.position.z = side * 5
    camera.lookAt(flag.position)
    expect(pickSurface(camera, [flag])?.normal.z).toBeCloseTo(side)
  }
})
