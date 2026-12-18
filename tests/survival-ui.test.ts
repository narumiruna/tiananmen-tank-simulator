import { afterEach, expect, test, vi } from "vitest"
import { gameSaveKey } from "../src/save-key"
import { rules } from "../src/survival/rules"

const prefix = "tiananmen-tank-simulator.survival."
const defaults = {
  numbers: "off",
  bars: false,
  autoAim: false,
  ammoLimited: false,
  overheadAngle: 60,
  mouseSensitivity: 100,
  best: 0,
  overheadBest: 0,
}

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

function controls() {
  const bars = { checked: false, onchange() {} }
  const autoAim = { checked: false, onchange() {} }
  const ammoLimited = { checked: false, onchange() {} }
  const overheadAngle = { value: "", onchange() {} }
  const sensitivity = { value: "", oninput() {} }
  const numbers = ["off", "all", "boss"].map((value) => ({ value, checked: false, onchange() {} }))
  const options = { onclick() {}, focus: vi.fn() }
  const pauseOptions = { onclick() {}, focus: vi.fn() }
  const back = { textContent: "" }
  const active = { hidden: true }
  const summary = new Map<string, string>()
  const elements = new Map<string, object>([
    ["#bars", bars],
    ["#autoAim", autoAim],
    ["#ammoLimited", ammoLimited],
    ["#overheadAngle", overheadAngle],
    ["#mouseSensitivity", sensitivity],
    ["#mouseSensitivityValue", {}],
    ["#options", options],
    ["#pauseOptions", pauseOptions],
    ["#back", back],
    ["#developerActive", active],
    [
      "#optionsDialog",
      { querySelectorAll: () => numbers, querySelector: () => ({}), showModal() {} },
    ],
    [
      "#rules",
      {
        replaceChildren: () => summary.clear(),
        append(term: HTMLElement, description: HTMLElement) {
          summary.set(term.textContent, description.textContent)
        },
      },
    ],
  ])
  vi.stubGlobal("document", {
    querySelector: (selector: string) => elements.get(selector),
    createElement: () => ({}),
  })
  return {
    bars,
    autoAim,
    numbers,
    ammoLimited,
    overheadAngle,
    sensitivity,
    options,
    pauseOptions,
    back,
    active,
    summary,
  }
}

test("both options buttons use the same in-memory settings and name their own return target", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem() {
      throw new DOMException("Blocked", "SecurityError")
    },
  })
  const { options, pauseOptions, back, ammoLimited, summary } = controls()
  const panel = await import("../src/survival/developer")
  vi.spyOn(panel, "openDeveloper").mockReturnValue(() => {})
  const { setupOptions, preferences } = await import("../src/survival/options")
  setupOptions()
  pauseOptions.onclick()
  expect(back.textContent).toBe("Back to Pause Menu")
  ammoLimited.checked = true
  ammoLimited.onchange()
  options.onclick()
  expect(back.textContent).toBe("Back to Main Menu")
  expect(preferences.ammoLimited).toBe(true)
  expect(summary.get("Ammo")).toContain("Ammo boxes")
})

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

test("display preferences are independent and the best clear count never decreases", async () => {
  const data = storage()
  const { bars, numbers } = controls()
  const { setupOptions, preferences, recordBest } = await import("../src/survival/options")
  setupOptions()
  expect(preferences).toEqual(defaults)
  expect(numbers[0].checked).toBe(true)
  numbers[1].onchange()
  expect(preferences).toEqual({ ...defaults, numbers: "all" })
  bars.checked = true
  bars.onchange()
  recordBest(8)
  numbers[2].onchange()
  recordBest(4)
  expect(data.get(`${prefix}best`)).toBe("8")

  data.set(`${prefix}ammoLimited`, "true")
  vi.resetModules()
  const restored = await import("../src/survival/options")
  const next = controls()
  restored.setupOptions()
  expect(restored.preferences).toEqual({
    ...defaults,
    numbers: "boss",
    bars: true,
    ammoLimited: true,
    best: 8,
  })
  expect(next.ammoLimited.checked).toBe(true)
  expect(next.numbers.map((input) => input.checked)).toEqual([false, false, true])
  expect(next.bars.checked).toBe(true)
})

test.each([true, false])("auto-aim defaults to coarse pointer: %s until set", async (coarse) => {
  const data = storage()
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: coarse && query === "(pointer: coarse)",
  }))
  const key = `${prefix}autoAim`
  const { autoAim } = controls()
  const { setupOptions, preferences } = await import("../src/survival/options")
  setupOptions()
  expect(autoAim.checked).toBe(coarse)
  expect(data.has(key)).toBe(false)
  autoAim.checked = !coarse
  autoAim.onchange()
  expect(preferences.autoAim).toBe(!coarse)
  expect(data.get(key)).toBe(String(!coarse))

  vi.resetModules()
  const restored = await import("../src/survival/options")
  restored.setupOptions()
  expect(autoAim.checked).toBe(!coarse)
  expect(restored.preferences.autoAim).toBe(!coarse)

  data.set(key, "invalid")
  vi.resetModules()
  expect((await import("../src/survival/options")).preferences.autoAim).toBe(coarse)
})

test.each([60, 90, 45])("the %i° overhead view persists across reloads", async (angle) => {
  const data = storage()
  const { overheadAngle } = controls()
  const { setupOptions, preferences } = await import("../src/survival/options")
  setupOptions()
  expect(overheadAngle.value).toBe("60")
  overheadAngle.value = String(angle)
  overheadAngle.onchange()
  expect(preferences.overheadAngle).toBe(angle)
  expect(data.get(`${prefix}overheadAngle`)).toBe(String(angle))

  vi.resetModules()
  const next = controls()
  const restored = await import("../src/survival/options")
  restored.setupOptions()
  expect(restored.preferences.overheadAngle).toBe(angle)
  expect(next.overheadAngle.value).toBe(String(angle))
})

test.each(["20", "205", "103", "high"])("invalid sensitivity %s uses the default", async (raw) => {
  storage().set(`${prefix}mouseSensitivity`, raw)
  const { preferences } = await import("../src/survival/options")
  expect(preferences.mouseSensitivity).toBe(100)
})

test("each survival mode keeps its own best even when another tab sets a record", async () => {
  const data = storage()
  const { preferences, recordBest } = await import("../src/survival/options")
  recordBest(8)
  recordBest(3, true)
  expect(preferences).toMatchObject({ best: 8, overheadBest: 3 })
  expect(data.get(`${prefix}overheadBest`)).toBe("3")
  data.set(`${prefix}overheadBest`, "12")
  recordBest(5, true)
  recordBest(9)
  expect(preferences).toMatchObject({ best: 9, overheadBest: 12 })
  vi.resetModules()
  const restored = await import("../src/survival/options")
  expect(restored.preferences).toEqual(preferences)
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

test("applied developer settings survive blocked storage and show effective rules", async () => {
  const blocked = () => {
    throw new Error("blocked")
  }
  vi.stubGlobal("location", { pathname: "/" })
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked })
  const { options, active, ammoLimited, summary } = controls()
  const panel = await import("../src/survival/developer")
  const open = vi.spyOn(panel, "openDeveloper").mockReturnValue(() => {})
  const survival = await import("../src/survival/options")
  survival.setupOptions()
  options.onclick()
  const [initial, enabled, , apply] = open.mock.calls[0]
  expect(initial).toEqual(rules)
  expect(enabled).toBe(false)
  const custom = { ...rules, choices: 9, supplyEvery: 7, repairChance: 0 }
  apply(custom)
  expect(survival.developerSettings).toBe(custom)
  expect(active.hidden).toBe(false)
  options.onclick()
  expect(open.mock.lastCall?.slice(0, 2)).toEqual([custom, true])
  expect(summary.get("Upgrades")).toContain("7")
  expect(summary.get("Supplies")).toContain("Every 7s")
  expect(summary.get("Supplies")).not.toMatch(/Ammo boxes|Medium/)
  ammoLimited.checked = true
  ammoLimited.onchange()
  expect(summary.get("Upgrades")).toContain("9")
  expect(summary.get("Supplies")).toContain("Ammo boxes")
  expect(summary.get("Supplies")).not.toContain("Repair kits")
  apply({ ...custom, repairChance: 100, majorEvery: 1, choices: 1 })
  options.onclick()
  expect(summary.get("Bosses")).toBe("Major boss each wave")
  expect(summary.get("Upgrades")).toContain("One random upgrade")
  expect(summary.get("Supplies")).toContain("Repair kits")
  expect(summary.get("Supplies")).not.toContain("Ammo boxes")
  expect(summary.get("Ammo")).not.toContain("Ammo boxes")
  apply()
  expect(survival.developerSettings).toBeUndefined()
  expect(active.hidden).toBe(true)
  expect(survival.preferences.ammoLimited).toBe(true)
})

test("a developer run using defaults never records a clear or a game over", async () => {
  const records = storage()
  records.set(`${prefix}best`, "1")
  const options = await import("../src/survival/options")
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
  expect(options.preferences.best).toBe(1)
  expect(records.get(`${prefix}best`)).toBe("1")
})

test("an older tab cannot replace a newer best with a lower clear count", async () => {
  const data = storage()
  const key = `${prefix}best`
  const first = await import("../src/survival/options")
  vi.resetModules()
  const second = await import("../src/survival/options")

  first.recordBest(8)
  second.recordBest(4)
  expect(data.get(key)).toBe("8")
  expect(second.preferences.best).toBe(8)

  second.recordBest(9)
  first.recordBest(8)
  expect(first.preferences.best).toBe(9)
  expect(data.get(key)).toBe("9")
})

test("a fresh storage read ignores invalid scores and keeps higher in-memory records", async () => {
  const data = storage()
  const key = `${prefix}best`
  const { recordBest, preferences } = await import("../src/survival/options")
  data.set(key, "5.5")
  recordBest(4)
  expect(data.get(key)).toBe("4")
  data.set(key, "9007199254740992")
  recordBest(0)
  expect(preferences.best).toBe(4)
  data.set(key, String(Number.MAX_SAFE_INTEGER))
  recordBest(5)
  expect(preferences.best).toBe(Number.MAX_SAFE_INTEGER)
  expect(data.get(key)).toBe(String(Number.MAX_SAFE_INTEGER))
})

test("unrecognized local values revert to survival defaults", async () => {
  const data = storage()
  data.set(`${prefix}numbers`, "invalid")
  data.set(`${prefix}bars`, "yes")
  data.set(`${prefix}ammoLimited`, "yes")
  data.set(`${prefix}best`, "5.5")
  data.set(`${prefix}overheadBest`, "-1")
  data.set(`${prefix}overheadAngle`, "90deg")
  const { preferences } = await import("../src/survival/options")
  expect(preferences).toEqual(defaults)
})

test("blocked storage keeps the current page's preferences and high score usable", async () => {
  const blocked = () => {
    throw new Error("Storage blocked")
  }
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked })
  const { numbers, overheadAngle, sensitivity, autoAim } = controls()
  const { setupOptions, recordBest, preferences } = await import("../src/survival/options")
  setupOptions()
  expect(overheadAngle.value).toBe("60")
  overheadAngle.value = "45"
  overheadAngle.onchange()
  autoAim.checked = true
  autoAim.onchange()
  sensitivity.value = "75"
  sensitivity.oninput()
  numbers[2].onchange()
  recordBest(5)
  recordBest(2)
  recordBest(4, true)
  expect(preferences).toEqual({
    ...defaults,
    numbers: "boss",
    overheadAngle: 45,
    mouseSensitivity: 75,
    autoAim: true,
    best: 5,
    overheadBest: 4,
  })
})
