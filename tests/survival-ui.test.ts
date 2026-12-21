import { afterEach, expect, test, vi } from "vitest"
import { gameSaveKey } from "../src/save-key"
import { rules } from "../src/survival/rules"
import type { Run } from "../src/survival/run"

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
  for (let rank = 0; rank <= rules.maxRank; rank++) {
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
  data.set(key, JSON.stringify({ ...custom, choices: 1 }))
  expect(readDeveloper()).toEqual(custom)
  const reloaded = await import("../src/survival/options")
  expect(reloaded.developerSettings).toBeUndefined()
  for (const corrupt of ["{", "{}", JSON.stringify({ ...custom, minDelay: 10 })]) {
    data.set(key, corrupt)
    expect(readDeveloper()).toEqual(rules)
    expect(data.get(key)).toBe(corrupt)
  }
})

async function hud(run: Run) {
  const { createSurvivalUI } = await import("../src/survival/ui")
  const element = () => ({
    textContent: "",
    addEventListener: vi.fn(),
    toggleAttribute: vi.fn(),
    setAttribute: vi.fn(),
    hasAttribute: () => false,
    style: { setProperty: vi.fn() },
    showModal: vi.fn(),
  })
  const elements = new Map<string, ReturnType<typeof element>>()
  function get(selector: string) {
    const node = elements.get(selector) ?? element()
    elements.set(selector, node)
    return node
  }
  vi.stubGlobal("document", { querySelector: get })
  vi.stubGlobal("window", new EventTarget())
  const ui = createSurvivalUI(run, {
    checkpoint: vi.fn(),
    retry: vi.fn(),
    menu: vi.fn(),
    suspend: vi.fn(),
    resume: vi.fn(),
  })
  return { get, ui }
}

test("saved and fully invested points stay on the HUD without an empty upgrade dialog", async () => {
  storage()
  const { Run } = await import("../src/survival/run")
  const { rankLimit, statKeys } = await import("../src/survival/rules")
  const run = new Run()
  const { progress } = run
  progress.earn(80)
  progress.choose(null)
  const { get, ui } = await hud(run)
  ui.update()
  expect(get("#points").textContent).toBe("1")
  expect(get("#upgradeDialog").showModal).not.toHaveBeenCalled()

  for (const key of statKeys) progress.ranks[key] = rankLimit(key)
  progress.earn(progress.target)
  ui.update()
  expect(get("#points").textContent).toBe("2")
  expect(get("#upgradeDialog").showModal).not.toHaveBeenCalled()
})

test("boss titles and warnings follow the encounter, including legacy saves", async () => {
  storage()
  const { Run } = await import("../src/survival/run")
  const { enemyAt, majors } = await import("../src/survival/enemies")
  const { warning } = await import("../src/survival/encounters")
  const run = new Run()
  run.restore({ ...run.checkpoint(), arrivalUntil: 30 })
  const { get, ui } = await hud(run)
  const point = { x: 0, z: 0 }
  const titles = new Set<string>()
  for (const boss of [...majors, "behemoth", "alpha"] as const) {
    const enemy = enemyAt(point, point, 5, 0, Math.random, "brute", boss)
    run.enemies = [enemy]
    run.effects = []
    ui.update()
    const title = get("#bossName").textContent
    expect(title).toMatch(/^[A-Z]/)
    expect(get("#warning").textContent).toContain(title)
    titles.add(title)
    for (const ability of enemy.abilities) {
      run.effects = [warning(enemy, point, ability, 10, run.time, 2.5)]
      ui.update()
      expect(get("#warning").textContent).toMatch(/^[A-Z][^{}]+$/)
      if (ability === "wreck") {
        expect(get("#warning").textContent).toBe("Wreckage in 3s!")
        run.time += 1.7
        ui.update()
        expect(get("#warning").textContent).toBe("Wreckage in 1s!")
      }
    }
  }
  expect(titles.size).toBe(13)
  expect(titles).toContain("The Behemoth")
  expect(get("#bossStatus").textContent).toBe("")
  expect(get("#warning").textContent).toBe("Incoming charge!")
})

test("boss status distinguishes current and incoming forms, revives and finale phases", async () => {
  storage()
  const { Run } = await import("../src/survival/run")
  const { enemyAt } = await import("../src/survival/enemies")
  const run = new Run()
  const { get, ui } = await hud(run)
  const { warning } = await import("../src/survival/encounters")
  const point = { x: 0, z: 0 }
  const enemy = enemyAt(point, point, 45, 0, Math.random, "runner", "duality")
  run.enemies = [enemy]
  const encounter = enemy.encounter
  if (!encounter) throw new Error("Missing encounter")
  run.effects = [warning(enemy, point, "switchForm", 8, run.time, 1.3)]
  ui.update()
  expect(get("#bossStatus").textContent).toContain("Black Cat")
  expect(get("#warning").textContent).toContain("White Cat")
  encounter.phase = 2
  ui.update()
  expect(get("#bossStatus").textContent).toContain("White Cat")
  expect(get("#warning").textContent).toContain("Black Cat")

  run.effects = []
  const emperor = enemyAt(point, point, 60, 0, Math.random, "brute", "emperor")
  run.enemies = [emperor]
  ui.update()
  expect(get("#bossStatus").textContent).toBe("Enhanced · Phase 1 · ∞ Revives: 1")
  if (!emperor.encounter) throw new Error("Missing encounter")
  Object.assign(emperor.encounter, { phase: 2, revives: 0, transitionUntil: 1.6 })
  ui.update()
  expect(get("#bossStatus").textContent).toBe("Enhanced · Phase 2 · ∞ Revives: 0")
  expect(get("#warning").textContent).toContain("Phase 2")

  const sun = enemyAt(point, point, 55, 0, Math.random, "brute", "redSun")
  run.enemies = [sun]
  if (!sun.encounter) throw new Error("Missing encounter")
  sun.encounter.transitionUntil = 1.6
  const phases = ["Red Book Barrage", "Mass Frenzy", "Red Sun Descends", "Rampage"]
  for (const [index, name] of phases.entries()) {
    sun.encounter.phase = index + 1
    ui.update()
    expect(get("#bossStatus").textContent).toContain(`Phase ${index + 1}/4`)
    expect(get("#warning").textContent).toContain(name)
  }
})

test("a developer run using defaults never records a clear or a game over", async () => {
  const records = storage()
  records.set(`${prefix}best`, "1")
  const options = await import("../src/survival/scores")
  const recordBest = vi.spyOn(options, "recordBest")
  const { Run } = await import("../src/survival/run")
  const run = new Run(Math.random, false, rules)
  const { get, ui } = await hud(run)
  run.cleared = 4
  ui.update()
  run.progress.armor = 0
  ui.update()
  expect(get("#resultsDialog").showModal).toHaveBeenCalledOnce()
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
