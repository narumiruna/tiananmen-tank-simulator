import { expect, test } from "vitest"
import { clear, type Position, Simulation } from "../src/game"
import { enemyAt } from "../src/survival/enemies"
import { type Enemy, type Kind, Run } from "../src/survival/run"

const fixed = () => 0.999
const outside = () => false

function game(wave = 1, random = fixed) {
  const car = new Simulation()
  const run = new Run(random, true)
  run.wave = wave
  run.cleared = wave - 1
  const step = (dt: number, impact?: Position) => run.step(dt, car, outside, impact)
  return { car, run, step }
}

// Remove each batch without awarding XP to isolate the actual wave clock.
function encounter(wave: number, random = fixed) {
  const state = game(wave, random)
  const { run, step } = state
  step(0)
  for (let i = 0; i < 10 + 3 * (wave - 1); i++) {
    expect(run.enemies).toHaveLength(i ? 3 : 9)
    run.enemies = []
    step(Math.max(1.2, 3 * (1 - 0.03 * (wave - 1))))
  }
  const boss = run.boss
  if (!boss) throw new Error(`Missing wave ${wave} boss`)
  run.enemies = [boss]
  return { ...state, boss }
}

function reserves(car: Simulation, count: number) {
  return Array.from({ length: count }, () => ({
    ...enemyAt({ x: 25, z: car.z }, car, 1, 0, fixed, "walker"),
    speed: 0,
  }))
}

test.each([10, 15, 30, 60, 144])("a grazing drive collects one repair at %i FPS", (fps) => {
  const { car, run, step } = game()
  Object.assign(car, { x: -2.98, z: 21.8, heading: 0, speed: 12 })
  run.progress.armor = 50
  run.progress.supplies.push({ x: 0, z: 20, kind: "repair" })
  step(0)
  for (let i = 0; i < fps; i++) {
    car.step({ forward: 1, turn: 0, brake: false }, 1 / fps, () => {})
    step(1 / fps)
  }
  expect(car.z).toBeCloseTo(9.8)
  expect(run.progress.supplies).toHaveLength(0)
  expect(run.progress.armor).toBeCloseTo(76)
})

test("wave 1 opens immediately outside the view; blocked slots stay pending", () => {
  const { run, car } = game()
  run.step(0, car, () => true)
  expect(run.enemies).toHaveLength(0)
  const visible = (p: Position) => p.x > -52
  run.step(0, car, visible)
  expect(run.enemies).toHaveLength(9)
  for (const enemy of run.enemies) {
    expect(visible(enemy)).toBe(false)
    expect(clear(enemy.x, enemy.z, 0)).toBe(true)
    const radius = Math.hypot(enemy.x - car.x, enemy.z - car.z)
    expect(radius).toBeGreaterThanOrEqual(52)
    expect(radius).toBeLessThanOrEqual(85)
    expect(enemy).toMatchObject({ kind: "walker", hp: 80, maxHp: 80, damage: 8, xp: 10 })
  }
  expect(new Set(run.enemies.map((e) => `${e.x},${e.z}`)).size).toBe(9)
  run.step(2.999, car, visible)
  expect(run.enemies).toHaveLength(9)
  run.step(0.001, car, visible)
  expect(run.enemies).toHaveLength(12)
})

test("a single unseen spot at the western corner fills only one slot, even with a fixed RNG", () => {
  const { run, car, step } = game()
  Object.assign(car, { x: -2012, z: 758 })
  run.step(0, car, (point) => point.x !== -1952 || point.z !== 758)
  expect(run.enemies).toMatchObject([{ x: -1952, z: 758 }])
  expect(run.checkpoint()).toMatchObject({ spawned: 1, due: 0 })
  step(0)
  expect(run.checkpoint()).toMatchObject({ spawned: 9, due: 3 })
  run.enemies = []
  run.step(15, car, () => true)
  expect(run.progress.supplies).toHaveLength(1)
  const [box] = run.progress.supplies
  const radius = Math.hypot(box.x - car.x, box.z - car.z)
  expect(radius).toBeGreaterThanOrEqual(18)
  expect(radius).toBeLessThanOrEqual(48)
  expect(clear(box.x, box.z, 0)).toBe(true)
})

test.each([0, 39])("overhead spawns on a narrow street with a %i m visible radius", (edge) => {
  const car = Object.assign(new Simulation(), { x: 1400, z: 215 })
  const run = new Run(fixed, false, "overhead")
  const radius = (p: Position) => Math.hypot(p.x - car.x, p.z - car.z)
  run.step(0, car, (p) => radius(p) <= edge)
  expect(run.enemies).toHaveLength(12)
  for (const enemy of run.enemies) {
    expect(clear(enemy.x, enemy.z, 0)).toBe(true)
    expect(radius(enemy)).toBeGreaterThan(edge)
    expect(radius(enemy)).toBeGreaterThanOrEqual(18)
    expect(radius(enemy)).toBeLessThanOrEqual(edge ? 85 : 30)
  }
})

test("fixed waves 1–6 unlock each species and boss; earned points, survivors and supplies carry over", () => {
  const { run, car, step } = game()
  const { progress } = run
  const kinds = ["walker", "runner", "brute", "exploder", "spitter"]
  const bosses = ["king", "alpha", "titan", "mega", "exemplar", "toxic"]
  let survivor: Enemy | undefined
  step(0)
  for (const [n, name] of bosses.entries()) {
    expect(run.wave).toBe(n + 1)
    expect(run.cleared).toBe(n)
    const regular: Enemy[] = []
    for (let i = 0; i < 11 + 3 * n; i++) {
      if (i) {
        run.enemies = []
        step(3 * (1 - 0.03 * n))
      }
      const arrivals = run.enemies.filter((e) => !e.boss && e !== survivor)
      expect(arrivals).toHaveLength(i ? 3 : 9)
      regular.push(...arrivals)
      if (i < 10 + 3 * n) expect(run.boss).toBeUndefined()
    }
    expect(regular).toHaveLength(39 + 9 * n)
    expect(new Set(regular.map((e) => e.kind))).toEqual(
      new Set(kinds.slice(0, n === 5 ? 5 : Math.min(4, n + 1))),
    )
    expect(run.enemies.filter((e) => e.boss)).toHaveLength(1)
    expect(run.warning).toBe("arrival")
    const boss = run.boss
    if (!boss) throw new Error("Missing boss")
    expect(boss).toMatchObject({ boss: name, major: n === 4 })
    run.enemies = [boss]
    if (n === 3) {
      survivor = regular.find((e) => e.kind === "walker")
      if (!survivor) throw new Error("Missing survivor")
      Object.assign(survivor, { hp: 17, x: car.x + 6, z: car.z })
      run.enemies.push(survivor)
    }
    const box = progress.supplies[0]
    boss.hp = 100
    step(0, boss)
    expect(run.cleared).toBe(n + 1)
    expect(run.boss).toBeUndefined()
    expect(run.kills).toBe(n + 1)
    expect(run.intermission).toBe(3)
    expect(progress.points).toBe([1, 2, 2, 3, 5, 5][n])
    expect(progress.choices).toHaveLength(n === 2 || n === 5 ? 0 : 9)
    progress.choose(null)
    step(2.999)
    expect(run.wave).toBe(n + 1)
    expect(run.enemies).toHaveLength(n === 3 ? 1 : 0)
    step(0.001)
    expect(run.wave).toBe(n + 2)
    expect(run.intermission).toBe(0)
    expect(progress.supplies[0]).toBe(box)
    if (n === 3) {
      expect(run.enemies).toContain(survivor)
      expect(survivor).toMatchObject({ hp: 17, maxHp: 109, damage: 9, xp: 12 })
      expect(progress.armor).toBeLessThan(100)
    }
  }
})

test.each([
  [47, 2.46],
  [48, 3.69],
])("wave 7 schedules the full interval at a population of %i", (count, delay) => {
  const { run, car, step } = game(7)
  run.enemies = reserves(car, count - 9)
  step(0)
  expect(run.enemies).toHaveLength(count)
  run.enemies = []
  step(delay - 0.001)
  expect(run.enemies).toHaveLength(0)
  step(0.001)
  expect(run.enemies).toHaveLength(3)
})

test("an overhead batch waits at 60 and schedules the longer delay only once full", () => {
  const car = new Simulation()
  const run = new Run(fixed, false, "overhead")
  run.enemies = reserves(car, 59)
  run.step(0, car, outside)
  expect(run.checkpoint()).toMatchObject({ spawned: 1, living: 60, due: 0 })
  run.enemies.splice(0, 11)
  run.step(0, car, outside)
  expect(run.checkpoint()).toMatchObject({ spawned: 12, living: 60, due: 4.5 })
})

test("partial final batch waits for two slots, then the boss uses its independent slot", () => {
  const { run, car, step } = game(4)
  run.restore({ ...run.checkpoint(), time: 30, due: 30, spawned: 63 })
  run.enemies = reserves(car, 59)
  step(0)
  expect(run.enemies).toHaveLength(60)
  for (const enemy of run.enemies) enemy.speed = 0
  step(10)
  expect(run.boss).toBeUndefined()
  run.enemies.shift()
  step(0)
  expect(run.enemies).toHaveLength(60)
  expect(run.boss).toBeUndefined()
  run.enemies.shift()
  step(0)
  expect(run.enemies).toHaveLength(61)
  expect(run.boss?.boss).toBe("mega")
  const boss = run.boss
  if (!boss) throw new Error("Missing boss")
  boss.hp = 0
  step(0)
  run.progress.choose(null)
  step(3)
  expect(run.wave).toBe(5)
  expect(run.enemies).toHaveLength(60)
  run.enemies.splice(0, 2)
  step(0)
  expect(run.enemies).toHaveLength(60)
  run.enemies.splice(0, 10)
  step(0)
  expect(run.enemies).toHaveLength(57)
  for (const enemy of run.enemies) enemy.speed = 0
  step(3.959)
  expect(run.enemies).toHaveLength(57)
  step(0.001)
  expect(run.enemies).toHaveLength(60)
})

test("simultaneous wave 5 deaths award only 330 XP and show level 6 → 7, without healing or drawing", () => {
  const { run, boss, car, step } = encounter(5)
  expect(boss).toMatchObject({ hp: 2368, damage: 45, xp: 330, abilities: ["heal", "sacrifice"] })
  const { progress } = run
  progress.armor = boss.damage
  progress.level = 6
  progress.supplies.push({ kind: "repair", x: car.x, z: car.z })
  Object.assign(boss, { x: car.x, z: car.z, hp: 100 })
  step(0.01, boss)
  expect(run).toMatchObject({ over: true, wave: 5, cleared: 5, kills: 1, finalLevelFrom: 6 })
  expect(progress).toMatchObject({ level: 7, xp: 100, armor: 0, choices: [] })
  const time = run.time
  step(20, boss)
  expect(run.time).toBe(time)
  expect(progress.xp).toBe(100)
})

test("a quake landing on the same update as a lethal impact still resolves", () => {
  const { run, boss, car, step } = encounter(3)
  Object.assign(boss, { x: car.x + 10, z: car.z, hp: 100, abilityAt: run.time })
  step(0)
  expect(run.warning).toBe("quake")
  step(1.19)
  run.progress.armor = 1
  step(0.01, boss)
  expect(run).toMatchObject({ over: true, cleared: 3, kills: 1 })
  expect(run.progress).toMatchObject({ armor: 0, level: 2, xp: 36, choices: [] })
})

test("a surviving boss does not award the current wave on death", () => {
  const { run, boss, car, step } = encounter(5)
  Object.assign(boss, { x: car.x, z: car.z })
  run.progress.armor = 1
  step(0.05)
  expect(run).toMatchObject({ over: true, wave: 5, cleared: 4, kills: 0 })
  expect(run.progress.xp).toBe(0)
})

test("the fifth major has a fixed kit and an intermission death resets the run", () => {
  expect(encounter(10).boss.boss).toBe("driller")
  expect(encounter(15).boss.boss).toBe("conductor")
  expect(encounter(20).boss.abilities).toEqual(["illusion", "spotlight"])
  const { run, boss, car, step } = encounter(25)
  expect(boss.boss).toBe("warden")
  expect(boss.abilities).toEqual(["barricade", "lockdown"])
  expect(encounter(30).boss.boss).toBe("marshal")
  boss.hp = 0
  step(0)
  const { progress } = run
  const { xp, level } = progress
  progress.choose(progress.choices[0])
  progress.choose(null)
  progress.armor = 1
  run.enemies.push(enemyAt(car, car, 25, run.time, fixed, "walker"))
  step(0.1)
  expect(run).toMatchObject({ over: true, cleared: 25, wave: 25, kills: 1 })
  expect(progress).toMatchObject({ xp, level })
  const retry = new Run()
  expect(retry).toMatchObject({
    time: 0,
    wave: 1,
    cleared: 0,
    kills: 0,
    enemies: [],
    effects: [],
    hits: [],
  })
  expect(retry.progress).toMatchObject({
    level: 1,
    xp: 0,
    points: 0,
    armor: 100,
    ammo: 10,
    supplies: [],
  })
  expect(Object.values(retry.progress.ranks).every((rank) => !rank)).toBe(true)
})

test("a level pause freezes time, movement, resources, floating hits and Mega's delayed blast", () => {
  const { run, boss, car, step } = encounter(4)
  const { progress } = run
  progress.armor = 50
  progress.ammo = 0
  Object.assign(boss, { hp: 1, x: car.x + 9, z: car.z })
  const walker = enemyAt({ x: -30, z: car.z }, car, 4, run.time, fixed, "walker")
  run.enemies.push(walker)
  step(0, boss)
  const { time } = run
  expect(run.warning).toBe("blast")
  expect(progress.choices).toHaveLength(9)
  step(30, walker)
  expect(walker.x).toBe(-30)
  expect(run).toMatchObject({ time, intermission: 3, warning: "blast" })
  expect(run.hits).toHaveLength(1)
  expect(progress).toMatchObject({ ammo: 0, armor: 50 })
  progress.choose(null)
  step(1.59)
  expect(run.hits).toHaveLength(0)
  expect(progress.armor).toBeCloseTo(51.59)
  step(0.01)
  expect(progress.armor).toBeCloseTo(51.6 - boss.damage)
  step(1)
  expect(progress.armor).toBeCloseTo(52.6 - boss.damage)
  expect(run.effects).toHaveLength(0)
  expect(walker.x).toBeGreaterThan(-30)
})

test("area damage and ramming honor rank, radius, contact and per-enemy cooldowns even out of ammo", () => {
  const { run, car, step } = game()
  const { progress } = run
  progress.ranks.damage = 1
  progress.ranks.radius = 1
  progress.ammo = 0
  step(0)
  run.enemies.length = 3
  const [a, b, c] = run.enemies
  for (const [enemy, x] of [
    [a, 10],
    [b, 15.5],
    [c, 15.6],
  ] as const) {
    Object.assign(enemy, { hp: 120, x, z: car.z })
  }
  step(0, a)
  expect(run.hits.map((hit) => hit.amount)).toEqual([120, 120])
  expect(run.enemies).toEqual([c])
  Object.assign(c, { x: 0, z: car.z })
  step(0.01)
  expect(c.hp).toBe(120)
  car.speed = -4
  step(0.01)
  expect(c.hp).toBe(40)
  step(0.349)
  expect(c.hp).toBe(40)
  step(0.001)
  expect(run.enemies).toHaveLength(0)
  expect(run.kills).toBe(3)
  expect(progress.xp).toBe(30)
  step(3.63)
  expect(progress.ammo).toBe(1)
  step(11)
  expect(progress.supplies).toHaveLength(1)
  const box = progress.supplies[0]
  expect(clear(box.x, box.z, 0)).toBe(true)
  car.x = box.x
  car.z = box.z
  step(0.01)
  expect(progress.supplies).toHaveLength(0)
  expect(progress.ammo).toBe(6)
})

test("only a lethal crush records motion when other hits and deaths share its tick", () => {
  const { run, car, step } = game()
  step(0)
  run.enemies.length = 3
  const [direct, crushed, survivor] = run.enemies
  const exploder = enemyAt(car, car, 1, 0, fixed, "exploder")
  run.enemies.push(exploder)
  for (const enemy of run.enemies) Object.assign(enemy, { x: car.x, z: car.z, hp: 200 })
  direct.hp = 80
  crushed.hp = 120
  car.heading = Math.PI / 2
  car.speed = -4
  step(0, car)
  // The exploder self-destructs after surviving both hits.
  expect(run.enemies).toEqual([survivor])
  expect(survivor.hp).toBe(20)
  expect(run.kills).toBe(2)
  expect(run.progress.xp).toBe(20)
  expect(run.hits.map((hit) => hit.amount)).toEqual([100, 100, 80, 100, 80, 100, 80])
  const falls = run.hits.filter((hit) => hit.crushHeading !== undefined)
  expect(falls).toHaveLength(1)
  expect(run.hits.filter((hit) => hit.blastHeading !== undefined).map((hit) => hit.enemy)).toEqual([
    direct,
  ])
  expect(run.hits.filter((hit) => hit.crushed)).toHaveLength(3)
  expect(falls[0].enemy).toBe(crushed)
  expect(falls[0].crushHeading).toBeCloseTo(-Math.PI / 2)
  const saved = run.checkpoint()
  expect(saved).not.toHaveProperty("hits")
  run.restore(saved)
  expect(run.hits).toHaveLength(0)
  expect(run.checkpoint()).toEqual(saved)
})

test.each(["walker", "runner", "brute"] as Kind[])("%s attacks at its own interval", (kind) => {
  const { run, car, step } = game()
  step(0)
  const enemy = enemyAt(car, car, 1, 0, fixed, kind)
  run.enemies = [enemy]
  step(0.01)
  step(enemy.interval - 0.001)
  expect(run.progress.armor).toBeCloseTo(100 + run.time - enemy.damage)
  step(0.001)
  expect(run.progress.armor).toBeCloseTo(100 + run.time - 2 * enemy.damage)
})

test("Exploder self-destructs once; a ranged Spitter locks its target and can miss", () => {
  const { run, car, step } = game()
  step(0)
  const spitter = enemyAt({ x: 18, z: car.z }, car, 1, 0, fixed, "spitter")
  run.enemies = [enemyAt(car, car, 1, 0, fixed, "exploder"), spitter]
  step(0.01)
  expect(run.enemies).toEqual([spitter])
  expect(run.effects[0]).toMatchObject({ kind: "spit", x: 0, origin: { x: 18 } })
  car.x = 6
  step(1.2)
  expect(run.progress.armor).toBeCloseTo(78 + run.time)
  expect(run.effects).toHaveLength(0)
  step(3.2)
  expect(run.progress.armor).toBeCloseTo(69 + run.time)
  expect(run.kills).toBe(0)
})

test("only self-destruction leaves a temporary burst, not a player kill on the same tick", () => {
  const { car, run, step } = game()
  step(0)
  const first = enemyAt({ x: 4, z: car.z }, car, 1, 0, fixed, "exploder")
  const second = enemyAt({ x: -4, z: car.z }, car, 1, 0, fixed, "exploder")
  run.enemies = [first, second]
  step(0, second)
  expect(run.bursts).toEqual([{ x: first.x, z: first.z, time: 0 }])
  // Both contacts still resolve before the shell, but only the shell earns XP.
  expect(run.progress.armor).toBe(100 - 2 * first.damage)
  expect(run.kills).toBe(1)
  expect(run.progress.xp).toBe(second.xp)
  expect(run.enemies).toHaveLength(0)
  expect(run.effects).toHaveLength(0)
  const saved = run.checkpoint()
  expect(saved).not.toHaveProperty("bursts")
  run.restore(saved)
  expect(run.bursts).toHaveLength(0)
  step(0.5)
  expect(run.progress.armor).toBeCloseTo(56.5)
})

test.each([1, 30])("wave %i summons respect the normal cap and stop at boss death", (wave) => {
  const { run, boss, car, step } = encounter(wave)
  run.enemies.push(...reserves(car, 59))
  step(wave === 30 ? 1 : 3)
  expect(run.warning).toBe("summon")
  expect(run.enemies).toHaveLength(60)
  const visible = (p: Position) => p.x > -35
  run.step(1.2, car, visible)
  expect(run.enemies).toHaveLength(61)
  const summon = run.enemies[60]
  expect(visible(summon)).toBe(false)
  expect(summon.boss).toBeNull()
  expect(summon.maxHp).toBe(wave === 1 ? 80 : 230)
  run.enemies = [boss]
  if (wave === 30) boss.abilityIndex = 0
  step(wave === 30 ? 3.8 : 4.8)
  expect(run.warning).toBe("summon")
  boss.hp = 0
  step(0)
  run.progress.choose(null)
  step(2)
  expect(run.enemies).toHaveLength(0)
})

test("Alpha's telegraphed dash moves to its locked target and hits only once", () => {
  const { run, boss, car, step } = encounter(2)
  Object.assign(boss, { x: 20, z: car.z, abilityAt: run.time })
  step(0)
  expect(run.warning).toBe("dash")
  step(1)
  expect(boss.x).toBeCloseTo(20)
  step(0.45)
  expect(boss.x).toBeCloseTo(10)
  step(0.45)
  expect(boss.x).toBeCloseTo(0)
  expect(run.progress.armor).toBeCloseTo(100 - boss.damage, 0)
})

test.each([3, 6, 15])("wave %i area attacks warn before damage; acid persists", (wave) => {
  const { run, boss, car, step } = encounter(wave)
  // A checkpoint saved with the old wave-15 boss still finishes its acid attack.
  if (wave === 15)
    Object.assign(boss, enemyAt(boss, car, wave, run.time, fixed, "spitter", "plague"))
  Object.assign(boss, { x: 10, z: car.z, abilityAt: run.time, attackAt: Infinity })
  step(0)
  expect(run.warning).toBe(wave === 3 ? "quake" : "acid")
  const area = run.effects[0]
  if (wave === 15) expect(area.radius).toBeGreaterThan(6)
  step(area.active - run.time - 0.01)
  expect(run.progress.armor).toBe(100)
  step(0.01)
  const after = run.progress.armor
  expect(after).toBeLessThan(100)
  step(1)
  if (wave === 3) expect(run.progress.armor).toBeCloseTo(after + 1)
  else expect(run.progress.armor).toBeLessThan(after)
})
