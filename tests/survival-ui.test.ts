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
  const numbers = ["off", "all", "boss"].map((value) => ({ value, checked: false, onchange() {} }))
  const elements = new Map<string, object>([
    ["#bars", bars],
    ["#options", {}],
    ["#optionsDialog", { querySelectorAll: () => numbers }],
  ])
  vi.stubGlobal("document", { querySelector: (selector: string) => elements.get(selector) })
  return { bars, numbers }
}

test("display preferences are independent and the best clear count never decreases", async () => {
  const data = storage()
  const { bars, numbers } = controls()
  const { setupOptions, preferences, recordBest } = await import("../src/survival/options")
  setupOptions()
  expect(preferences).toEqual({ numbers: "off", bars: false, best: 0 })
  expect(numbers[0].checked).toBe(true)
  numbers[1].onchange()
  expect(preferences).toEqual({ numbers: "all", bars: false, best: 0 })
  bars.checked = true
  bars.onchange()
  recordBest(8)
  numbers[2].onchange()
  recordBest(4)
  expect(data.get(`${prefix}best`)).toBe("8")

  vi.resetModules()
  const restored = await import("../src/survival/options")
  const next = controls()
  restored.setupOptions()
  expect(restored.preferences).toEqual({ numbers: "boss", bars: true, best: 8 })
  expect(next.numbers.map((input) => input.checked)).toEqual([false, false, true])
  expect(next.bars.checked).toBe(true)
})

test("unrecognized local values revert to survival defaults", async () => {
  const data = storage()
  data.set(`${prefix}numbers`, "invalid")
  data.set(`${prefix}bars`, "yes")
  data.set(`${prefix}best`, "5.5")
  const { preferences } = await import("../src/survival/options")
  expect(preferences).toEqual({ numbers: "off", bars: false, best: 0 })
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
  expect(preferences).toEqual({ numbers: "boss", bars: false, best: 5 })
})
