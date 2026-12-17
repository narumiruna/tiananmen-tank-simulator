import { readFile } from "node:fs/promises"
import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { expect, test } from "vitest"
import { positionCamera } from "../src/camera"
import { Simulation } from "../src/game"
import { pickSurface } from "../src/surfaces"

test("the center of the high view clears the player model at both zoom limits", async () => {
  const data = await readFile("public/models/kestrel.glb")
  const { scene: vehicle } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, "")
  const car = new Simulation()
  vehicle.position.set(car.x, 0, car.z)
  vehicle.rotation.y = -car.heading
  vehicle.updateMatrixWorld()
  const camera = new T.PerspectiveCamera(47, 16 / 9)
  const ground = new T.Mesh(new T.PlaneGeometry(100, 100))
  ground.rotation.x = -Math.PI / 2
  for (const zoom of [0.74, 1, 1.6]) {
    for (const height of [-0.15, 0, 0.62]) {
      positionCamera(camera, car, car.heading, { high: true, zoom, height })
      expect(pickSurface(camera, [vehicle, ground])?.object).toBe(ground)
    }
  }
})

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

test("hidden overhead structures do not absorb a throw, and a saved contact survives camera motion", () => {
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 60)
  const wall = new T.Mesh(new T.PlaneGeometry(10, 10))
  wall.position.z = -10
  const hidden = new T.Group()
  hidden.visible = false
  const screen = wall.clone()
  screen.position.z = -5
  hidden.add(screen)
  const hit = pickSurface(camera, [hidden, wall], new T.Vector2(0.5, 0.25))
  if (!hit) throw new Error("Missing target")
  expect(hit.object).toBe(wall)
  expect(hit.point.distanceTo(new T.Vector3(2.5, 1.25, -10))).toBeLessThan(1e-9)
  camera.position.set(50, 20, 10)
  expect(pickSurface(camera, [wall], hit)?.object).toBe(wall)
  wall.position.z -= 1
  expect(pickSurface(camera, [wall], hit)).toBeUndefined()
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
