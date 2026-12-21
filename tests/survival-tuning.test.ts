import { expect, test } from "vitest"
import { maxSpeed, Simulation } from "../src/game"
import { contactDelay } from "../src/pulse"
import { Progress } from "../src/survival/progress"
import {
  batchInterval,
  type Field,
  growthFields,
  isAmmoField,
  limits,
  overheadRules,
  parseTuning,
  problem,
  rankLimit,
  rules,
  sameTuning,
  statKeys,
  supplyFields,
  threshold,
  tuningFields,
  value,
  waveFields,
  waveTotal,
} from "../src/survival/rules"
import { Run } from "../src/survival/run"

test("the editor and the game share 36 defaults, including six dependent on ammo limits", () => {
  const fields = [
    ...statKeys.flatMap((key) => [key, `${key}Step`]),
    ...growthFields,
    ...supplyFields,
    ...waveFields,
  ]
  expect(tuningFields).toEqual(fields)
  expect(fields).toHaveLength(36)
  expect(tuningFields.filter(isAmmoField)).toEqual([
    "capacity",
    "capacityStep",
    "refill",
    "refillStep",
    "ammoBox",
    "repairChance",
  ])
  expect(growthFields.map((key) => rules[key])).toEqual([1, 80, 30, 1, 15])
  expect(supplyFields.map((key) => rules[key])).toEqual([15, 4, 25, 3, 50])
  expect(waveFields.map((key) => rules[key])).toEqual([39, 9, 3, 3, 1.2, 60, 3, 5])
  expect([1, 2, 3].map((level) => threshold(level))).toEqual([80, 110, 140])
  expect([1, 2, 3].map((wave) => waveTotal(wave))).toEqual([39, 48, 57])
  expect([1, 2, 3].map((wave) => waveTotal(wave, overheadRules))).toEqual([72, 90, 108])
  expect(batchInterval(60, 47)).toBe(1.2)
  expect(batchInterval(60, 48)).toBeCloseTo(1.8)
  expect(parseTuning({ ...rules })).toEqual(rules)
  expect(
    sameTuning(rules, Object.fromEntries(Object.entries(rules).reverse()) as typeof rules),
  ).toBe(true)
})

test.each(tuningFields)("%s validates bounds, step, shape and changes independently", (key) => {
  const { min, max, step } = limits[key]
  for (const n of [
    min - step,
    max + step,
    min + step / 2,
    Number.NaN,
    Infinity,
    null,
    "",
    String(min),
  ]) {
    expect(parseTuning({ ...rules, [key]: n })).toBeUndefined()
  }
  const missing: Partial<Record<Field, number>> = { ...rules }
  delete missing[key]
  expect(parseTuning(missing)).toBeUndefined()
  const base = Object.fromEntries(tuningFields.map((k) => [k, limits[k].min])) as Record<
    Field,
    number
  >
  base.batchDelay = limits.batchDelay.max
  for (const n of [min, max]) {
    const candidate = { ...base, [key]: n }
    expect(parseTuning(candidate)).toEqual(candidate)
  }
  const change = rules[key] === min ? min + step : min
  expect(sameTuning({ ...rules, [key]: change }, rules)).toBe(false)
})

test.each([1, 5, 9, 15])("legacy tuning keeps the custom rank limit %i on all stats", (maxRank) => {
  const custom = { ...rules, maxRank, xpMultiplier: 2, armor: 250 }
  const legacy = Object.freeze({ ...custom, choices: 1 })
  const tuning = parseTuning(legacy)
  if (!tuning) throw new Error("Missing legacy settings")
  expect(tuning).toEqual(custom)
  expect(sameTuning(tuning, custom)).toBe(true)
  for (const stat of statKeys) expect(rankLimit(stat, tuning)).toBe(maxRank)
  const progress = new Progress(() => 0, true, tuning)
  progress.earn(10_000)
  expect(progress.choices).toEqual(statKeys)
  for (let i = 0; i < maxRank; i++) progress.choose("speed")
  expect(progress.stat("speed")).toBe(100 + 5 * maxRank)
  expect(progress.choices).not.toContain("speed")
  expect(parseTuning({ ...legacy, extra: 1 })).toBeUndefined()
  expect(parseTuning({ ...legacy, speedStep: 101 })).toBeUndefined()
})

test("rejects invalid combinations instead of clamping them or partially loading settings", () => {
  for (const raw of [{ ...rules, extra: 1 }, [], null, "", true])
    expect(parseTuning(raw)).toBeUndefined()
  expect(problem({ ...rules, minDelay: 6.1 })).toEqual({ field: "minDelay", reason: "interval" })
  for (const field of statKeys) {
    const tuning = { ...rules, [field]: limits[field].max, [`${field}Step`]: limits[field].step }
    expect(problem(tuning)).toEqual({ field, reason: "cap" })
  }
  expect(value("crush", 5, { ...rules, crushStep: 20 })).toBe(180)
  expect(value("crush", 3, { ...rules, crushStep: 20 })).toBe(140)
})

test("maximum speed preserves steering and the fastest cooldown covers delayed feedback", () => {
  const car = new Simulation()
  const scale = limits.speed.max / 100
  car.speed = maxSpeed * scale
  const heading = car.heading
  car.step({ forward: 1, turn: 1, brake: false }, 0.1, () => {}, scale)
  expect(car.heading).toBeGreaterThan(heading)
  expect(1 / limits.rate.max).toBeGreaterThan(contactDelay + 0.1)
})

const origin = { x: 0, z: 0 }
const away = () => ({ x: 10, z: 10 })

test("normal and custom runs use independent start values, upgrades and XP curves", () => {
  const normal = new Run(() => 0, true)
  const custom = new Run(() => 0, true, {
    ...rules,
    armor: 250,
    capacity: 20,
    xpMultiplier: 2,
    xpBase: 40,
    xpStep: 10,
    pointsPerLevel: 2,
    maxRank: 1,
    damageStep: 100,
  })
  const p = custom.progress
  expect(p).toMatchObject({ armor: 250, ammo: 20, target: 40 })
  p.earn(45)
  normal.progress.earn(45)
  expect(p).toMatchObject({ level: 3, xp: 0, points: 4, choices: statKeys, target: 60 })
  p.choose("damage")
  expect(p.stat("damage")).toBe(200)
  expect(p.choices).toEqual(statKeys.slice(1))
  p.choose(null)
  expect(p).toMatchObject({ points: 3, choices: [] })
  p.earn(30)
  expect(p).toMatchObject({ points: 5, choices: statKeys.slice(1) })
  expect(normal.developer).toBe(false)
  expect(normal.progress).toMatchObject({
    armor: 100,
    ammo: 10,
    xp: 45,
    level: 1,
    points: 0,
    target: 80,
  })
  expect(normal.progress.stat("damage")).toBe(100)
})

test.each([false, true])("flat thresholds and all eligible offers, limited: %s", (limited) => {
  const p = new Progress(() => 0, limited, {
    ...rules,
    xpStep: 0,
    xpMultiplier: 0.1,
    xpBase: 1,
  })
  for (let i = 0; i < 10; i++) p.earn(1)
  expect(p.level).toBe(2)
  expect(p.choices).toEqual(statKeys.filter((key) => limited || !isAmmoField(key)))
  p.earn(42)
  expect(p).toMatchObject({ level: 6, points: 5 })
  expect(p.xp).toBe(0.2)
})

test.each([
  [0, 0, "ammo"],
  [40, 0.39, "repair"],
  [40, 0.4, "ammo"],
  [100, 0.999, "repair"],
] as const)(
  "repair chance %i at %f gives %s and respects custom limits",
  (repairChance, roll, kind) => {
    const p = new Progress(() => roll, true, {
      ...rules,
      repairChance,
      ammoBox: 6,
      repair: 13,
      supplyEvery: 2,
      maxSupplies: 1,
      regen: 0,
      refill: 0,
    })
    p.ammo = p.armor = 1
    p.update(1, origin, away)
    expect(p.supplies).toEqual([])
    p.update(5, origin, away)
    expect(p.supplies).toEqual([{ ...away(), kind }])
    p.update(0, away(), away)
    expect(p.supplies).toEqual([])
    expect(p.ammo).toBe(kind === "ammo" ? 7 : 1)
    expect(p.armor).toBe(kind === "repair" ? 14 : 1)
  },
)

test("custom wave quotas, a partial last batch, summons and the boss slot share the same limits", () => {
  const tuning = {
    ...rules,
    waveBase: 3,
    waveStep: 1,
    batch: 2,
    batchDelay: 1,
    minDelay: 0.5,
    maxEnemies: 3,
    majorEvery: 2,
    intermission: 2,
  }
  const run = new Run(() => 0.999, false, tuning)
  const car = new Simulation()
  const step = (dt: number) => run.step(dt, car, () => false)
  step(0)
  expect(run.enemies).toHaveLength(2)
  step(1)
  expect(run.enemies).toHaveLength(4)
  expect(run.boss?.boss).toBe("king")
  run.enemies.shift()
  step(4.2)
  expect(run.enemies).toHaveLength(4)
  if (!run.boss) throw new Error("Missing boss")
  run.boss.hp = 0
  step(0)
  expect(run.intermission).toBe(2)
  run.progress.choose(null)
  step(2)
  expect(run.wave).toBe(2)
  expect(run.enemies).toHaveLength(3)
  run.enemies = []
  step(0)
  expect(run.enemies).toHaveLength(2)
  step(0.97)
  expect(run.enemies).toHaveLength(3)
  expect(run.boss).toBeUndefined()
  run.enemies.shift()
  step(0)
  expect(run.enemies).toHaveLength(4)
  expect(run.boss).toMatchObject({ boss: "exemplar", major: true })
})
