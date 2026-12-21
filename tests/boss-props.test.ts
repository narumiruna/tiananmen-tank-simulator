import { readFile } from "node:fs/promises"
import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, expect, test, vi } from "vitest"
import { createBossProps } from "../src/survival/boss-props"
import { enemyAt, leader, type Major, majors } from "../src/survival/enemies"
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

async function summon(id: Major, enhanced = false) {
  const wave = enhanced ? 60 : (majors.indexOf(id) + 1) * 5
  const selected = leader(wave, () => (majors.indexOf(id) + 0.5) / majors.length)
  expect(selected.boss).toBe(id)
  const boss = enemyAt(
    { x: 0, z: 20 },
    { x: 0, z: 10 },
    wave,
    0,
    Math.random,
    selected.kind,
    selected.boss,
  )
  const data = await readFile(`public/models/bosses/${id}.glb`)
  const asset = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, "")
  const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValue(asset)
  const root = new T.Group()
  const props = createBossProps(root)
  props.update(boss, 1, 0)
  await Promise.resolve()
  props.update(boss, 2, 0)
  expect(root.children).toEqual([asset.scene])
  return { model: asset.scene, props, load, boss }
}

test.each(majors)(
  "%s mounts weathered geometry within the boss footprint and frees shared grain once",
  async (id) => {
    const { model, props, boss, load } = await summon(id)
    const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
    model.traverse((node) => {
      if (node instanceof T.Mesh) meshes.push(node)
    })
    const grain = meshes[0].material.map
    if (!grain) throw new Error("Missing casting grain")
    const dispose = vi.spyOn(grain, "dispose")
    const releases = meshes.flatMap(({ geometry, material }) => {
      const { position, normal, uv, color } = geometry.attributes
      expect([normal.count, uv.count, color.count]).toEqual(Array(3).fill(position.count))
      expect(material.map).toBe(grain)
      expect(material.bumpMap).toBe(grain)
      return [vi.spyOn(geometry, "dispose"), vi.spyOn(material, "dispose")]
    })
    expect(meshes.length).toBeGreaterThan(5)
    expect(meshes.length).toBeLessThanOrEqual(7)
    const bounds = new T.Box3().setFromObject(model)
    expect(bounds.min.y).toBeGreaterThan(0)
    expect(bounds.max.y).toBeLessThan(3.25 * size(boss))
    expect(bounds.max.x - bounds.min.x).toBeLessThan(2.6 * size(boss))
    expect(load).toHaveBeenCalledExactlyOnceWith(`/models/bosses/${id}.glb`)
    props.update(undefined, 3, 0)
    props.dispose()
    for (const release of [...releases, dispose]) expect(release).toHaveBeenCalledTimes(1)
  },
)

test("the driller graft follows gait but holds still under reduced motion without moving the boss", async () => {
  const { model, boss, props } = await summon("driller", true)
  const shoulder = model.getObjectByName("Shoulder graft")
  if (!shoulder) throw new Error("Missing shoulder")
  const saved = structuredClone(boss)
  expect(saved.encounter?.enhanced).toBe(true)
  const angle = shoulder.rotation.z
  props.update(boss, 3, 0)
  expect(shoulder.rotation.z).not.toBe(angle)
  props.update(boss, 4, 0, 2.4, undefined, true)
  shoulder.updateMatrix()
  const still = shoulder.matrix.clone()
  props.update(boss, 5, 0, 2.4, undefined, true)
  shoulder.updateMatrix()
  expect(shoulder.matrix).toEqual(still)
  expect(boss).toEqual(saved)
  props.dispose()
})

test("the press drops and follows the striking shoulder through planted contact", async () => {
  const { model, boss, props } = await summon("driller")
  const shoulder = model.getObjectByName("Shoulder graft")
  if (!shoulder) throw new Error("Missing shoulder")
  const stance = { planted: 1, hand: 1, swell: 0 }
  boss.attackAt = 4
  props.update(boss, 3.76, 0, 0, stance)
  const ready = shoulder.position.clone()
  boss.attackAt = 4 + boss.interval
  props.update(boss, 4, 0, 0, stance)
  expect(shoulder.position.y).toBeLessThan(ready.y)
  expect(shoulder.position.z).toBeGreaterThan(ready.z)
  props.dispose()
})

test.each(["duality", "emperor", "redSun"] as const)(
  "%s changes form without reloading the attachment",
  async (id) => {
    const { model, boss, props, load } = await summon(id)
    if (!boss.encounter) throw new Error("Missing encounter")
    const values = () => {
      const result: number[] = []
      model.traverse((node) => {
        if (node instanceof T.Mesh)
          result.push(node.material.color.r, node.material.emissiveIntensity)
      })
      return result
    }
    let prior = values()
    for (let phase = 2; phase <= (id === "redSun" ? 4 : 2); phase++) {
      boss.encounter.phase = phase
      props.update(boss, phase + 1, 0)
      expect(values()).not.toEqual(prior)
      prior = values()
    }
    expect(load).toHaveBeenCalledTimes(1)
    props.dispose()
  },
)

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

test("re-adding the same boss does not revive a superseded request", async () => {
  const { root, load, owner, props, model, geometry } = setup()
  const next = new T.Group()
  load.mockResolvedValueOnce({ scene: model } as Awaited<ReturnType<GLTFLoader["loadAsync"]>>)
  load.mockResolvedValueOnce({ scene: next } as Awaited<ReturnType<GLTFLoader["loadAsync"]>>)
  props.update(owner, 1, 0)
  props.update(undefined, 2, 0)
  props.update(owner, 3, 0)
  await Promise.resolve()
  expect(geometry).toHaveBeenCalledTimes(1)
  expect(root.children).toEqual([next])
  props.dispose()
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
