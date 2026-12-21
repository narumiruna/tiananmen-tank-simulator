import { expect, test, vi } from "vitest"
import { Progress } from "../src/survival/progress"
import {
  overheadRules,
  rankLimit,
  rules,
  type Stat,
  statKeys,
  threshold,
  value,
} from "../src/survival/rules"

const origin = { x: 0, z: 0 }
const spawn = () => ({ x: 12, z: -5 })

function limitedProgress(random = () => 0) {
  return new Progress(random, true)
}

test("unlimited ammo keeps cooldowns and upgrade pauses even at zero", () => {
  const progress = new Progress(() => 0)
  expect(progress.fire()).toBe(true)
  expect(progress.ammo).toBe(10)
  progress.ammo = 0
  progress.update(0.5, origin, spawn)
  expect(progress.fire()).toBe(false)
  progress.update(0.5, origin, spawn)
  progress.earn(80)
  expect(progress.fire()).toBe(false)
  progress.choose(null)
  for (let i = 0; i < 12; i++) {
    expect(progress.fire()).toBe(true)
    progress.update(1, origin, spawn)
  }
  expect(progress.ammo).toBe(0)
})

test("unlimited runs spawn only repairs on the same schedule and with the same cap", () => {
  const progress = new Progress(() => 0.999)
  progress.update(14, origin, spawn)
  expect(progress.supplies).toEqual([])
  progress.update(1, origin, spawn)
  expect(progress.supplies).toEqual([{ ...spawn(), kind: "repair" }])
  progress.update(60, origin, spawn)
  expect(progress.supplies.map((box) => box.kind)).toEqual(["repair", "repair", "repair", "repair"])
})

const unlimitedStats = ["damage", "rate", "radius", "armor", "regen", "speed", "crush"] as const

test.each([
  ["standard", rules, false, 95],
  ["limited", rules, true, 125],
  ["overhead", overheadRules, false, 95],
] as const)("%s offers all uncapped upgrades in order", (_, tuning, limited, total) => {
  const random = vi.fn(() => 0.75)
  const progress = new Progress(random, limited, tuning)
  const stats = limited ? statKeys : unlimitedStats
  let xp = 0
  for (let level = 1; level <= total + 1; level++) xp += threshold(level, tuning)
  progress.earn(xp)
  for (const [index, stat] of stats.entries()) {
    const cap = stat === "speed" ? 5 : 15
    expect(rankLimit(stat, tuning)).toBe(cap)
    for (let rank = 1; rank <= cap; rank++) {
      expect(progress.choices).toEqual(stats.slice(index))
      progress.choose(stat)
      expect(progress.ranks[stat]).toBe(rank)
    }
    const remaining = progress.points
    progress.choose(stat)
    expect(progress.ranks[stat]).toBe(cap)
    expect(progress.points).toBe(remaining)
  }
  expect(progress).toMatchObject({ level: total + 2, points: 1, choices: [] })
  progress.earn(progress.target)
  expect(progress).toMatchObject({ points: 2, choices: [] })
  expect(progress.fire()).toBe(true)
  expect(random).not.toHaveBeenCalled()
})

test("standard upgrades retain the first five ranks and extend all but speed", () => {
  const expected: Record<Stat, number[]> = {
    damage: [100, 120, 200, 400],
    rate: [1, 1.16, 1.8, 3.4],
    radius: [5, 5.5, 7.5, 12.5],
    capacity: [10, 11, 15, 25],
    refill: [0.25, 0.29, 0.45, 0.85],
    armor: [100, 120, 200, 400],
    regen: [1, 1.2, 2, 4],
    speed: [100, 105, 125, 125],
    crush: [80, 96, 160, 320],
  }
  for (const key of statKeys) {
    expect([0, 1, 5, rankLimit(key)].map((rank) => value(key, rank))).toEqual(expected[key])
  }
})

test("overhead firepower keeps its own base, old cap and extended upgrades", () => {
  const progress = new Progress(() => 0, false, overheadRules)
  const values = (stat: Stat) => [0, 5, 6, 15].map((rank) => progress.stat(stat, rank))
  expect(values("damage")).toEqual([40, 80, 88, 160])
  expect(values("rate")).toEqual([8, 13, 14, 23])
  expect(values("radius")).toEqual([1.5, 2.75, 3, 5.25])
})

test.each([0, 0.4, 0.99])("choices stay ordered without consuming random rolls (%f)", (roll) => {
  const random = vi.fn(() => roll)
  const progress = new Progress(random)
  progress.earn(80)
  expect(progress.choices).toEqual(unlimitedStats)
  progress.choose("capacity")
  progress.choose("unknown" as Stat)
  expect(progress.points).toBe(1)
  progress.choose(null)
  progress.choose("damage")
  progress.earn(109)
  expect(progress).toMatchObject({ level: 2, points: 1, xp: 109, choices: [] })
  progress.earn(1 + 140 + 9)
  expect(progress).toMatchObject({ level: 4, points: 3, xp: 9, choices: unlimitedStats })
  progress.choose("damage")
  expect(progress.choices).toEqual(unlimitedStats)
  expect(progress.stat("damage")).toBe(120)
  expect(progress.points).toBe(2)
  progress.choose("damage")
  progress.choose("armor")
  progress.choose("armor")
  expect(progress).toMatchObject({ points: 0, choices: [], ranks: { damage: 2, armor: 1 } })
  expect(random).not.toHaveBeenCalled()
})

test("a fatal update settles XP without opening upgrades, recovering or consuming a repair", () => {
  const random = vi.fn(() => 0)
  const progress = new Progress(random)
  progress.level = 6
  progress.armor = 0
  progress.supplies.push({ ...origin, kind: "repair" })
  progress.earn(330)
  progress.update(60, origin, spawn)
  expect(progress).toMatchObject({ armor: 0, level: 7, xp: 100, points: 1, choices: [] })
  expect(progress.fire()).toBe(false)
  expect(progress.supplies).toHaveLength(1)
  expect(random).not.toHaveBeenCalled()
})

test.each([30, 60, 144])("cooldown, refill and spawn boundaries fall on time at %i FPS", (fps) => {
  const progress = limitedProgress()
  function frames(count: number) {
    for (let i = 0; i < count; i++) progress.update(1 / fps, origin, spawn)
  }
  progress.armor = 96
  progress.ammo = 2
  expect(progress.fire()).toBe(true)
  frames(fps - 1)
  expect(progress.fire()).toBe(false)
  frames(1)
  expect(progress.fire()).toBe(true)
  frames(3 * fps - 1)
  expect(progress.ammo).toBe(0)
  expect(progress.fire()).toBe(false)
  frames(1)
  expect(progress).toMatchObject({ armor: 100, ammo: 1 })
  frames(11 * fps - 1)
  expect(progress.supplies).toHaveLength(0)
  frames(1)
  expect(progress.supplies).toHaveLength(1)
})

test("upgrades affect cooldowns, continuous recovery and resource limits", () => {
  const progress = limitedProgress()
  Object.assign(progress.ranks, { rate: 5, regen: 5, armor: 5, capacity: 5, refill: 5 })
  const interval = 1 / 1.8
  expect(progress.fire()).toBe(true)
  progress.update(interval - 0.000001, origin, spawn)
  expect(progress.fire()).toBe(false)
  progress.update(0.000001, origin, spawn)
  expect(progress.fire()).toBe(true)
  progress.update(10 - interval, origin, spawn)
  expect(progress.armor).toBeCloseTo(120, 9)
  expect(progress.ammo).toBe(12)
  progress.update(50, origin, spawn)
  expect(progress).toMatchObject({ armor: 200, ammo: 15 })
})

test("upgrade pauses preserve partial recovery, cooldown and supply time", () => {
  const progress = limitedProgress()
  progress.update(14, origin, spawn)
  progress.armor = 50
  progress.fire()
  progress.update(0.25, origin, spawn)
  progress.earn(80)
  progress.update(60, origin, spawn)
  expect(progress).toMatchObject({ armor: 50.25, ammo: 9, supplies: [] })
  progress.choose(null)
  expect(progress.fire()).toBe(false)
  progress.update(0.75, origin, spawn)
  expect(progress.supplies).toHaveLength(1)
  expect(progress.fire()).toBe(true)
  progress.update(3, origin, spawn)
  expect(progress).toMatchObject({ armor: 54, ammo: 9 })
})

test("a full field stops supply time rather than accumulating overdue boxes", () => {
  const random = vi.fn(() => 0.5).mockReturnValueOnce(0.499999)
  const progress = limitedProgress(random)
  const place = vi.fn(spawn)
  progress.update(100, origin, place)
  expect(progress.supplies.map((box) => box.kind)).toEqual(["repair", "ammo", "ammo", "ammo"])
  progress.update(60, origin, place)
  expect(place).toHaveBeenCalledTimes(4)
  progress.armor = 60
  progress.update(0, spawn(), place)
  expect(progress.armor).toBe(85)
  progress.update(14.999999, origin, place)
  expect(progress.supplies).toHaveLength(3)
  progress.update(0.000001, origin, place)
  expect(progress.supplies).toHaveLength(4)
})

test("an unavailable spawn position defers just one box", () => {
  const progress = new Progress(() => 0)
  progress.update(45, origin, () => undefined)
  expect(progress.supplies).toHaveLength(0)
  progress.update(0, origin, spawn)
  expect(progress.supplies).toHaveLength(1)
})

test("contact leaves full resources alone and caps each pickup without banking ammo", () => {
  const progress = limitedProgress()
  progress.supplies.push({ ...origin, kind: "ammo" }, { ...origin, kind: "repair" })
  progress.update(0, origin, spawn)
  expect(progress.supplies).toHaveLength(2)
  progress.ammo = 0
  progress.update(0, origin, spawn)
  expect(progress.ammo).toBe(3)
  expect(progress.supplies).toEqual([{ ...origin, kind: "repair" }])
  progress.supplies.push({ ...origin, kind: "ammo" })
  progress.ammo = 8
  progress.armor = 80
  progress.update(3, origin, spawn)
  expect(progress).toMatchObject({ ammo: 10, armor: 100, supplies: [] })
  progress.fire()
  progress.update(1, origin, spawn)
  expect(progress.ammo).toBe(9)
})

test.each([1, -1])("collect a repair between frames while driving in direction %i", (sign) => {
  const p = new Progress(() => 0)
  const car = { x: 2.98, z: sign * 0.6 }
  p.armor = 50
  p.supplies.push({ ...origin, kind: "repair" })
  p.update(0, car, spawn)
  car.z *= -1
  p.update(0.1, car, spawn)
  expect(p.armor).toBeCloseTo(75.1)
  expect(p.supplies).toHaveLength(0)
})

test.each([
  [3, 3],
  [3.00001, 0],
  [3.2, 0],
])("a pass at distance %f grants %i without extending the pickup radius", (x, amount) => {
  const p = limitedProgress()
  p.ammo = 0
  p.supplies.push({ ...origin, kind: "ammo" })
  p.update(0, { x, z: -0.6 }, spawn)
  p.update(0.1, { x, z: 0.6 }, spawn)
  expect(p.ammo).toBe(amount)
})

test.each([
  [3, 3],
  [3.000000001, 0],
])("rotating a grazing pass at distance %f still grants %i", (distance, amount) => {
  const angle = Math.PI / 180
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const point = (t: number) => ({ x: distance * c + t * s, z: distance * s - t * c })
  const p = limitedProgress()
  p.ammo = 0
  p.supplies.push({ ...origin, kind: "ammo" })
  p.update(0, point(-0.4), spawn)
  p.update(0.1, point(0.8), spawn)
  expect(p.ammo).toBe(amount)
})

test("a crossing cannot collect a new box, a full resource or a box beyond the segment", () => {
  const p = limitedProgress()
  p.armor = 20
  const from = { x: 2.98, z: -0.6 }
  const to = { x: 2.98, z: 0.6 }
  p.update(14.95, from, spawn)
  p.supplies.push({ ...origin, kind: "ammo" }, { x: 0, z: 2, kind: "repair" })
  p.update(0.1, to, () => origin)
  expect(p.supplies).toHaveLength(3)
  p.update(0, from, spawn)
  expect(p.supplies).toHaveLength(3)
  p.update(0.1, to, spawn)
  expect(p.supplies).toEqual([
    { ...origin, kind: "ammo" },
    { x: 0, z: 2, kind: "repair" },
  ])
})

test("leaving a repair that was already in reach does not spend it retroactively", () => {
  const p = new Progress(() => 0)
  p.supplies.push({ ...origin, kind: "repair" })
  p.update(0, { x: 2.98, z: -0.1 }, spawn)
  p.armor = 70
  p.update(0.1, { x: 2.98, z: 0.6 }, spawn)
  expect(p.supplies).toHaveLength(1)
})

test("retry starts with fresh ranks, resources, timers, choices and supplies", () => {
  const previous = limitedProgress()
  previous.armor = 5
  previous.update(26, origin, spawn)
  previous.ammo = 1
  previous.update(3.5, origin, spawn)
  previous.fire()
  previous.earn(200)
  previous.choose("damage")
  const retry = limitedProgress()
  expect(retry).toMatchObject({
    level: 1,
    xp: 0,
    points: 0,
    choices: [],
    armor: 100,
    ammo: 10,
    supplies: [],
  })
  expect(retry.stat("damage")).toBe(100)
  expect(retry.fire()).toBe(true)
  retry.update(0.5, origin, spawn)
  expect(retry).toMatchObject({ ammo: 9, supplies: [] })
})
