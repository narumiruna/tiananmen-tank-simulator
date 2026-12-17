import { readFile } from "node:fs/promises"
import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { createDesign, dimensions, wheelFaces } from "../src/itasha/design"
import { createLivery } from "../src/itasha/livery"
import { createVehicle, weather } from "../src/vehicle"

afterEach(() => vi.unstubAllGlobals())

async function model() {
  const file = await readFile("public/models/kestrel.glb")
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "")
  vi.stubGlobal("document", {
    createElement: () => {
      const ctx = {
        save() {},
        restore() {},
        translate() {},
        scale() {},
        clearRect() {},
        fillRect() {},
        beginPath() {},
        rect() {},
        clip() {},
        drawImage() {},
      }
      const canvas = { getContext: () => ({ ...ctx, canvas }) }
      return canvas
    },
  })
  return scene
}

test("the stock shell keeps its geometry, material tones and weathering under a removable wrap", async () => {
  const scene = await model()
  weather(scene, new T.Texture())
  const meshes = scene.getObjectsByProperty("isMesh", true) as T.Mesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >[]
  const originals = meshes.map((mesh) => ({
    mesh,
    geometry: mesh.geometry,
    material: mesh.material,
    color: mesh.material.color.clone(),
  }))
  const livery = createLivery(scene)
  const design = createDesign()
  expect(design.color).toBeNull()
  livery.update(design)
  expect(scene.getObjectsByProperty("isMesh", true)).toHaveLength(meshes.length)
  const wrapped = originals.filter(
    ({ mesh, geometry }) =>
      mesh.geometry !== geometry && !/^(Wheel|Barrel)/.test(mesh.parent?.name ?? ""),
  )
  expect(new Set(wrapped.map(({ mesh }) => mesh.parent?.name))).toEqual(
    new Set(["HullPaint", "TurretPaint"]),
  )
  for (const { mesh, geometry, material, color } of wrapped) {
    expect(mesh.material.color.equals(color)).toBe(true)
    expect(mesh.material.map).toBe(material.map)
    expect(mesh.geometry.attributes.uv.array).toEqual(geometry.attributes.uv.array)
    expect(mesh.geometry.attributes.uv1.array.every((n) => n >= 0 && n <= 1)).toBe(true)
  }
  design.color = "#ff00ff"
  livery.update(design)
  expect(wrapped[0].mesh.material.color.g).toBe(0)
  for (const { mesh, color, material } of originals) {
    if (!/^(Wheel|Barrel)/.test(mesh.parent?.name ?? "")) continue
    expect(mesh.material.color.equals(color)).toBe(true)
    expect(mesh.material.map).toBe(material.map)
  }
  livery.clear()
  for (const { mesh, geometry, material, color } of originals) {
    expect(mesh.geometry).toBe(geometry)
    expect(mesh.material).toBe(material)
    expect(mesh.material.color.equals(color)).toBe(true)
  }
})

function required<T>(value: T | undefined) {
  if (value === undefined) throw new Error("Missing model node or paintable hit")
  return value
}

function pick(
  livery: ReturnType<typeof createLivery>,
  target: T.Object3D,
  at: T.Vector3,
  from: T.Vector3,
) {
  const ray = new T.Raycaster(at.clone().add(from), from.clone().normalize().negate())
  const [hit] = ray.intersectObject(target)
  expect(hit).toBeDefined()
  return livery.point(hit)
}

test("each outer wheel has its own upright panel; inner faces, tread and muzzle block paint", async () => {
  const scene = await model()
  weather(scene, new T.Texture())
  const livery = createLivery(scene)
  livery.update(createDesign())
  scene.updateMatrixWorld()
  const seen = new Set<string>()
  const hull = required(scene.getObjectByName("Hull"))
  for (const wheel of hull.children.filter((n) => n.name.startsWith("Wheel"))) {
    const side = Math.sign(wheel.position.x)
    const from = new T.Vector3(side, 0, 0)
    const center = wheel.getWorldPosition(new T.Vector3())
    const point = required(pick(livery, scene, center, from))
    expect(point.face).toBe(`wheel${wheel.name.slice(5)}`)
    seen.add(point.face)
    expect(point.x).toBeCloseTo(dimensions[point.face][0] / 2)
    expect(point.y).toBeCloseTo(dimensions[point.face][1] / 2)
    const corner = required(
      pick(livery, wheel, center.clone().add(new T.Vector3(0, 0.12, -side * 0.16)), from),
    )
    expect(corner.x).toBeGreaterThan(point.x)
    expect(corner.y).toBeLessThan(point.y)
    expect(pick(livery, wheel, center, from.clone().negate())).toBeUndefined()
    expect(pick(livery, wheel, center, new T.Vector3(0, 1, 0))).toBeUndefined()
  }
  expect(seen.size).toBe(12)
  expect(seen).toEqual(new Set(wheelFaces))
  const barrel = required(scene.getObjectByName("BarrelPaint"))
  const tip = required(scene.getObjectByName("FlashOrigin")).getWorldPosition(new T.Vector3())
  expect(pick(livery, barrel, tip, new T.Vector3(0, 0, -1))).toBeUndefined()
  for (const x of [-0.003, 0.003]) {
    const at = barrel.localToWorld(new T.Vector3(x, 0, -1))
    const hit = required(pick(livery, barrel, at, new T.Vector3(0, -1, 0)))
    expect(hit.face).toBe("barrel")
    expect(Math.min(hit.y, dimensions.barrel[1] - hit.y)).toBeLessThan(2)
  }
})

test("in-game wheel instances and the elevating barrel keep their local paint coordinates", async () => {
  const scene = await model()
  const update = createVehicle(scene, new T.Texture())
  const car = new Simulation()
  car.heading = car.azimuth = 0
  const livery = createLivery(scene)
  livery.update(createDesign())
  const hull = required(scene.getObjectByName("Hull"))
  const barrel = required(scene.getObjectByName("BarrelPaint"))
  function sample() {
    update(car, 0, car.azimuth, [0.8, 0])
    scene.updateMatrixWorld()
    const at = barrel.localToWorld(new T.Vector3(0, 0, -1.2))
    const top = new T.Vector3(0, 1, 0).transformDirection(barrel.matrixWorld)
    const points = [required(pick(livery, barrel, at, top))]
    for (const side of [-1, 1]) {
      const wheel = hull.getObjectByName(side < 0 ? "WheelL" : "WheelR")
      if (!(wheel instanceof T.InstancedMesh)) throw new Error("Missing wheel batch")
      expect(wheel.count).toBe(6)
      const pose = new T.Matrix4()
      for (let i = 0; i < wheel.count; i++) {
        wheel.getMatrixAt(i, pose)
        const center = new T.Vector3(0, 0.09, 0.1).applyMatrix4(pose).applyMatrix4(hull.matrixWorld)
        points.push(required(pick(livery, hull, center, new T.Vector3(side, 0, 0))))
      }
    }
    return points
  }
  const left = hull.getObjectByName("WheelL") as T.InstancedMesh
  const clean = left.material.color.clone()
  const before = sample()
  const muddy = left.material.color.clone()
  expect(muddy).not.toEqual(clean)
  expect(before.map((p) => p.face)).toEqual(["barrel", ...wheelFaces])
  car.left = 0.42
  car.right = -0.25
  car.azimuth = 0.8
  const after = sample()
  after.forEach(({ face, x, y }, i) => {
    expect(face).toBe(before[i].face)
    expect(x).toBeCloseTo(before[i].x)
    expect(y).toBeCloseTo(before[i].y)
  })
  livery.clear()
  expect(left.material.color).toEqual(muddy)
  update(car, 0, 0, [0, 0])
  expect(left.material.color).toEqual(clean)
})
