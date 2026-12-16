import { afterEach, expect, test, vi } from "vitest"

const prefix = "tiananmen-tank-simulator.survival."

afterEach(() => {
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
  const ammoLimited = { checked: false, onchange() {} }
  const numbers = ["off", "all", "boss"].map((value) => ({ value, checked: false, onchange() {} }))
  const elements = new Map<string, object>([
    ["#bars", bars],
    ["#ammoLimited", ammoLimited],
    ["#options", {}],
    ["#optionsDialog", { querySelectorAll: () => numbers }],
  ])
  vi.stubGlobal("document", { querySelector: (selector: string) => elements.get(selector) })
  return { bars, numbers, ammoLimited }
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

test("display preferences are independent and the best clear count never decreases", async () => {
  const data = storage()
  const { bars, numbers } = controls()
  const { setupOptions, preferences, recordBest } = await import("../src/survival/options")
  setupOptions()
  expect(preferences).toEqual({ numbers: "off", bars: false, ammoLimited: false, best: 0 })
  expect(numbers[0].checked).toBe(true)
  numbers[1].onchange()
  expect(preferences).toEqual({ numbers: "all", bars: false, ammoLimited: false, best: 0 })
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
  expect(restored.preferences).toEqual({ numbers: "boss", bars: true, ammoLimited: true, best: 8 })
  expect(next.ammoLimited.checked).toBe(true)
  expect(next.numbers.map((input) => input.checked)).toEqual([false, false, true])
  expect(next.bars.checked).toBe(true)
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
  const { preferences } = await import("../src/survival/options")
  expect(preferences).toEqual({ numbers: "off", bars: false, ammoLimited: false, best: 0 })
})

test("blocked storage keeps the current page's preferences and high score usable", async () => {
  const blocked = () => {
    throw new Error("Storage blocked")
  }
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked })
  const { numbers } = controls()
  const { setupOptions, recordBest, preferences } = await import("../src/survival/options")
  setupOptions()
  numbers[2].onchange()
  recordBest(5)
  recordBest(2)
  expect(preferences).toEqual({ numbers: "boss", bars: false, ammoLimited: false, best: 5 })
})
