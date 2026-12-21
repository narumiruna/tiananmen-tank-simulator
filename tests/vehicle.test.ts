import { readFile } from "node:fs/promises"
import { Box3, DataTexture, InstancedMesh, Mesh, Texture, Vector3 } from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { verticalAim } from "../src/input"
import { createVehicle, weather } from "../src/vehicle"

afterEach(() => {
  vi.unstubAllGlobals()
})

test("vertical aim uses the full range on each side of neutral and ignores free look", () => {
  for (const [height, aim] of [
    [-0.15, 1],
    [-0.075, 0.5],
    [0, 0],
    [0.31, -0.5],
    [0.62, -1],
  ]) {
    expect(verticalAim({ aiming: true, height })).toBeCloseTo(aim)
    expect(verticalAim({ aiming: false, height })).toBe(0)
  }
})

test("the welded casting keeps the stock bounds and barrel UVs and releases its maps", async () => {
  const file = await readFile("public/models/kestrel.glb")
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, "")
  function enamel(part: string) {
    const mesh = scene
      .getObjectByName(part)
      ?.children.find((node) => node instanceof Mesh && node.material.name === "Sage enamel")
    if (!(mesh instanceof Mesh)) throw new Error(`Missing enamel on ${part}`)
    return mesh
  }
  const bounds = new Box3().setFromObject(scene, true)
  const barrel = enamel("BarrelPaint")
  const uv = barrel.geometry.getAttribute("uv").clone()
  const patina = new Texture()
  weather(scene, patina)
  expect(new Box3().setFromObject(scene, true)).toEqual(bounds)
  expect(barrel.geometry.getAttribute("uv").array).toEqual(uv.array)
  const hull = enamel("HullPaint").material
  const turret = enamel("TurretPaint").material
  expect(turret.map).not.toBe(hull.map)
  expect(barrel.material.map).toBe(hull.map)
  const dispose = vi.fn()
  for (const m of [turret, hull]) {
    expect(m.roughnessMap).toBeInstanceOf(DataTexture)
    expect(m.roughnessMap).toBe(m.metalnessMap)
    expect(m.bumpMap).toBe(m.roughnessMap)
    m.map.addEventListener("dispose", dispose)
    m.roughnessMap.addEventListener("dispose", dispose)
  }
  patina.dispose()
  expect(dispose).toHaveBeenCalledTimes(4)
})

test("mud tints running gear independently and leaves the hull clean", async () => {
  const file = await readFile("public/models/kestrel.glb")
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, "")
  const hull = scene.getObjectByName("Hull")
  if (!hull) throw new Error("Missing hull")
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => ({ fillRect: vi.fn() }) }),
  })
  const update = createVehicle(scene, new Texture())
  const car = new Simulation()
  const gear = hull.children.filter((node) => node instanceof InstancedMesh)
  const paint: Mesh[] = []
  hull.traverse((node) => {
    if (node instanceof Mesh && !(node instanceof InstancedMesh)) paint.push(node)
  })
  expect(paint.length).toBeGreaterThan(0)
  const colors = () => gear.map((mesh) => mesh.material.color.getHex())
  const hullColors = () => paint.map((mesh) => mesh.material.color.getHex())
  const clean = colors()
  const shell = hullColors()
  update(car, 0, 0, [1, 0])
  expect(colors()).not.toEqual(clean)
  const left = colors()
  update(car, 0, 0, [0, 1])
  expect(colors()).not.toEqual(clean)
  expect(colors()).not.toEqual(left)
  expect(hullColors()).toEqual(shell)
  update(car, 0, 0, [0, 0])
  expect(colors()).toEqual(clean)
})

test("only the barrel pitches, carrying the flash at its tip as the turret turns", async () => {
  const file = await readFile("public/models/kestrel.glb")
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, "")
  const hull = scene.getObjectByName("Hull")
  const turret = scene.getObjectByName("Turret")
  const barrel = scene.getObjectByName("Barrel")
  if (!hull || !turret || !barrel) throw new Error("Missing vehicle nodes")
  expect(barrel.parent).toBe(turret)
  const tip = new Box3().setFromObject(barrel, true).min.z
  const marker = barrel.getObjectByName("FlashOrigin")
  expect(marker?.getWorldPosition(new Vector3()).z).toBeCloseTo(tip, 5)
  const pivot = barrel.position.clone()
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => ({ fillRect: vi.fn() }) }),
  })
  const update = createVehicle(scene, new Texture())
  const car = new Simulation()
  const flash = update(car, 0, 0)
  expect(flash).toBe(marker)
  const neutral = flash.getWorldPosition(new Vector3())
  for (const [aim, angle] of [
    [1, 0.0525],
    [-1, -0.08],
  ]) {
    car.azimuth += 0.6
    update(car, 0.02, aim)
    expect(hull.rotation.x).toBeCloseTo(0.02)
    expect(turret.rotation.x).toBe(0)
    expect(turret.rotation.y).toBeCloseTo(car.heading - car.azimuth)
    expect(barrel.position).toEqual(pivot)
    expect(barrel.rotation.x).toBeCloseTo(angle, 5)
    update(car, 0, aim)
    const height = flash.getWorldPosition(new Vector3()).y
    expect((height - neutral.y) * aim).toBeGreaterThan(0)
  }

  car.reset()
  update(car, 0, 0)
  expect(flash.getWorldPosition(new Vector3()).distanceTo(neutral)).toBeCloseTo(0, 5)
})
