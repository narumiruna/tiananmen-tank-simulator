import { expect, test } from "vitest"
import { footprint } from "../src/footprint"
import { maxSpeed, Simulation } from "../src/game"
import { contactDelay } from "../src/pulse"
import { enemyAt } from "../src/survival/enemies"
import { overheadRules, rankLimit, rules, threshold, waveTotal } from "../src/survival/rules"
import { Run } from "../src/survival/run"

const fixed = () => 0.5
const dt = 1 / 60
const north = { forward: 1, turn: 0, brake: false }
const hull = footprint(0)

test("runners lead a straight drive and walkers cut inside turns at normal speed", () => {
  for (const turnRate of [0, 1]) {
    const car = Object.assign(new Simulation(), { x: 210, z: -35, heading: 0, speed: 12, turnRate })
    const run = new Run(fixed)
    const runner = enemyAt({ x: 216, z: -47 }, car, 2, 0, fixed, "runner")
    const walker = enemyAt({ x: 218, z: -44 }, car, 2, 0, fixed, "walker")
    run.enemies = [runner, walker]
    run.step(0.1, car, () => true)
    expect(Math.hypot(runner.x - 216, runner.z + 47)).toBeCloseTo(0.58)
    expect(Math.hypot(walker.x - 218, walker.z + 44)).toBeCloseTo(0.25)
    if (turnRate) expect(walker.z).toBeLessThan(-44)
    else {
      expect(walker.z).toBeGreaterThan(-44)
      expect(runner.x).toBeLessThan(216)
      expect(runner.z).toBeCloseTo(-47)
    }
  }
})

test("the late XP curve starts after level six, not in the developer editor", () => {
  for (const tuning of [rules, overheadRules, { ...rules }]) expect(threshold(6, tuning)).toBe(230)
  expect(threshold(7, rules)).toBe(263)
  expect(threshold(7, overheadRules)).toBe(267)
  expect(threshold(7, { ...rules })).toBe(260)
})

for (const mode of ["survival", "overhead"] as const) {
  test(`${mode}: the opening groups approach on alternating flanks`, () => {
    const car = Object.assign(new Simulation(), { x: 210, z: -35, heading: 0 })
    const run = new Run(fixed, false, mode === "overhead" ? mode : undefined)
    run.step(0, car, () => false)
    expect(run.enemies).toHaveLength(run.overhead ? 12 : 9)
    for (const [i, e] of run.enemies.entries()) {
      const leader = run.enemies[i - (i % 3)]
      const gap = Math.hypot(e.x - car.x, e.z - car.z)
      expect(gap).toBeGreaterThanOrEqual(18)
      expect(gap).toBeLessThanOrEqual(30)
      expect(Math.hypot(e.x - leader.x, e.z - leader.z)).toBeLessThanOrEqual(6)
      expect(leader.z).toBeLessThanOrEqual(car.z)
      expect(Math.sign(leader.x - car.x)).toBe(i % 6 < 3 ? -1 : 1)
    }
  })

  test(`${mode}: the first major telegraphs before sustained fire can skip its skill`, () => {
    const car = new Simulation()
    const run = new Run(fixed, false, mode === "overhead" ? mode : undefined)
    const wave = 5
    run.restore({
      ...run.checkpoint(),
      wave,
      cleared: 4,
      spawned: waveTotal(wave, run.progress.tuning),
    })
    run.step(0, car, () => false)
    expect(run.boss).toMatchObject({
      boss: "exemplar",
      abilityAt: 1,
      hp: run.overhead ? 7104 : 2368,
    })
    run.step(1, car, () => false)
    expect(run.warning).toBe("heal")
    expect(run.effects[0].active).toBeCloseTo(2)
  })

  test.each([5, 55])(`${mode} wave %i: clear the lane and earn XP once`, (wave) => {
    const run = new Run(fixed, false, mode === "overhead" ? mode : undefined)
    // Replay a formed wall at the plaza exit, without unrelated wave reinforcements.
    run.restore({ ...run.checkpoint(), wave, cleared: wave - 1, due: null })
    const p = run.progress
    const car = Object.assign(new Simulation(), { x: 210, z: -14, heading: 0, azimuth: 0 })
    if (wave === 5) Object.assign(p.ranks, { damage: 3, rate: 1, radius: 4 })
    else {
      for (const key of ["damage", "rate", "radius", "speed"] as const) {
        p.ranks[key] = rankLimit(key, p.tuning)
      }
    }
    const speed = run.speedScale(car)
    car.speed = maxSpeed * speed
    const wall = [-2, -1, 0, 1, 2].map((offset) =>
      enemyAt(
        { x: car.x + offset, z: -35 },
        car,
        wave,
        0,
        fixed,
        offset === 0 ? "exploder" : "walker",
      ),
    )
    const pursuit = enemyAt({ x: car.x, z: -9 }, car, wave, 0, fixed, "runner")
    run.enemies = [...wall, pursuit]
    p.level += Object.values(p.ranks).reduce((a, b) => a + b, 0)
    const level = p.level
    let pending: { x: number; z: number; at: number } | undefined
    for (let frame = 0; frame < 150; frame++) {
      if (run.overhead) car.stepOverhead(north, dt, () => {}, speed)
      else car.step(north, dt, () => {}, speed)
      if (!run.overhead && !run.kills && p.fire()) {
        pending = { x: wall[2].x, z: wall[2].z, at: run.time + contactDelay }
      }
      const impact = pending && run.time >= pending.at ? pending : undefined
      if (impact) pending = undefined
      const before = run.kills
      run.step(dt, car, () => true, impact)
      if (run.kills !== before) {
        expect(run.kills - before).toBe(wall.length)
        expect(car.z - wall[2].z).toBeGreaterThan(hull.halfZ + 0.5)
      }
    }
    expect(car.z + hull.halfZ).toBeLessThan(-40)
    expect(pursuit.z).toBeGreaterThan(-30)
    expect(run.enemies).toEqual([pursuit])
    expect(run.kills).toBe(wall.length)
    expect(p.armor).toBe(p.stat("armor"))
    expect(p.level).toBe(level)
    expect(p.xp).toBeCloseTo(wall.reduce((sum, e) => sum + e.xp, 0) * p.tuning.xpMultiplier)
  })
}
