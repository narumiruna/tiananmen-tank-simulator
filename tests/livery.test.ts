import { readFile } from "node:fs/promises"
import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, expect, test, vi } from "vitest"
import { createDesign } from "../src/itasha/design"
import { createLivery } from "../src/itasha/livery"
import { weather } from "../src/vehicle"

afterEach(() => vi.unstubAllGlobals())

test("the stock shell keeps its geometry, material tones and weathering under a removable wrap", async () => {
  const file = await readFile("public/models/kestrel.glb")
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "")
  weather(scene, new T.Texture())
  vi.stubGlobal("document", {
    createElement: () => {
      const ctx = {
        save() {},
        restore() {},
        translate() {},
        scale() {},
        clearRect() {},
        drawImage() {},
      }
      const canvas = { getContext: () => ({ ...ctx, canvas }) }
      return canvas
    },
  })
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
  const wrapped = originals.filter(({ mesh, geometry }) => mesh.geometry !== geometry)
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
  livery.clear()
  for (const { mesh, geometry, material, color } of originals) {
    expect(mesh.geometry).toBe(geometry)
    expect(mesh.material).toBe(material)
    expect(mesh.material.color.equals(color)).toBe(true)
  }
})
