import { OrthographicCamera, Vector3 } from "three"
import { afterEach, expect, test, vi } from "vitest"
import { createOverheadView } from "../src/camera"
import { flagZ, monumentZ, Simulation } from "../src/game"
import { enemyAt } from "../src/survival/enemies"
import { Paths } from "../src/survival/paths"
import { batchInterval } from "../src/survival/rules"
import { Run } from "../src/survival/run"
import { advanceShots, maxShots, type Shot } from "../src/survival/shots"

afterEach(() => vi.unstubAllGlobals())

test.each([60, 90, 45] as const)(
  "%i° keeps north up and aims through the cursor after resizing",
  (angle) => {
    const car = new Simulation()
    const { camera, resize, follow } = createOverheadView(angle)
    expect(camera instanceof OrthographicCamera).toBe(angle === 45)
    expect(camera.rotation.x).toBeCloseTo((-angle * Math.PI) / 180)
    for (const [width, height, zoom] of [
      [1280, 720, 1],
      [414, 896, 0.74],
      [844, 390, 1.6],
    ]) {
      vi.stubGlobal("innerWidth", width)
      vi.stubGlobal("innerHeight", height)
      resize(width / height)
      car.heading += 1.2
      car.x -= 3
      car.z -= 7
      for (const [dx, dy] of [
        [0, -120],
        [-88, 73],
        [160, 0],
        [80, -44],
      ]) {
        follow(car, zoom, { x: width / 2 + dx, y: height / 2 + dy })
        camera.updateMatrixWorld()
        const center = new Vector3(car.x, 2.2, car.z)
        const ray = new Vector3(Math.sin(car.azimuth), 0, -Math.cos(car.azimuth))
        const point = center.clone().addScaledVector(ray, 8).project(camera)
        expect(center.project(camera).x).toBeCloseTo(0)
        expect(center.y).toBeCloseTo(0)
        const x = point.x * width
        const y = -point.y * height
        expect(x * dy - y * dx).toBeCloseTo(0, 6)
        expect(x * dx + y * dy).toBeGreaterThan(0)
        const aim = car.azimuth
        follow(car, zoom, { x: width / 2, y: height / 2 })
        expect(car.azimuth).toBe(aim)
      }
    }
  },
)

const hidden = () => false
const overhead = () => new Run(() => 0, true, "overhead")

test.each([10, 30, 144])(
  "automatic fire at %i FPS preserves cooldown, direction and unlimited ammo",
  (fps) => {
    const run = overhead()
    const car = new Simulation()
    run.progress.ammo = 0
    for (let i = 0; i < fps; i++) run.step(1 / fps, car, hidden)
    expect(run.lastShot).toBeCloseTo(0.875)
    expect(run.shots.filter((s) => s.age < 1 - 1e-9)).toHaveLength(7)
    car.azimuth = -Math.PI / 2
    run.step(0.05, car, hidden)
    expect(run.shots.at(-1)?.x).toBeCloseTo(-2.4)
    expect(run.shots[0].x).toBeGreaterThan(0)
    expect(run.progress.ammo).toBe(0)
    run.progress.ranks.rate = 15
    expect(run.progress.stat("rate")).toBe(23)
    for (let i = 0; i < 2 * fps; i++) run.step(1 / fps, car, hidden)
    expect(run.shots.length).toBeGreaterThanOrEqual(23)
    expect(run.shots.length).toBeLessThanOrEqual(maxShots)
    run.progress.earn(80)
    const frozen = run.checkpoint()
    run.step(1, car, hidden)
    expect(run.checkpoint()).toEqual(frozen)
    run.progress.choose(null)
    run.step(0.1, car, hidden)
    expect(run.time).toBeGreaterThan(frozen.time)
  },
)

test.each([10, 30, 144])("%i FPS: 23 shots/s all deal damage across a reload", (fps) => {
  const car = new Simulation()
  car.azimuth = 0
  const run = overhead()
  run.progress.ranks.rate = 15
  const target = enemyAt({ x: 0, z: car.z - 10 }, car, 1, 0, () => 0, "walker")
  Object.assign(target, { hp: 5000, maxHp: 5000, speed: 0 })
  run.enemies.push(target)
  const visible = () => true
  for (let i = 0; i < fps; i++) run.step(1 / fps, car, visible)
  const state = run.checkpoint()
  expect(run.shots.length).toBeGreaterThan(1)
  const resumed = overhead()
  resumed.restore(state)
  expect(resumed.shots).toEqual(run.shots)
  expect(resumed.hits).toEqual([])
  for (let i = 0; i < fps; i++) resumed.step(1 / fps, car, visible)
  expect(target.hp - resumed.enemies[0].hp).toBe(23 * run.progress.stat("damage"))
})

test("a shot can reach a nearby walker, pays XP only once and never pierces the monument", () => {
  const car = new Simulation()
  car.azimuth = 0
  const run = overhead()
  const walker = enemyAt({ x: 0, z: car.z - 3 }, car, 1, 0, Math.random, "walker")
  run.enemies.push(walker)
  run.step(0.1, car, hidden)
  expect(walker.hp).toBe(40)
  run.step(0.4, car, hidden)
  expect(run.kills).toBe(1)
  expect(run.progress.xp).toBe(10)
  const shots: Shot[] = [{ x: 0, z: monumentZ + 12, angle: 0, age: 0 }]
  expect(advanceShots(shots, [], 0.1, car)).toEqual([])
  expect(shots).toHaveLength(1) // The plaza steps are traversable.
  expect(advanceShots(shots, [], 0.1, car)).toEqual([])
  expect(shots).toEqual([])
})

test.each([10, 60, 144])("automatic shots hit the thin pole only once at %i FPS", (fps) => {
  // At 10 FPS the pole falls between two consecutive projectile samples.
  for (const x of [0.12, 0.15]) {
    const car = Object.assign(new Simulation(), { x, z: flagZ + 7.44, azimuth: 0 })
    const run = overhead()
    for (let i = 0; i < Math.ceil(fps * 0.2); i++) run.step(1 / fps, car, hidden)
    if (x === 0.15) {
      expect(car.flagFallAngle).toBeUndefined()
      expect(run.shots[0].z).toBeLessThan(flagZ)
    } else {
      expect(car.flagFallAngle).toBeCloseTo(Math.PI)
      expect(run.shots).toHaveLength(1)
      run.step(0.15, car, hidden)
      expect(run.shots[0].z).toBeLessThan(flagZ)
    }
  }
})

test("overhead waves prefer nearby offscreen positions but can expand beyond the view", () => {
  const car = new Simulation()
  const paths = new Paths()
  paths.follow(car)
  for (const edge of [20, 40]) {
    const run = overhead()
    run.step(0, car, () => true)
    expect(run.enemies).toHaveLength(0)
    run.step(0, car, (p) => Math.hypot(p.x - car.x, p.z - car.z) <= edge)
    expect(run.enemies).toHaveLength(12)
    for (const enemy of run.enemies) {
      const distance = Math.hypot(enemy.x - car.x, enemy.z - car.z)
      expect(distance).toBeGreaterThan(edge)
      expect(distance).toBeLessThanOrEqual(edge === 20 ? 30 : 85)
      paths.move(enemy, car, 200, false)
      expect(Math.hypot(enemy.x - car.x, enemy.z - car.z)).toBeLessThanOrEqual(enemy.range)
    }
  }
})

test.each([
  [1, 72],
  [2, 90],
  [5, 144],
])("overhead wave %i spawns %i regulars in a double opening batch then sixes", (wave, total) => {
  const car = new Simulation()
  const run = overhead()
  run.wave = wave
  run.cleared = wave - 1
  const delay = batchInterval(wave, 0)
  run.step(0, car, hidden)
  for (let spawned = 12; spawned < total; spawned += 6) {
    expect(run.enemies).toHaveLength(spawned === 12 ? 12 : 6)
    expect(run.boss).toBeUndefined()
    expect(run.checkpoint().due).toBeCloseTo(run.time + delay)
    run.enemies = []
    run.step(delay, car, hidden)
  }
  expect(run.checkpoint().spawned).toBe(total)
  expect(run.enemies).toHaveLength(7)
  expect(run.boss).toBeDefined()
})

test("clearing a boss with auto-fire awards one level before the next wave", () => {
  const car = new Simulation()
  car.azimuth = 0
  const run = overhead()
  const boss = enemyAt({ x: car.x, z: car.z - 10 }, car, 1, 0, Math.random, "walker", "king")
  boss.hp = 40
  run.enemies.push(boss)
  run.step(0.3, car, hidden)
  expect(run.cleared).toBe(1)
  expect(run.progress.level).toBe(2)
  expect(run.progress.choices).toEqual([
    "damage",
    "rate",
    "radius",
    "armor",
    "regen",
    "speed",
    "crush",
  ])
  run.progress.choose("damage")
  expect(run.progress.stat("damage")).toBe(48)
  expect(run.intermission).toBe(3)
  run.step(run.intermission, car, hidden)
  expect(run.wave).toBe(2)
  expect(run.progress.xp).toBe(20)
})

test("standard and limited runs never auto-fire", () => {
  for (const limited of [false, true]) {
    const run = new Run(() => 0, limited)
    run.step(3, new Simulation(), hidden)
    expect(run.shots).toEqual([])
    expect(run.progress.stat("rate")).toBe(1)
    expect(run.progress.stat("damage")).toBe(100)
  }
})
