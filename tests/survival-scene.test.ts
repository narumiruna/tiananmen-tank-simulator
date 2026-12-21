import * as T from "three"
import { afterEach, expect, test, vi } from "vitest"
import { createOverheadView } from "../src/camera"
import { Simulation } from "../src/game"
import { preferences } from "../src/preferences"
import { pickSurface } from "../src/surfaces"
import { effectRadius, inEffect, warning } from "../src/survival/encounters"
import { enemyAt } from "../src/survival/enemies"
import { rules } from "../src/survival/rules"
import { type Boss, type Kind, Run } from "../src/survival/run"
import { createHorde } from "../src/survival/scene"
import { maxShots } from "../src/survival/shots"
import { deckHeight } from "../src/terrain"

const defaults = structuredClone(preferences)
afterEach(() => {
  Object.assign(preferences.survival, defaults.survival)
  Object.assign(preferences.overhead, defaults.overhead)
})

function fixture(tuning: typeof rules | "overhead" = rules, face?: T.Texture) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(47, 16 / 9, 0.15, 470)
  camera.position.set(0, 1.1, 10)
  const run = new Run(() => 0, true, tuning)
  const horde = createHorde(scene, run.progress.tuning, face)
  function spawn(kind: Kind, boss: Boss | null = null, wave = 1) {
    const enemy = enemyAt({ x: 0, z: 0 }, camera.position, wave, 0, () => 0, kind, boss)
    run.enemies.push(enemy)
    return enemy
  }
  function mesh(name: string) {
    return scene.getObjectByName(name) as T.InstancedMesh<T.BufferGeometry, T.Material>
  }
  return { scene, camera, horde, run, spawn, mesh }
}

test("both portrait levels share a pose and hit rig, but not the costume texture lifetime", () => {
  const face = new T.Texture()
  const { horde, run, camera, scene, spawn, mesh } = fixture(rules, face)
  const walker = spawn("walker")
  const near = mesh("Undead faces")
  const far = mesh("Distant faces")
  const body = scene.getObjectByName("Undead anatomy") as T.BatchedMesh
  const pose = new T.Matrix4()
  const coarse = new T.Matrix4()
  const releaseFace = vi.fn()
  const releaseCloth = vi.fn()
  face.addEventListener("dispose", releaseFace)
  if (!(body.material instanceof T.MeshStandardMaterial)) throw new Error("Missing material")
  body.material.map?.addEventListener("dispose", releaseCloth)
  horde.update(run, camera, false)
  for (const part of [near, far, body]) {
    expect(part.castShadow).toBe(true)
    expect(part.receiveShadow).toBe(true)
  }
  expect(near.material).toMatchObject({ map: face })
  expect(far.material).toMatchObject({ map: face })
  expect(near.count).toBe(1)
  expect(far.count).toBe(0)
  expect(near.geometry.attributes.position.count).toBeGreaterThan(
    far.geometry.attributes.position.count,
  )
  near.getMatrixAt(0, pose)
  const closeHit = horde.pick(run, camera)
  expect(closeHit).toBeDefined()
  expect(mesh("Figures").visible).toBe(false)
  camera.position.z = 55
  horde.update(run, camera, false)
  expect(near.count).toBe(0)
  expect(far.count).toBe(1)
  far.getMatrixAt(0, coarse)
  expect(coarse).toEqual(pose)
  const distantHit = horde.pick(run, camera)
  expect(distantHit?.object).toBe(closeHit?.object)
  expect(distantHit?.point.z).toBeCloseTo(closeHit?.point.z ?? -1)
  walker.x = 200
  horde.update(run, camera, false)
  expect(body.visible).toBe(false)
  expect(far.count).toBe(0)
  expect(horde.pick(run, camera)).toBeUndefined()
  horde.dispose()
  expect(releaseCloth).toHaveBeenCalledOnce()
  expect(releaseFace).not.toHaveBeenCalled()
})

test("the crosshair returns the nearest live figure or obstruction, even before a render", () => {
  const { horde, camera, run, spawn } = fixture()
  const far = spawn("walker")
  far.z = -4
  const near = spawn("runner")
  const wall = new T.Mesh(new T.PlaneGeometry(10, 10))
  function obstruction(z: number) {
    wall.position.z = z
    const surface = pickSurface(camera, [wall])
    if (!surface) throw new Error("Missing test wall")
    return { ...surface, kind: "masonry" as const, index: -1 }
  }
  const behind = obstruction(-2)
  const hit = horde.pick(run, camera, behind)
  expect(hit?.kind).toBe("enemy")
  expect(hit?.distance).toBeLessThan(10)
  expect(hit?.point.z).toBeGreaterThan(0)
  expect(hit?.normal.z).toBeGreaterThan(0)
  const front = obstruction(4)
  expect(horde.pick(run, camera, front)).toBe(front)
  near.x = 40
  expect(horde.pick(run, camera, behind)).toBe(behind)
  expect(horde.pick(run, camera)?.point.z).toBeLessThan(-3)
  run.enemies.length = 0
  expect(horde.pick(run, camera)).toBeUndefined()
})

test.each([45, 60, 90] as const)(
  "book picks the visible figure's feet at %i degrees, not the next frame's pose",
  (angle) => {
    const { horde, run, spawn } = fixture("overhead")
    const view = createOverheadView(angle)
    view.resize(16 / 9)
    const car = new Simulation()
    view.follow(car, 1)
    spawn("walker").z = car.z
    const enemy = spawn("brute", "titan")
    enemy.x = car.x + 6
    enemy.z = car.z - 3
    const target = new T.Vector3(enemy.x, 0, enemy.z)
    view.camera.updateMatrixWorld()
    const at = target.clone().setY(2.1).project(view.camera)
    const aim = new T.Vector2(at.x, at.y)
    const hit = horde.pick(run, view.camera, undefined, aim)
    enemy.x += 5
    expect(hit?.point).toEqual(target)
    horde.dispose()
  },
)

test.each(["chase", "overhead"])("%s blast deaths fly apart and cannot block shots", (mode) => {
  const { horde, run, camera, spawn, mesh } = fixture(mode === "overhead" ? "overhead" : rules)
  const car = new Simulation()
  car.z = 10
  const view = createOverheadView(90)
  view.resize(16 / 9)
  view.follow(car, 1)
  const active = run.overhead ? view.camera : camera
  for (const x of [-1, 1]) spawn("walker").x = x
  run.progress.ranks.damage = 5
  run.step(0, car, () => true, { x: 0, z: 0 })
  expect(run.kills).toBe(2)
  expect(run.progress.xp).toBe(20)
  expect(run.hits.map((hit) => hit.blastHeading)).toEqual([-Math.PI / 2, Math.PI / 2])
  function positions(time: number) {
    run.time = time
    horde.update(run, active, false)
    const shadows = mesh("Contact shadows")
    const eyes = mesh("Eyes & markings")
    expect(shadows.count).toBe(2)
    expect(eyes.count).toBe(4)
    return [0, 1].map((index) => {
      const pose = new T.Matrix4()
      shadows.getMatrixAt(index, pose)
      const x = pose.elements[12]
      eyes.getMatrixAt(2 * index, pose)
      return { x, y: pose.elements[13] }
    })
  }
  const start = positions(0)
  const airborne = positions(0.12)
  expect(positions(0.12)).toEqual(airborne)
  expect(horde.pick(run, camera)).toBeUndefined()
  const down = positions(0.5)
  for (let i = 0; i < 2; i++) {
    expect(airborne[i].y).toBeGreaterThan(start[i].y)
    expect(down[i].y).toBeLessThan(0.7)
    expect(down[i].x * start[i].x).toBeGreaterThan(3)
  }
  horde.update(run, active, true)
  expect(mesh("Figures").count).toBe(0)
  run.time = 0.6
  horde.update(run, active, false)
  expect(mesh("Figures").count).toBe(0)
  horde.dispose()
})

test("the upgrade reveal advances only existing falls and does not replay them", () => {
  const { horde, run, camera, mesh, spawn } = fixture()
  const enemy = spawn("walker")
  run.enemies.pop()
  const hit = { x: 0, z: 0, amount: 80, time: 0, enemy }
  run.hits.push({ ...hit, crushHeading: 0 }, { ...hit, time: 0.5, blastHeading: 0 })
  run.time = 0.5
  const before = run.checkpoint()
  function pose(fallTime?: number) {
    horde.update(run, camera, false, fallTime)
    const eyes = mesh("Eyes & markings")
    const first = new T.Matrix4()
    eyes.getMatrixAt(0, first)
    return { count: eyes.count, first }
  }
  const initial = pose()
  expect(initial.count).toBe(4)
  const revealed = pose(0.8)
  expect(revealed.count).toBe(2)
  expect(revealed.first).not.toEqual(initial.first)
  expect(pose(0.8)).toEqual(revealed)
  expect(pose()).toEqual(revealed)
  expect(run.checkpoint()).toEqual(before)
  run.time = 0.95
  expect(pose().count).toBe(0)
  run.hits.push({ ...hit, time: run.time, blastHeading: 0 })
  expect(pose().count).toBe(2)
  horde.dispose()
})

test("the overhead batch keeps both tracer pieces for every in-flight shot", () => {
  const { horde, run, camera, mesh } = fixture("overhead")
  for (let i = 0; i < maxShots; i++) run.shots.push({ x: i, z: 0, age: 0.5, angle: 0 })
  horde.update(run, camera, false)
  expect(mesh("Overhead shots").count).toBe(2 * maxShots)
  horde.dispose()
})

test.each(["chase", "overhead"])("%s crush falls follow travel and game time", (mode) => {
  const overhead = mode === "overhead"
  const { run, camera, horde, spawn, mesh } = fixture(overhead ? "overhead" : rules)
  const car = new Simulation()
  const direction = overhead ? -1 : 1
  Object.assign(car, { z: -3 * direction, speed: -4 * direction, heading: 0 })
  const view = createOverheadView(90)
  view.resize(16 / 9)
  view.follow(car, 1)
  const active = overhead ? view.camera : camera
  preferences[overhead ? "overhead" : "survival"].numbers = "all"
  spawn("walker")
  run.step(0, car, () => true)
  expect(run.kills).toBe(1)
  function eyes(time: number) {
    run.time = time
    horde.update(run, active, false)
    const lights = mesh("Eyes & markings")
    expect(lights.count).toBe(2)
    const matrix = new T.Matrix4()
    lights.getMatrixAt(0, matrix)
    return new T.Vector3().setFromMatrixPosition(matrix)
  }
  const start = eyes(0)
  const labels = mesh("Health & damage").count
  expect(labels).toBeGreaterThan(0)
  expect(horde.pick(run, camera)).toBeUndefined()
  const midway = eyes(0.25)
  expect(eyes(0.25)).toEqual(midway)
  expect(midway.y).toBeLessThan(start.y)
  expect(midway.y).toBeGreaterThan(1)
  const down = eyes(0.52)
  expect(down.y).toBeLessThan(0.7)
  expect(down.z * direction).toBeGreaterThan(2)
  horde.update(run, active, true)
  expect(mesh("Figures").count).toBe(0)
  // Removing the preference must not make an old fall reappear.
  run.time = 0.6
  horde.update(run, active, false)
  expect(mesh("Figures").count).toBe(0)
  expect(mesh("Health & damage").count).toBe(labels)
  horde.dispose()
})

test("supply markers and warning effects do not intercept the crosshair", () => {
  const { horde, camera, run, spawn, mesh } = fixture()
  const source = spawn("spitter")
  run.enemies.length = 0
  run.progress.supplies.push({ x: 0, z: 2, kind: "ammo" }, { x: 0, z: 5, kind: "repair" })
  run.effects.push({
    kind: "spit",
    source,
    origin: source,
    x: 0,
    z: 6,
    start: 0,
    active: 1,
    end: 1.35,
    next: 1,
    radius: 3,
  })
  run.time = 0.5
  horde.update(run, camera, false)
  expect(mesh("Supplies").count).toBeGreaterThan(0)
  expect(mesh("Boundaries").count).toBeGreaterThan(2)
  const projectile = new T.Matrix4()
  mesh("Spores").getMatrixAt(0, projectile)
  expect(projectile.elements[13]).toBeGreaterThan(2)
  expect(projectile.elements[14]).toBeCloseTo(3)
  expect(horde.pick(run, camera)).toBeUndefined()
  run.time = 1.1
  horde.update(run, camera, false)
  mesh("Spores").getMatrixAt(0, projectile)
  expect(projectile.elements[13]).toBeLessThan(1)
  run.effects.length = 0
  run.progress.supplies.length = 0
  horde.update(run, camera, false)
  for (const name of ["Spores", "Hazards", "Boundaries", "Supplies", "Indicators"])
    expect(mesh(name).count).toBe(0)
})

test.each(["sonic", "tongue"] as const)("%s warnings match the attack on a bridge", (kind) => {
  const { run, horde, scene, camera, spawn } = fixture()
  const source = spawn("walker", kind === "sonic" ? "conductor" : "toad", 15)
  source.z = -73
  const effect = warning(source, { x: 0, z: -101 }, kind, kind === "sonic" ? 30 : 2.5, 1, 1)
  run.effects.push(effect)
  const path = scene.getObjectByName("Attack paths") as T.Mesh
  horde.update(run, camera, true)
  expect(path.visible).toBe(false)
  for (const time of [1.5, 2]) {
    run.time = time
    horde.update(run, camera, true)
    expect(path.visible).toBe(true)
    scene.updateMatrixWorld()
    const ray = new T.Raycaster()
    ray.ray.direction.set(0, -1, 0)
    for (const [x, z] of [
      [0.3, -71],
      [0.2, -77],
      [0.1, -89],
      [2, -90],
      [3, -85],
      [9, -80],
      [12, -89],
      [1, -102],
      [0.1, -104],
    ]) {
      ray.ray.origin.set(x, 5, z)
      const hit = ray.intersectObject(path)[0]
      expect(!!hit, `${x},${z}`).toBe(inEffect(effect, { x, z }, time))
      if (hit) expect(Math.abs(hit.point.y - deckHeight(z))).toBeLessThan(0.14)
    }
    expect((scene.getObjectByName("Hazards") as T.InstancedMesh).count).toBe(0)
  }
  run.time = effect.end
  horde.update(run, camera, false)
  expect(path.visible).toBe(false)
  horde.dispose()
})

test.each(["illusion", "clones"] as const)(
  "%s creates a visible decoy but never a pick or a second enemy",
  (kind) => {
    const { run, camera, horde, mesh, spawn } = fixture()
    const source = spawn("walker", kind === "illusion" ? "empress" : "phantom", 20)
    source.x = 15
    run.effects.push(warning(source, { x: 0, z: 0 }, kind, 3, 0, 1, 4))
    horde.update(run, camera, false)
    expect(mesh("Decoys").count).toBe(0)
    run.time = 1
    horde.update(run, camera, true)
    expect(mesh("Decoys").count).toBeGreaterThan(10)
    expect(horde.pick(run, camera)).toBeUndefined()
    expect(run.enemies).toEqual([source])
    run.time = 5
    horde.update(run, camera, false)
    expect(mesh("Decoys").count).toBe(0)
    horde.dispose()
  },
)

test("vanish hides the source, its shadow, hit labels and pick until reappearance", () => {
  const { run, camera, horde, mesh, spawn } = fixture()
  camera.position.y = 3.5
  const source = spawn("walker", "phantom", 35)
  if (!source.encounter) throw new Error("Missing encounter")
  source.encounter.hiddenUntil = 1
  preferences.survival.numbers = "all"
  run.hits.push({ ...source, enemy: source, amount: 25, time: 0 })
  run.effects.push(warning(source, { x: 4, z: 0 }, "vanish", 4, 0, 1))
  expect(horde.pick(run, camera)).toBeUndefined()
  horde.update(run, camera, true)
  for (const name of ["Figures", "Contact shadows", "Health & damage"])
    expect(mesh(name).count).toBe(0)
  expect(mesh("Attack markers").count).toBeGreaterThan(0)
  run.time = 1
  horde.update(run, camera, true)
  expect(horde.pick(run, camera)).toBeDefined()
  expect(mesh("Contact shadows").count).toBe(1)
  horde.dispose()
})

test("leap lifts the pickable body but not the landing warning", () => {
  const { run, camera, horde, mesh, spawn } = fixture()
  camera.position.y = 3.5
  const source = spawn("brute", "toad", 40)
  run.effects.push(warning(source, { x: 0, z: 5 }, "leap", 8, 0, 1))
  run.time = 0.5
  horde.update(run, camera, false)
  expect(horde.pick(run, camera)).toBeUndefined()
  const matrix = new T.Matrix4()
  mesh("Hazards").getMatrixAt(0, matrix)
  expect(matrix.elements[14]).toBe(5)
  expect(matrix.elements[13]).toBeLessThan(0.1)
  horde.update(run, camera, true)
  expect(horde.pick(run, camera)).toBeDefined()
  run.time = 1
  horde.update(run, camera, false)
  expect(horde.pick(run, camera)).toBeDefined()
  horde.dispose()
})

test("domain grows at the simulation radius and buff and revival cues expire on game time", () => {
  const { run, camera, horde, mesh, spawn } = fixture()
  const boss = spawn("walker", "emperor", 50)
  if (!boss.encounter) throw new Error("Missing encounter")
  boss.encounter.transitionUntil = 1.6
  spawn("runner").buffUntil = 2
  const domain = warning(boss, boss, "domain", 24, 0, 1, 7)
  run.effects.push(domain)
  const matrix = new T.Matrix4()
  for (const time of [0.5, 1.6, 2, 4.5, 7.9]) {
    run.time = time
    horde.update(run, camera, true)
    mesh("Hazards").getMatrixAt(0, matrix)
    expect(matrix.elements[0]).toBeCloseTo(effectRadius(domain, time))
    expect(mesh("Boundaries").count).toBe(3 + (time < 1.6 ? 3 : 0) + (time < 2 ? 2 : 0))
  }
  horde.dispose()
})

test("the finale restores the sky and lighting on exit and disposal; books reach their marked impact", () => {
  const { run, scene, camera, horde, mesh, spawn } = fixture()
  scene.fog = new T.FogExp2(0xe3d7cc, 0.0026)
  const light = new T.HemisphereLight(0xe2eeff)
  scene.add(light)
  const boss = spawn("walker", "redSun", 55)
  const shot = warning(boss, { x: 12, z: 0 }, "barrage", 2, 0, 1.5)
  run.effects.push(shot)
  const matrix = new T.Matrix4()
  for (const t of [0, 0.5, 0.99]) {
    run.time = shot.active * t
    horde.update(run, camera, true)
    expect(scene.fog.color.getHex()).not.toBe(0xe3d7cc)
    expect(light.color.getHex()).not.toBe(0xe2eeff)
    expect(mesh("Red sky").visible).toBe(true)
    expect(mesh("Attack paths").visible).toBe(true)
    mesh("Attack markers").getMatrixAt(0, matrix)
    expect(matrix.elements[12]).toBeCloseTo(12 * t)
  }
  run.time = shot.active
  horde.update(run, camera, true)
  expect(mesh("Attack paths").visible).toBe(false)
  expect(mesh("Hazards").count).toBe(1)
  run.enemies.pop()
  horde.update(run, camera, false)
  expect(mesh("Red sky").visible).toBe(false)
  expect(scene.fog.color.getHex()).toBe(0xe3d7cc)
  expect(light.color.getHex()).toBe(0xe2eeff)
  run.enemies.push(boss)
  horde.update(run, camera, false)
  horde.dispose()
  expect(scene.fog.color.getHex()).toBe(0xe3d7cc)
  expect(light.color.getHex()).toBe(0xe2eeff)
})

test("the combined finale fits a small crowd budget without clipping warnings or impacts", () => {
  const { run, camera, horde, spawn, mesh, scene } = fixture({ ...rules, maxEnemies: 1 })
  const boss = spawn("walker", "redSun", 55)
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6
    const target = { x: 32 * Math.sin(angle), z: 32 * Math.cos(angle) }
    run.effects.push(warning(boss, target, "barrage", 2, 0, 1.5))
  }
  run.effects.push(warning(boss, boss, "frenzy", 25, 0, 1.3))
  run.effects.push(warning(boss, { x: 10, z: 10 }, "sunfall", 16, 0, 2.4, 4))
  for (const time of [0.5, 1.5]) {
    run.time = time
    horde.update(run, camera, false)
    expect(mesh("Hazards").count).toBe(14)
    scene.traverseVisible((item) => {
      if (!(item instanceof T.InstancedMesh)) return
      expect(item.count, item.name).toBeLessThan(item.instanceMatrix.count)
      expect(item.instanceMatrix.array.every(Number.isFinite), item.name).toBe(true)
    })
  }
  horde.dispose()
})

function bridgeLayers(scene: T.Scene) {
  const layers: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>[] = []
  scene.traverseVisible((item) => {
    if (item instanceof T.Mesh && item.geometry instanceof T.RingGeometry) layers.push(item)
  })
  return layers
}

test.each([
  [0, -78, 11],
  [13, -84, 11],
  [-26, -80, 3],
  [0, -89, 14],
])("warning circles follow the deck and approach at x=%i, z=%i, radius=%i", (x, z, radius) => {
  const { run, camera, horde, scene, spawn } = fixture()
  const source = spawn("spitter")
  run.enemies.length = 0
  run.effects.push({
    kind: "acid",
    source,
    origin: source,
    x,
    z,
    radius,
    start: 0,
    active: 1,
    next: 1,
    end: 6,
  })
  run.time = 0.5
  horde.update(run, camera, false)
  scene.updateMatrixWorld()
  const ray = new T.Raycaster()
  ray.ray.direction.set(0, -1, 0)
  // Check the fill, the shrinking warning ring and both sides of the outer rim.
  for (const fraction of [-0.97, -0.54, -0.2, 0.2, 0.54, 0.97]) {
    const at = z + radius * fraction
    ray.ray.origin.set(x + 0.01, 4, at)
    const hits = ray.intersectObject(scene)
    for (const name of Math.abs(fraction) > 0.5 ? ["Hazards", "Boundaries"] : ["Hazards"]) {
      const hit = hits.find(({ object }) => object.visible && object.name === name)
      if (!hit) throw new Error(`Missing ${name} at ${at}`)
      const gap = hit.point.y - deckHeight(at)
      expect(gap, `${name} at ${at}`).toBeGreaterThan(0.02)
      expect(gap, `${name} at ${at}`).toBeLessThan(0.14)
    }
  }

  const layers = bridgeLayers(scene)
  expect(layers).toHaveLength(3)
  for (const layer of layers) {
    const { index, attributes } = layer.geometry
    if (!index) throw new Error("Missing triangle indices")
    let span = 0
    for (let i = 0; i < index.count; i += 3) {
      const zs = [i, i + 1, i + 2].map((j) => attributes.position.getZ(index.getX(j)))
      span = Math.max(span, (Math.max(...zs) - Math.min(...zs)) * layer.scale.z)
    }
    expect(span).toBeLessThan(1.5)
  }
})

test("overlapping bridge warnings reuse their layers and release them on disposal", () => {
  const { run, camera, horde, scene, spawn } = fixture()
  const source = spawn("brute")
  run.enemies.length = 0
  for (const z of [-79, -84]) {
    run.effects.push({
      kind: "quake",
      source,
      origin: source,
      x: 0,
      z,
      radius: 12,
      start: 0,
      active: 1,
      next: 1,
      end: 1.35,
    })
  }
  horde.update(run, camera, false)
  const layers = bridgeLayers(scene)
  expect(layers).toHaveLength(6)
  run.effects.shift()
  run.time = 1.1
  horde.update(run, camera, true)
  const remaining = bridgeLayers(scene)
  expect(remaining).toHaveLength(3)
  for (const layer of remaining) {
    expect(layers).toContain(layer)
    expect(layer.position.z).toBe(-84)
  }
  run.effects.length = 0
  horde.update(run, camera, false)
  expect(bridgeLayers(scene)).toHaveLength(0)
  let disposed = 0
  for (const layer of layers) {
    layer.geometry.addEventListener("dispose", () => disposed++)
    layer.material.addEventListener("dispose", () => disposed++)
  }
  horde.dispose()
  expect(disposed).toBe(12)
})

test("the two label preferences are independent and distinguish ordinary enemies from both boss sizes", () => {
  const { run, camera, horde, mesh, spawn } = fixture()
  const normal = spawn("walker")
  normal.x = -2
  normal.hp /= 2
  const boss = spawn("walker", "king")
  boss.x = 2
  camera.position.z = 24
  for (const enemy of run.enemies) run.hits.push({ ...enemy, enemy, amount: 100, time: 0 })
  function count() {
    horde.update(run, camera, false)
    return mesh("Health & damage").count
  }
  preferences.overhead.bars = true
  preferences.overhead.numbers = "all"
  expect(count()).toBe(0)
  preferences.survival.bars = true
  expect(count()).toBe(2)
  const backing = new T.Matrix4()
  const fill = new T.Matrix4()
  mesh("Health & damage").getMatrixAt(0, backing)
  mesh("Health & damage").getMatrixAt(1, fill)
  expect(fill.elements[0] / backing.elements[0]).toBeCloseTo(0.47)
  preferences.survival.bars = false
  preferences.survival.numbers = "boss"
  const one = count()
  expect(one).toBeGreaterThan(0)
  boss.major = true
  expect(count()).toBe(one)
  preferences.survival.numbers = "all"
  expect(count()).toBe(2 * one)
  run.enemies.length = 0
  expect(count()).toBe(2 * one)
  run.hits.length = 0
  expect(count()).toBe(0)
})

test.each([60, 90, 45] as const)(
  "overhead %i° keeps health bars above the model at every zoom",
  (angle) => {
    const { run, horde, mesh, spawn } = fixture("overhead")
    const car = new Simulation()
    const view = createOverheadView(angle)
    view.resize(16 / 9)
    const walker = spawn("walker")
    walker.z = car.z
    preferences.overhead.bars = true
    const backing = new T.Matrix4()
    for (const zoom of [0.74, 1, 1.6]) {
      view.follow(car, zoom)
      horde.update(run, view.camera, false)
      const labels = mesh("Health & damage")
      expect(labels.count).toBe(2)
      labels.getMatrixAt(0, backing)
      const center = new T.Vector3().setFromMatrixPosition(backing).project(view.camera)
      const head = new T.Vector3(walker.x, 2.5, walker.z).project(view.camera)
      expect((center.y - head.y) * 360).toBeGreaterThan(12)
    }
  },
)

test("animation follows game time, respects reduced motion and releases its scene resources", () => {
  const { run, camera, scene, horde, mesh, spawn } = fixture()
  spawn("walker")
  function pose(reduced: boolean) {
    horde.update(run, camera, reduced)
    return mesh("Figures").instanceMatrix.array.slice(0, 16)
  }
  const start = pose(false)
  expect(pose(false)).toEqual(start)
  run.time = 0.2
  expect(pose(false)).not.toEqual(start)
  const still = pose(true)
  run.time = 1.5
  expect(pose(true)).toEqual(still)
  let disposed = 0
  const countDisposal = () => disposed++
  for (const name of ["Figures", "Decoys", "Red sky", "Attack paths"]) {
    const item = scene.getObjectByName(name) as T.Mesh<T.BufferGeometry, T.Material>
    if (item instanceof T.InstancedMesh) item.addEventListener("dispose", countDisposal)
    item.geometry.addEventListener("dispose", countDisposal)
    item.material.addEventListener("dispose", countDisposal)
  }
  horde.dispose()
  expect(scene.children).toHaveLength(0)
  expect(disposed).toBe(10)
})

function attackScene(kind: Kind, distance = 3) {
  const game = fixture()
  const { run, spawn, camera, horde, mesh } = game
  const car = new Simulation()
  car.z = distance
  run.step(0, car, () => false)
  run.enemies.length = 0
  const enemy = spawn(kind)
  function step(dt: number, reduced = false) {
    run.step(dt, car, () => false)
    horde.update(run, camera, reduced)
  }
  function parts(name = "Figures") {
    const batch = mesh(name)
    const matrix = new T.Matrix4()
    return Array.from({ length: batch.count }, (_, i) => {
      batch.getMatrixAt(i, matrix)
      return new T.Vector3().setFromMatrixPosition(matrix)
    })
  }
  function hands() {
    // Fists are the only solids with this aspect ratio.
    const figures = mesh("Figures")
    const matrix = new T.Matrix4()
    return parts().filter((_, i) => {
      figures.getMatrixAt(i, matrix)
      const scale = new T.Vector3().setFromMatrixScale(matrix)
      return Math.abs(scale.y / scale.x - 1.12) < 1e-5
    })
  }
  return { ...game, car, enemy, step, parts, hands }
}

test.each(["walker", "runner", "brute"] as const)(
  "%s plants both feet on the first hit, recovers and pursues again",
  (kind) => {
    const { car, run, enemy, step, hands, parts } = attackScene(kind)
    step(0)
    const contact = hands()
    const feet = () => parts().filter((point) => point.y < 0.2)
    const planted = feet()
    expect(planted).toHaveLength(2)
    expect(run.progress.armor).toBe(100 - enemy.damage)
    expect(contact).toHaveLength(2)
    const striking = contact.filter((point) => point.z > 1.25)
    expect(striking).toHaveLength(kind === "walker" ? 1 : 2)
    step(0.4)
    expect(feet()).toEqual(planted)
    if (kind === "runner") expect(hands().every((point) => point.z < 0.8)).toBe(true)
    if (kind === "brute") expect(hands()[0].z).toBeGreaterThan(1.1)
    step(enemy.interval - 0.6)
    const ready = hands()
    expect(feet()).toEqual(planted)
    expect(ready.every((point) => point.z < 1.2)).toBe(true)
    if (kind === "brute") {
      expect(ready[0].y).toBeGreaterThan(contact[0].y + 1)
      expect(Math.abs(ready[0].x)).toBeGreaterThan(Math.abs(contact[0].x) + 0.5)
    }
    step(0.2)
    expect(run.progress.armor).toBeCloseTo(100 + enemy.interval - 2 * enemy.damage)
    expect(enemy.z).toBe(0)
    if (kind === "walker") {
      const [next] = hands().filter((point) => point.z > 1.25)
      expect(next.x * striking[0].x).toBeLessThan(0)
    } else expect(hands()).toEqual(contact)
    car.z = 9
    step(0.3)
    expect(enemy.z).toBeCloseTo(0.3 * enemy.speed)
    expect(feet()).not.toEqual(planted)
    expect(hands().every((point) => point.z - enemy.z < 1.25)).toBe(true)
  },
)

test("a fractional contact tick still shows the full grab when deadline arithmetic rounds up", () => {
  const { run, step, hands } = attackScene("walker")
  run.time = 1.1
  step(0)
  expect(run.progress.armor).toBe(92)
  expect(hands().some((point) => point.z > 1.25)).toBe(true)
})

test("staggered Walkers freeze during upgrades and only the due attacker reaches the reticle", () => {
  const { run, camera, horde, spawn, step, hands, parts } = attackScene("walker")
  const second = spawn("walker")
  second.attackAt = 0.6
  step(0)
  const extended = hands().filter((point) => point.z > 1.25)
  expect(extended).toHaveLength(1)
  camera.position.set(extended[0].x, extended[0].y, 10)
  expect(horde.pick(run, camera)?.point.z).toBeGreaterThan(1.25)
  run.progress.earn(80)
  const frozen = parts()
  step(10)
  expect(parts()).toEqual(frozen)
  expect(run.time).toBe(0)
  run.progress.choose(null)
  step(0.6)
  const [left, right, otherLeft, otherRight] = hands()
  expect(Math.max(otherLeft.z, otherRight.z)).toBeGreaterThan(Math.max(left.z, right.z))
  expect(run.progress.armor).toBeCloseTo(84.6)
})

test.each([45, 60, 90] as const)(
  "an extended fist is pickable at %i degrees only during the attack",
  (angle) => {
    const { car, horde, run, enemy, hands, step } = attackScene("runner")
    const view = createOverheadView(angle)
    view.resize(16 / 9)
    view.follow(car, 1)
    step(0)
    view.camera.updateMatrixWorld()
    const hand = hands()[0].project(view.camera)
    const aim = new T.Vector2(hand.x, hand.y)
    const pick = () => horde.pick(run, view.camera, undefined, aim)
    expect(pick()?.point).toMatchObject({ x: enemy.x, z: enemy.z })
    step(0.5)
    expect(pick()).toBeUndefined()
    horde.dispose()
  },
)

test("reduced motion keeps a compact hit cue, not a lunge or a frozen attack", () => {
  const { step, hands, parts } = attackScene("runner")
  step(0, true)
  const hit = hands()
  const pose = parts()
  step(0.1, true)
  expect(parts()).toEqual(pose)
  step(0.5, true)
  expect(hands()[0].z).toBeLessThan(hit[0].z)
  expect(hit[0].z).toBeLessThan(1.25)
})

test("an Exploder swells before contact and its burst cannot hide a live target from picking", () => {
  const { car, run, camera, horde, spawn, step, parts } = attackScene("exploder", 8)
  function width() {
    const xs = parts("Eyes & markings").map((p) => p.x)
    return Math.max(...xs) - Math.min(...xs)
  }
  step(0)
  const before = width()
  car.z = 4.6
  step(0)
  expect(width()).toBeGreaterThan(before + 0.2)
  spawn("walker").z = -4
  car.z = 4.5
  step(0)
  expect(parts("Spores").length).toBeGreaterThan(0)
  expect(horde.pick(run, camera)?.point.z).toBeLessThan(-2)
  step(0, true)
  const still = parts("Spores")
  step(0.2, true)
  expect(parts("Spores")).toEqual(still)
  step(0.3)
  expect(parts("Spores")).toHaveLength(0)
})

test("spit leaves the open mouth at release, then follows its locked arc even after a kill", () => {
  const { car, run, enemy, step, parts } = attackScene("spitter", 8)
  step(0)
  const mouth = parts("Eyes & markings")[2]
  const release = parts("Spores")[0]
  expect(release.distanceTo(mouth)).toBeLessThan(0.1)
  expect(release.z).toBeGreaterThan(1)
  car.x = 10
  step(0.375)
  expect(parts("Spores")[0].z).toBeCloseTo(4)
  expect(parts("Spores")[0].x).toBeCloseTo(0)
  run.step(0, car, () => false, enemy)
  step(0.375)
  expect(run.enemies).toHaveLength(0)
  expect(run.progress.armor).toBe(100)
  expect(run.effects).toHaveLength(1)
})

test("a Spitter raises its head before the next launch, not when the first shot lands", () => {
  const { run, enemy, step, parts } = attackScene("spitter", 8)
  const mouth = () => parts("Eyes & markings")[2]
  step(0)
  const open = mouth()
  step(0.75)
  const rest = mouth()
  expect(rest.z).toBeLessThan(open.z - 0.4)
  // The impact tick also applies its last 50 ms of armor regeneration.
  expect(run.progress.armor).toBeCloseTo(100 - enemy.damage + 0.05)
  step(enemy.interval - 1)
  expect(mouth().y).toBeGreaterThan(rest.y)
  expect(mouth().z).toBeLessThan(rest.z)
  expect(run.effects).toHaveLength(0)
  step(0.25)
  expect(mouth()).toEqual(open)
  expect(run.effects).toHaveLength(1)
})

test("custom crowds and supplies fit even when both exceed the normal limits", () => {
  const tuning = { ...rules, maxEnemies: 100, maxSupplies: 12 }
  const { run, camera, horde, spawn, scene, mesh } = fixture(tuning)
  camera.position.z = 35
  for (let i = 0; i < tuning.maxEnemies; i++) spawn("walker")
  spawn("walker", "king")
  for (let i = 0; i < tuning.maxSupplies; i++)
    run.progress.supplies.push({ x: i, z: 0, kind: "ammo" })
  horde.update(run, camera, false)
  expect(mesh("Contact shadows").count).toBe(113)
  const last = new T.Matrix4()
  const boxes = mesh("Supplies")
  expect(boxes.count).toBe(12 * tuning.maxSupplies)
  boxes.getMatrixAt(boxes.count - 12, last)
  expect(last.elements[12]).toBeCloseTo(11)
  horde.dispose()
  expect(scene.children).toHaveLength(0)
  const normal = createHorde(scene)
  expect(mesh("Contact shadows").instanceMatrix.count).toBe(65)
  normal.dispose()
})

test("a burst of falls is bounded and leaves the full live crowd pickable", () => {
  const { run, camera, horde, spawn, mesh } = fixture({ ...rules, maxEnemies: 1 })
  const dead = spawn("spitter", "plague", 5)
  run.enemies.pop()
  dead.hp = 0
  spawn("runner").z = -5
  spawn("brute", "titan").x = 4
  const live = horde.pick(run, camera)
  expect(live?.point.z).toBeLessThan(-3)
  const figures = mesh("Figures")
  const living = figures.count
  const hit = { enemy: dead, x: 0, z: 0, amount: 80, time: 0, crushHeading: 0 }
  run.hits.push(hit)
  run.time = 0.2
  horde.update(run, camera, false)
  const extra = figures.count - living
  expect(extra).toBeGreaterThan(0)
  for (let i = 0; i < 50; i++) run.hits.push({ ...hit, enemy: { ...dead } })
  horde.update(run, camera, false)
  expect(figures.count).toBe(living + 12 * extra)
  expect(horde.pick(run, camera)).toEqual(live)
  run.restore(run.checkpoint())
  horde.update(run, camera, false)
  expect(figures.count).toBe(living)
  horde.dispose()
})

test("a small enemy cap does not clip the last supply marker", () => {
  const tuning = { ...rules, maxEnemies: 1, maxSupplies: 12 }
  const { run, camera, horde, spawn, mesh } = fixture(tuning)
  spawn("walker", "king")
  for (let i = 0; i < tuning.maxSupplies; i++)
    run.progress.supplies.push({ x: i, z: 0, kind: "repair" })
  horde.update(run, camera, false)
  expect(mesh("Boundaries").count).toBe(13)
  horde.dispose()
})

const bosses: [Kind, Boss, Boss][] = [
  ["walker", "king", "mother"],
  ["runner", "alpha", "mutant"],
  ["brute", "titan", "behemoth"],
  ["exploder", "mega", "abomination"],
  ["spitter", "toxic", "plague"],
]

test("a warm crowd reuses its palette but refreshes colors when the order changes", () => {
  const { run, camera, horde, spawn, mesh } = fixture()
  for (const [kind] of bosses) spawn(kind)
  const figures = mesh("Figures")
  const colors = () => figures.instanceColor?.array.slice(0, figures.count * 3)
  horde.update(run, camera, false)
  const original = colors()
  const convert = vi.spyOn(T.Color.prototype, "setHex")
  try {
    run.enemies.reverse()
    run.time += 0.1
    horde.update(run, camera, false)
    expect(colors()).not.toEqual(original)
    run.enemies.reverse()
    horde.update(run, camera, false)
    expect(colors()).toEqual(original)
    expect(convert).not.toHaveBeenCalled()
  } finally {
    convert.mockRestore()
    horde.dispose()
  }
})

test.each(bosses)("a full wave of %s and a boss fit the shared batches", (kind, minor, major) => {
  const { run, camera, horde, spawn, scene } = fixture()
  camera.position.z = 35
  preferences.survival.bars = true
  preferences.survival.numbers = "all"
  for (let i = 0; i < rules.maxEnemies; i++) spawn(kind)
  for (const enemy of run.enemies) {
    for (const amount of [180, 120, 120, 120, 180])
      run.hits.push({ ...enemy, enemy, amount, time: 0 })
  }
  for (const boss of [minor, major]) {
    spawn(boss === "abomination" ? "brute" : kind, boss, boss === minor ? 1 : 5)
    horde.update(run, camera, false)
    let calls = 0
    scene.traverseVisible((mesh) => {
      if (mesh instanceof T.BatchedMesh) {
        calls++
        expect(mesh.instanceCount).toBeLessThan(mesh.maxInstanceCount)
        const matrix = new T.Matrix4()
        for (let i = 0; i < mesh.instanceCount; i++) {
          mesh.getMatrixAt(i, matrix)
          expect(matrix.elements.every(Number.isFinite)).toBe(true)
        }
      }
      if (!(mesh instanceof T.InstancedMesh)) return
      calls++
      expect(mesh.count, mesh.name).toBeLessThan(mesh.instanceMatrix.count)
      expect(mesh.instanceMatrix.array.every(Number.isFinite), mesh.name).toBe(true)
    })
    expect(calls).toBeLessThanOrEqual(8)
    run.enemies.pop()
  }
})
