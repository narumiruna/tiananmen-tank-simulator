import * as T from "three"
import { afterEach, expect, test } from "vitest"
import { pickSurface } from "../src/surfaces"
import { enemyAt } from "../src/survival/enemies"
import { preferences } from "../src/survival/options"
import { rules } from "../src/survival/rules"
import { type Boss, type Kind, Run } from "../src/survival/run"
import { createHorde } from "../src/survival/scene"

const defaults = { ...preferences }
afterEach(() => {
  Object.assign(preferences, defaults)
})

function fixture() {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(47, 16 / 9, 0.15, 470)
  camera.position.set(0, 1.1, 10)
  const horde = createHorde(scene)
  const run = new Run(() => 0)
  function spawn(kind: Kind, boss: Boss | null = null, wave = 1) {
    const enemy = enemyAt({ x: 0, z: 0 }, camera.position, wave, 0, () => 0, kind, boss)
    run.enemies.push(enemy)
    return enemy
  }
  function mesh(name: string) {
    return scene.getObjectByName(name) as T.InstancedMesh
  }
  return { scene, camera, horde, run, spawn, mesh }
}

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
  expect(hit).toMatchObject({ kind: "pavement", index: -1 })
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
  expect(count()).toBe(0)
  preferences.bars = true
  expect(count()).toBe(2)
  const backing = new T.Matrix4()
  const fill = new T.Matrix4()
  mesh("Health & damage").getMatrixAt(0, backing)
  mesh("Health & damage").getMatrixAt(1, fill)
  expect(fill.elements[0] / backing.elements[0]).toBeCloseTo(0.47)
  preferences.bars = false
  preferences.numbers = "boss"
  const one = count()
  expect(one).toBeGreaterThan(0)
  boss.major = true
  expect(count()).toBe(one)
  preferences.numbers = "all"
  expect(count()).toBe(2 * one)
  run.enemies.length = 0
  expect(count()).toBe(2 * one)
  run.hits.length = 0
  expect(count()).toBe(0)
})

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
  const actor = mesh("Figures")
  for (const resource of [actor, actor.geometry, actor.material])
    resource.addEventListener("dispose", () => disposed++)
  horde.dispose()
  expect(scene.children).toHaveLength(0)
  expect(disposed).toBe(3)
})

const bosses: [Kind, Boss, Boss][] = [
  ["walker", "king", "mother"],
  ["runner", "alpha", "mutant"],
  ["brute", "titan", "behemoth"],
  ["exploder", "mega", "abomination"],
  ["spitter", "toxic", "plague"],
]

test.each(bosses)("a full wave of %s and a boss fit the shared batches", (kind, minor, major) => {
  const { run, camera, horde, spawn, scene } = fixture()
  camera.position.z = 35
  preferences.bars = true
  preferences.numbers = "all"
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
      if (!(mesh instanceof T.InstancedMesh)) return
      calls++
      expect(mesh.count, mesh.name).toBeLessThan(mesh.instanceMatrix.count)
      expect(mesh.instanceMatrix.array.every(Number.isFinite), mesh.name).toBe(true)
    })
    expect(calls).toBeLessThanOrEqual(8)
    run.enemies.pop()
  }
})
