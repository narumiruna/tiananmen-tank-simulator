import { afterEach, expect, test, vi } from "vitest"
import { gameSaveKey } from "../src/save-key"
import { rules } from "../src/survival/rules"

const prefix = "tiananmen-tank-simulator.survival."

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.resetModules()
})

function storage() {
  const data = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  return data
}

test("armor readouts distinguish full repairs without hiding the last fraction of a point", async () => {
  const { Progress } = await import("../src/survival/progress")
  const { armorReadout } = await import("../src/survival/ui")
  const progress = new Progress(() => 0)
  for (let rank = 0; rank <= 5; rank++) {
    progress.ranks.armor = rank
    const max = progress.stat("armor")
    expect(armorReadout(0, max)).toBe(0)
    expect(armorReadout(0.01, max)).toBe(1)
    expect(armorReadout(max / 4, max)).toBe(max / 4)
    expect(armorReadout(max / 4 + 0.01, max)).toBe(max / 4 + 1)
    expect(armorReadout(max - 0.5, max)).toBe(max - 1)
    expect(armorReadout(max - 1e-8, max)).toBe(max - 1)
    progress.armor = max - 0.5
    for (let i = 0; i < 30; i++) progress.update(1 / 60, { x: 0, z: 0 }, () => undefined)
    expect(armorReadout(progress.armor, max)).toBe(max)
  }
})

test("each survival mode keeps its own best even when another tab sets a record", async () => {
  const data = storage()
  const { scores, recordBest } = await import("../src/survival/scores")
  recordBest(8)
  recordBest(3, true)
  expect(scores).toMatchObject({ best: 8, overheadBest: 3 })
  expect(data.get(`${prefix}overheadBest`)).toBe("3")
  data.set(`${prefix}overheadBest`, "12")
  recordBest(5, true)
  recordBest(9)
  expect(scores).toMatchObject({ best: 9, overheadBest: 12 })
  vi.resetModules()
  const restored = await import("../src/survival/scores")
  expect(restored.scores).toEqual(scores)
})

test("developer values are path-scoped, validated and never turn on the switch at load", async () => {
  const data = storage()
  const location = { pathname: "/alpha/index.html" }
  vi.stubGlobal("location", location)
  const { readDeveloper, saveDeveloper } = await import("../src/survival/developer")
  const custom = { ...rules, crushStep: 20, maxRank: 3, repairChance: 0 }
  saveDeveloper(custom)
  const key = gameSaveKey("/alpha", "developer-settings")
  expect(JSON.parse(data.get(key) ?? "null")).toEqual(custom)
  location.pathname = "/beta/"
  expect(readDeveloper()).toEqual(rules)
  location.pathname = "/alpha/"
  expect(readDeveloper()).toEqual(custom)
  const reloaded = await import("../src/survival/options")
  expect(reloaded.developerSettings).toBeUndefined()
  for (const corrupt of ["{", "{}", JSON.stringify({ ...custom, minDelay: 10 })]) {
    data.set(key, corrupt)
    expect(readDeveloper()).toEqual(rules)
    expect(data.get(key)).toBe(corrupt)
  }
})

test("a developer run using defaults never records a clear or a game over", async () => {
  const records = storage()
  records.set(`${prefix}best`, "1")
  const options = await import("../src/survival/scores")
  const recordBest = vi.spyOn(options, "recordBest")
  const { Run } = await import("../src/survival/run")
  const { createSurvivalUI } = await import("../src/survival/ui")
  const element = {
    addEventListener: vi.fn(),
    toggleAttribute: vi.fn(),
    setAttribute: vi.fn(),
    hasAttribute: () => false,
    style: { setProperty: vi.fn() },
    showModal: vi.fn(),
  }
  vi.stubGlobal("document", { querySelector: () => element })
  vi.stubGlobal("window", new EventTarget())
  const run = new Run(Math.random, false, rules)
  const ui = createSurvivalUI(run, {
    checkpoint: vi.fn(),
    retry: vi.fn(),
    menu: vi.fn(),
    suspend: vi.fn(),
    resume: vi.fn(),
  })
  run.cleared = 4
  ui.update()
  run.progress.armor = 0
  ui.update()
  expect(element.showModal).toHaveBeenCalledOnce()
  expect(recordBest).not.toHaveBeenCalled()
  expect(options.scores.best).toBe(1)
  expect(records.get(`${prefix}best`)).toBe("1")
})

test("an older tab cannot replace a newer best with a lower clear count", async () => {
  const data = storage()
  const key = `${prefix}best`
  const first = await import("../src/survival/scores")
  vi.resetModules()
  const second = await import("../src/survival/scores")

  first.recordBest(8)
  second.recordBest(4)
  expect(data.get(key)).toBe("8")
  expect(second.scores.best).toBe(8)

  second.recordBest(9)
  first.recordBest(8)
  expect(first.scores.best).toBe(9)
  expect(data.get(key)).toBe("9")
})

test("a fresh storage read ignores invalid scores and keeps higher in-memory records", async () => {
  const data = storage()
  const key = `${prefix}best`
  const { recordBest, scores } = await import("../src/survival/scores")
  data.set(key, "5.5")
  recordBest(4)
  expect(data.get(key)).toBe("4")
  data.set(key, "9007199254740992")
  recordBest(0)
  expect(scores.best).toBe(4)
  data.set(key, String(Number.MAX_SAFE_INTEGER))
  recordBest(5)
  expect(scores.best).toBe(Number.MAX_SAFE_INTEGER)
  expect(data.get(key)).toBe(String(Number.MAX_SAFE_INTEGER))
})

test("invalid scores default to zero", async () => {
  const data = storage()
  data.set(`${prefix}best`, "5.5")
  data.set(`${prefix}overheadBest`, "-1")
  const { scores } = await import("../src/survival/scores")
  expect(scores).toEqual({ best: 0, overheadBest: 0 })
})

test("blocked storage keeps the current page's high scores usable", async () => {
  const blocked = () => {
    throw new Error("Storage blocked")
  }
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked })
  const { recordBest, scores } = await import("../src/survival/scores")
  recordBest(5)
  recordBest(2)
  recordBest(4, true)
  expect(scores).toEqual({ best: 5, overheadBest: 4 })
})
