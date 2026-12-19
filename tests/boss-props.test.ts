import { readFile } from "node:fs/promises"
import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, expect, test, vi } from "vitest"
import { createBossProps } from "../src/survival/boss-props"
import { enemyAt, majors } from "../src/survival/enemies"
import { size } from "../src/survival/figures"

afterEach(() => {
  vi.restoreAllMocks()
})

test.each(majors)("%s has a compact, lit PBR attachment with a matching source", async (id) => {
  const data = await readFile(`public/models/bosses/${id}.glb`)
  const source = await readFile(`art/bosses/${id}.blend`)
  expect(source.length).toBeGreaterThan(0)
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, "")
  const bounds = new T.Box3().setFromObject(scene)
  expect(bounds.max.y).toBeGreaterThan(1)
  expect(bounds.min.y).toBeGreaterThanOrEqual(0)
  let meshes = 0
  scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    meshes++
    expect(node.material).toBeInstanceOf(T.MeshStandardMaterial)
    expect(node.geometry.attributes.normal).toBeDefined()
  })
  expect(meshes).toBeGreaterThan(0)
  expect(meshes).toBeLessThanOrEqual(5)
})

function setup() {
  const root = new T.Group()
  const model = new T.Group()
  const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
  const geometry = vi.spyOn(mesh.geometry, "dispose")
  const material = vi.spyOn(mesh.material, "dispose")
  model.add(mesh)
  const load = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockResolvedValue({ scene: model } as Awaited<ReturnType<GLTFLoader["loadAsync"]>>)
  const owner = enemyAt({ x: 12, z: 20 }, { x: 0, z: 10 }, 35, 0, Math.random, "runner", "phantom")
  const props = createBossProps(root)
  return { root, model, geometry, material, load, owner, props }
}

test("load once per fight, track position and visibility, release the model on clear", async () => {
  const { root, model, geometry, material, load, owner, props } = setup()
  props.update(owner, 1, 0)
  await Promise.resolve()
  if (!owner.encounter) throw new Error("Missing encounter")
  owner.encounter.hiddenUntil = 3
  props.update(owner, 2, 0)
  expect(model.parent).toBe(root)
  expect(model.visible).toBe(false)
  owner.x = 24
  props.update(owner, 4, 2)
  expect(model.visible).toBe(true)
  expect(model.position.toArray()).toEqual([24, 2, 20])
  expect(model.scale.x).toBe(size(owner))
  expect(load).toHaveBeenCalledExactlyOnceWith("/models/bosses/phantom.glb")
  props.update(undefined, 5, 0)
  props.dispose()
  expect(model.parent).toBeNull()
  expect(geometry).toHaveBeenCalledTimes(1)
  expect(material).toHaveBeenCalledTimes(1)
})

test("a late load cannot attach to a disposed run", async () => {
  const { model, geometry, material, owner, props } = setup()
  props.update(owner, 1, 0)
  props.dispose()
  await Promise.resolve()
  expect(model.parent).toBeNull()
  expect(geometry).toHaveBeenCalledTimes(1)
  expect(material).toHaveBeenCalledTimes(1)
})

test("a missing asset does not block the encounter or retry every frame", async () => {
  const { root, load, owner, props } = setup()
  load.mockRejectedValueOnce(new Error("missing"))
  props.update(owner, 1, 0)
  await Promise.resolve()
  props.update(owner, 2, 0)
  expect(root.children).toHaveLength(0)
  expect(load).toHaveBeenCalledTimes(1)
})
