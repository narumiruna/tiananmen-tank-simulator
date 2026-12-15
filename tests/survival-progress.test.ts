import { expect, test, vi } from "vitest"
import { Progress } from "../src/survival/progress"
import { rules, type Stat, threshold, value } from "../src/survival/rules"

const origin = { x: 0, z: 0 }
const spawn = () => ({ x: 12, z: -5 })

test("all nine upgrades start at rank zero and reach their listed values at rank five", () => {
  const progress = new Progress(() => 0)
  const expected: Record<Stat, number[]> = {
    damage: [100, 120, 200],
    rate: [1, 1.16, 1.8],
    radius: [5, 5.5, 7.5],
    capacity: [10, 11, 15],
    refill: [0.25, 0.29, 0.45],
    armor: [100, 120, 200],
    regen: [1, 1.2, 2],
    speed: [100, 105, 125],
    crush: [60, 72, 120],
  }
  for (const key of Object.keys(expected) as Stat[]) {
    expect([progress.stat(key), value(key, 1), value(key, rules.maxRank)]).toEqual(expected[key])
  }
})

test("saving defers all points until another level; each selection spends one and redraws", () => {
  let roll = 0
  const progress = new Progress(() => roll)
  progress.earn(80)
  expect(progress.choices).toEqual(["damage", "rate", "radius"])
  progress.choose("speed")
  expect(progress.points).toBe(1)
  progress.choose(null)
  progress.earn(109)
  expect(progress).toMatchObject({ level: 2, points: 1, xp: 109, choices: [] })
  progress.earn(1 + 140 + 9)
  expect(progress).toMatchObject({ level: 4, points: 3, xp: 9 })
  roll = 0.99
  progress.choose("damage")
  expect(progress.choices).toEqual(["crush", "speed", "regen"])
  expect(progress.stat("damage")).toBe(120)
  expect(progress.points).toBe(2)
  progress.choose(null)
  progress.earn(threshold(4) - 9)
  expect(progress.points).toBe(3)
  for (let i = 0; i < 3; i++) progress.choose(progress.choices[0])
  expect(progress).toMatchObject({ points: 0, choices: [] })
})

test("draws use only distinct uncapped stats and stop after 45 upgrades, not 45 levels", () => {
  const progress = new Progress(() => 0.75)
  let xp = 0
  for (let level = 1; level <= 46; level++) xp += threshold(level)
  progress.earn(xp)
  for (let spent = 0; spent < 45; spent++) {
    const available = Object.values(progress.ranks).filter((rank) => rank < 5)
    expect(progress.choices).toHaveLength(Math.min(3, available.length))
    expect(new Set(progress.choices).size).toBe(progress.choices.length)
    for (const stat of progress.choices) expect(progress.ranks[stat]).toBeLessThan(5)
    progress.choose(progress.choices[0])
  }
  expect(progress).toMatchObject({ level: 47, points: 1, choices: [] })
  progress.earn(threshold(47))
  expect(progress).toMatchObject({ level: 48, points: 2, choices: [] })
})

test("a fatal update settles XP without drawing, recovering or consuming a repair", () => {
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
  const progress = new Progress(() => 0)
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
  const progress = new Progress(() => 0)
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
  const progress = new Progress(() => 0)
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
  const progress = new Progress(random)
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
  const progress = new Progress(() => 0)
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

test("retry starts with fresh ranks, resources, timers, choices and supplies", () => {
  const previous = new Progress(() => 0)
  previous.armor = 5
  previous.update(26, origin, spawn)
  previous.ammo = 1
  previous.update(3.5, origin, spawn)
  previous.fire()
  previous.earn(200)
  previous.choose("damage")
  const retry = new Progress(() => 0)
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
