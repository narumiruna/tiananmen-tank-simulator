import { expect, test, vi } from "vitest"
import { clear, Simulation } from "../src/game"
import { effectRadius, inEffect } from "../src/survival/encounters"
import { enemyAt, leader, type Major } from "../src/survival/enemies"
import { waveTotal } from "../src/survival/rules"
import { Run } from "../src/survival/run"

const roster: Major[] = [
  "exemplar",
  "driller",
  "conductor",
  "empress",
  "warden",
  "marshal",
  "phantom",
  "toad",
  "duality",
  "emperor",
  "redSun",
]
const outside = () => false
const low = () => 0

function fight(wave: number, overhead = false) {
  const car = new Simulation()
  const run = new Run(low, false, overhead ? "overhead" : undefined)
  const { kind, boss: id } = leader(wave, low)
  const boss = enemyAt({ x: 15, z: car.z }, car, wave, 1, low, kind, id)
  run.restore({ ...run.checkpoint(), wave, cleared: wave - 1, time: 1, due: null })
  run.enemies = [boss]
  boss.abilityAt = run.time
  boss.attackAt = 100
  const step = (dt = 0, hit = false) =>
    run.step(dt, car, outside, hit ? boss : undefined, hit ? boss : undefined)
  return { car, run, boss, step }
}

test("eleven ordered majors then one enhanced draw; developer cadence uses the same order", () => {
  const random = vi.fn(low)
  for (const interval of [1, 5, 10]) {
    for (const [index, id] of roster.entries()) {
      const wave = (index + 1) * interval
      const { kind, boss } = leader(wave, random, interval)
      expect(boss).toBe(id)
      const enemy = enemyAt(
        new Simulation(),
        new Simulation(),
        wave,
        0,
        random,
        kind,
        boss,
        interval,
      )
      expect(enemy.encounter?.enhanced).toBe(false)
      expect(new Set(enemy.abilities).size).toBeGreaterThanOrEqual(2)
    }
  }
  expect(random).not.toHaveBeenCalled()
  for (const [i, id] of roster.entries()) {
    const wave = 60 + 5 * i
    random.mockReturnValue((i + 0.5) / roster.length)
    const { kind, boss } = leader(wave, random)
    const enemy = enemyAt(new Simulation(), new Simulation(), wave, 0, random, kind, boss)
    expect(boss).toBe(id)
    expect(enemy.encounter?.enhanced).toBe(true)
    expect(enemy.damage).toBe(Math.round(36 * (1 + 0.06 * (wave - 1)) * 1.25))
    expect(random).toHaveBeenCalledTimes(i + 1)
  }
  for (const wave of [4, 6, 24, 26, 54, 56, 59, 61])
    expect(roster).not.toContain(leader(wave, low).boss)
})

for (const overhead of [false, true]) {
  test(`one live boss after the final batch through wave 65 (overhead=${overhead})`, () => {
    const car = new Simulation()
    const run = new Run(() => 0.99, false, overhead ? "overhead" : undefined)
    for (const wave of [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 56, 59, 60, 61, 65]) {
      const total = waveTotal(wave, run.progress.tuning)
      run.restore({
        ...run.checkpoint(),
        wave,
        cleared: wave - 1,
        time: 1,
        spawned: total - 1,
        due: 1,
        sources: [],
        living: 0,
      })
      run.step(0, car, outside)
      expect(run.enemies.filter((e) => e.boss)).toHaveLength(1)
      expect(run.warning).toBe("arrival")
      if (wave % 5) {
        expect(run.boss?.major).toBe(false)
        continue
      }
      expect(run.boss?.boss).toBe(wave < 60 ? roster[wave / 5 - 1] : "redSun")
      expect(run.boss?.encounter?.enhanced).toBe(wave >= 60)
      const resumed = new Run(low, false, overhead ? "overhead" : undefined)
      resumed.restore(run.checkpoint())
      resumed.step(0, car, outside)
      expect(resumed.enemies).toHaveLength(2)
      expect(resumed.boss?.boss).toBe(run.boss?.boss)
    }
  })

  test(`one revival survives combined damage without awarding a kill (overhead=${overhead})`, () => {
    const { run, boss, step } = fight(50, overhead)
    boss.hp = 1
    step(0, true)
    expect(run.boss).toBe(boss)
    expect(boss.encounter).toMatchObject({ phase: 2, revives: 0 })
    expect(run).toMatchObject({ kills: 0, cleared: 49, warning: "phaseChange" })
    expect(run.progress.xp).toBe(0)
    step(1.7)
    boss.hp = 1
    step(0, true)
    expect(run).toMatchObject({ kills: 1, cleared: 50 })
    expect(run.intermission).toBeCloseTo(6)
  })

  test(`four distinct final phases, no duplicate XP, wave 56 follows (overhead=${overhead})`, () => {
    const { run, boss, step } = fight(55, overhead)
    const reward = vi.spyOn(run.progress, "earn")
    for (const [i, ability] of ["barrage", "frenzy", "sunfall", "barrage"].entries()) {
      step()
      expect(boss.encounter?.phase).toBe(i + 1)
      expect(run.warning).toBe(ability)
      if (i === 3)
        expect(new Set(run.effects.map((e) => e.kind))).toEqual(
          new Set(["barrage", "frenzy", "sunfall"]),
        )
      expect(run).toMatchObject({ cleared: 54, kills: 0 })
      expect(run.progress.xp).toBe(0)
      boss.hp = 1
      step(0, true)
      if (i === 3) break
      expect(run.warning).toBe("phaseChange")
      const hp = boss.hp
      step(0.1, true)
      expect(boss.hp).toBe(hp)
      step(1.5)
    }
    expect(run).toMatchObject({ cleared: 55, kills: 1 })
    expect(run.intermission).toBeCloseTo(6)
    expect(reward).toHaveBeenCalledWith(boss.xp)
    run.progress.choose(null)
    step(6)
    expect(reward).toHaveBeenCalledTimes(1)
    expect(run.wave).toBe(56)
    expect(run.effects).toHaveLength(0)
  })

  test(`barricades leave a usable lane, block both drive models and allow escape (overhead=${overhead})`, () => {
    const { run, car, step } = fight(25, overhead)
    car.heading = 0
    step()
    expect(run.warning).toBe("barricade")
    expect(run.roadblocks).toHaveLength(0)
    step(1.51)
    const barriers = run.roadblocks
    expect(barriers).toHaveLength(2)
    const drive = overhead ? car.stepOverhead.bind(car) : car.step.bind(car)
    const forward = { forward: 1, turn: 0, brake: false }
    const start = car.z
    drive(forward, 3, low, 1, barriers)
    expect(car.z).toBeLessThan(barriers[0].z - 4)
    car.x = barriers[0].x
    car.z = start
    drive(forward, 3, low, 1, barriers)
    expect(car.z).toBeGreaterThan(barriers[0].z + 5)
    car.z = barriers[0].z - 0.5
    drive(forward, 2, low, 1, barriers)
    expect(car.z).toBeLessThan(barriers[0].z - 6)
  })
}

test("healing pulses cap at max HP and sacrifice boosts nearby allies without a self-kill", () => {
  const { boss, run, car, step } = fight(5)
  const friend = enemyAt({ x: 16, z: car.z }, car, 5, 1, low, "walker")
  const far = enemyAt({ x: 60, z: car.z }, car, 5, 1, low, "walker")
  friend.hp = far.hp = 1
  friend.speed = far.speed = boss.speed = 0
  run.enemies.push(friend, far)
  step()
  step(0.99)
  expect(friend.hp).toBe(1)
  step(0.02)
  expect(friend.hp).toBeGreaterThan(1)
  friend.hp = friend.maxHp - 1
  step(1)
  expect(friend.hp).toBe(friend.maxHp)
  expect(far.hp).toBe(1)
  boss.hp = 2
  step(4.4)
  expect(boss.hp).toBe(1)
  expect(run.cleared).toBe(4)
  expect(friend.buffUntil).toBeGreaterThan(run.time)
  expect(far.buffUntil).toBeUndefined()
  friend.speed = 2
  step(1)
  expect(friend.x).toBeCloseTo(13)
  friend.x = car.x
  step()
  expect(run.progress.armor).toBe(100 - Math.round(friend.damage * 1.5))
})

test("sonic's warned cone has a finite reach and can be dodged", () => {
  const { run, car, boss, step } = fight(15)
  step()
  const cone = run.effects[0]
  expect(run.warning).toBe("sonic")
  expect(inEffect(cone, car, run.time)).toBe(true)
  expect(inEffect(cone, { x: boss.x + 1, z: car.z }, run.time)).toBe(false)
  expect(inEffect(cone, { x: boss.x - 31, z: car.z }, run.time)).toBe(false)
  car.z += 18
  step(1.4)
  expect(run.progress.armor).toBe(100)
  step(3.7)
  expect(run.warning).toBe("rally")
})

test.each([
  [10, 0, "dash"],
  [10, 1, "quake"],
  [10, 2, "oil"],
  [20, 1, "spotlight"],
  [25, 1, "lockdown"],
  [30, 1, "airstrike"],
  [30, 2, "wreck"],
  [40, 0, "leap"],
  [40, 2, "croak"],
  [50, 1, "shockwave"],
  [55, 0, "barrage"],
] as const)("wave %i move %i warns before %s hits", (wave, index, kind) => {
  const { run, car, boss, step } = fight(wave)
  boss.abilityIndex = index
  step()
  expect(run.warning).toBe(kind)
  const e = run.effects[0]
  if (kind === "quake" || kind === "croak") car.x = 5
  if (kind === "barrage") expect(run.effects).toHaveLength(12)
  step(e.active - run.time - 0.01)
  expect(run.progress.armor).toBe(100)
  step(kind === "dash" ? 0.91 : 0.01)
  expect(run.progress.armor).toBeLessThan(100)
  if (kind === "leap") expect(boss.x).toBe(car.x)
  if (kind === "spotlight" || kind === "lockdown") expect(run.speedScale(car)).toBeLessThan(1)
})

test.each([20, 35])("wave %i decoys do not consume slots, clear a wave or give XP", (wave) => {
  const { run, boss, step } = fight(wave)
  boss.abilityIndex = wave === 20 ? 0 : 1
  boss.speed = 0
  step(1.5)
  expect(run.effects).toHaveLength(3)
  expect(run.enemies).toEqual([boss])
  boss.abilityAt = 100
  step(4.1)
  expect(run.effects).toHaveLength(0)
  expect(run).toMatchObject({ kills: 0, cleared: wave - 1 })
  expect(run.progress.xp).toBe(0)
})

test("the phantom is untargetable while hidden and resumes at the announced destination", () => {
  const { run, car, boss, step } = fight(35)
  step()
  const { x, z } = run.effects[0]
  expect(clear(x, z, 0)).toBe(true)
  expect(run.targets).not.toContain(boss)
  step(0.7, true)
  expect(boss.hp).toBe(boss.maxHp)
  const resumed = new Run(() => 0.9)
  resumed.restore(run.checkpoint())
  resumed.step(0.81, car, outside)
  expect(resumed.boss?.x).toBeCloseTo(x, 0)
  expect(resumed.boss?.z).toBeCloseTo(z, 0)
  expect(resumed.targets).toContain(resumed.boss)
})

for (const overhead of [false, true]) {
  test(`the phantom fights only at its destination on return (overhead=${overhead})`, () => {
    const { run, boss, car, step } = fight(35, overhead)
    boss.x = car.x + 4
    boss.attackAt = run.time
    car.azimuth = 0
    // Offset the cast from automatic fire so a single tick crosses the deadline.
    step(0.01)
    const { x, z, origin } = run.effects[0]
    step(1.49)
    expect(run.targets).not.toContain(boss)
    expect(run.progress.armor).toBe(100)
    const saved = run.checkpoint()
    for (const [blast, damage] of [
      [origin, 0],
      [{ x, z }, 500],
    ] as const) {
      run.restore(saved)
      run.step(0.02, car, outside, undefined, blast)
      expect(run.progress.armor).toBe(100)
      expect(run.targets).toContain(run.boss)
      expect(run.boss).toMatchObject({ x, z, hp: boss.maxHp - damage })
      expect(run.effects[0].next).toBe(Infinity)
      const attackAt = run.time + boss.interval
      expect(run.boss?.attackAt).toBe(attackAt)
      run.restore(run.checkpoint())
      step(0.05)
      expect(run.boss?.attackAt).toBe(attackAt)
      expect(run.boss?.x).not.toBe(x)
    }
  })
}

test("the phantom waits a full melee interval even if the tank reaches the landing site", () => {
  const { run, car, boss, step } = fight(35)
  step()
  const { x, z } = run.effects[0]
  Object.assign(car, { x: x - 4, z })
  step(1.5)
  step(boss.interval - 0.01)
  expect(run.progress.armor).toBe(100)
  step(0.01)
  expect(run.over).toBe(true)
})

test("overhead shots use the announced destination, even just within the deadline tolerance", () => {
  const { run, boss, car, step } = fight(35, true)
  car.azimuth = 0
  step()
  const { x, z, origin } = run.effects[0]
  step(1.49)
  const oldShot = { ...origin, angle: 0, age: 0.1 }
  const newShot = { x, z, angle: 0, age: 0.1 }
  run.shots.push(oldShot, newShot)
  step(0.01 - 1e-12)
  expect(run.targets).toContain(boss)
  expect(run.shots).toContain(oldShot)
  expect(run.shots).not.toContain(newShot)
  expect(boss.hp).toBe(boss.maxHp - run.progress.stat("damage"))
})

test("the tongue locks its path, pulls once, and misses outside the lane", () => {
  for (const dodge of [false, true]) {
    const { car, boss, step } = fight(40)
    boss.abilityIndex = 1
    step()
    if (dodge) car.z += 3
    step(1.6)
    expect(car.x).toBeCloseTo(dodge ? 0 : 10)
    expect(clear(car.x, car.z, car.heading)).toBe(true)
  }
})

test("changing forms warns, summons decoys and halves incoming damage only in white form", () => {
  const { boss, run, step } = fight(45)
  boss.abilityIndex = 1
  step(0, true)
  expect(boss.maxHp - boss.hp).toBe(600)
  expect(run.warning).toBe("switchForm")
  step(1.31)
  expect(boss.encounter?.phase).toBe(2)
  expect(run.effects.filter((e) => e.kind === "clones")).toHaveLength(3)
  step(0, true)
  expect(boss.maxHp - boss.hp).toBe(900)
  step(5)
  expect(boss.encounter?.phase).toBe(1)
})

test("an enhanced finale resumes an active frenzy once and keeps its selected identity", () => {
  const { car, run } = fight(60)
  const boss = enemyAt({ x: 18, z: car.z }, car, 60, 1, low, "brute", "redSun")
  const ally = enemyAt({ x: 65, z: car.z }, car, 60, 1, low, "walker")
  run.enemies = [boss, ally]
  boss.hp = 1
  run.step(0, car, outside, boss)
  const saved = run.checkpoint()
  run.restore(saved)
  run.step(1.7, car, outside)
  expect(run.warning).toBe("frenzy")
  run.step(1.3, car, outside)
  const expires = run.enemies[1].buffUntil
  expect(expires).toBeGreaterThan(run.time)
  run.restore(run.checkpoint())
  run.step(0.1, car, outside)
  expect(run.enemies[1].buffUntil).toBe(expires)
  expect(run.boss?.encounter).toMatchObject({ enhanced: true, phase: 2 })
  expect(run.cleared).toBe(59)
})

test("the growing domain slows only inside the displayed boundary, and freezes on level-up", () => {
  const { car, run, step } = fight(50)
  step(1.6)
  const area = run.effects[0]
  expect(effectRadius(area, run.time)).toBeLessThan(15)
  expect(run.speedScale(car)).toBe(1)
  run.progress.earn(80)
  const state = run.checkpoint()
  step(10)
  expect(run.checkpoint()).toEqual(state)
  run.progress.choose(null)
  step(3.6)
  expect(effectRadius(area, run.time)).toBeGreaterThan(15)
  expect(run.speedScale(car)).toBeLessThan(1)
})
