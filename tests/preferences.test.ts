import { afterEach, expect, test, vi } from "vitest"

const legacy = "tiananmen-tank-simulator.survival."
const split = "tiananmen-tank-simulator.options."
const combatDefaults = { autoAim: false, bars: false, numbers: "off" }
const defaults = {
  survival: { ...combatDefaults, mouseSensitivity: 100, ammoLimited: false },
  overhead: { ...combatDefaults, overheadAngle: 60 },
  free: { mouseSensitivity: 100 },
}

function storage() {
  const data = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  return data
}

function reload() {
  vi.resetModules()
  return import("../src/preferences")
}

afterEach(() => {
  vi.unstubAllGlobals()
})

test("valid shared choices seed both modes once and remain untouched after edits", async () => {
  const data = storage()
  data.set(`${legacy}autoAim`, "true")
  data.set(`${legacy}bars`, "true")
  data.set(`${legacy}numbers`, "boss")
  data.set(`${legacy}mouseSensitivity`, "130")
  const original = new Map(data)
  const { preferences, setPreference } = await reload()
  const combat = { autoAim: true, bars: true, numbers: "boss" }
  expect(preferences).toEqual({
    survival: { ...combat, mouseSensitivity: 130, ammoLimited: false },
    overhead: { ...combat, overheadAngle: 60 },
    free: { mouseSensitivity: 130 },
  })
  for (const mode of ["survival", "overhead"]) {
    for (const [key, value] of Object.entries(combat)) {
      expect(data.get(`${split}${mode}.${key}`)).toBe(String(value))
    }
  }
  for (const mode of ["free", "survival"]) {
    expect(data.get(`${split}${mode}.mouseSensitivity`)).toBe("130")
  }

  setPreference("survival", "autoAim", false)
  setPreference("overhead", "bars", false)
  setPreference("survival", "numbers", "off")
  setPreference("overhead", "numbers", "all")
  setPreference("survival", "mouseSensitivity", 120)
  setPreference("free", "mouseSensitivity", 80)
  expect((await reload()).preferences).toEqual({
    survival: { ...defaults.survival, bars: true, mouseSensitivity: 120 },
    overhead: { ...defaults.overhead, autoAim: true, numbers: "all" },
    free: { mouseSensitivity: 80 },
  })
  for (const [key, value] of original) expect(data.get(key)).toBe(value)
})

test("a missing or invalid mode key uses valid legacy data, not its sibling", async () => {
  const data = storage()
  data.set(`${legacy}mouseSensitivity`, "130")
  data.set(`${split}free.mouseSensitivity`, "103")
  data.set(`${split}survival.mouseSensitivity`, "120")
  data.set(`${split}survival.bars`, "true")
  data.set(`${split}overhead.numbers`, "all")
  data.set(`${split}survival.numbers`, "sometimes")
  const { preferences } = await reload()
  expect(preferences.survival).toEqual({ ...defaults.survival, bars: true, mouseSensitivity: 120 })
  expect(preferences.overhead).toEqual({ ...defaults.overhead, numbers: "all" })
  expect(preferences.free.mouseSensitivity).toBe(130)
  expect(data.get(`${split}free.mouseSensitivity`)).toBe("130")
})

test.each([true, false])("auto-aim follows the pointer (coarse: %s) until set", async (coarse) => {
  const data = storage()
  let pointer = coarse
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: pointer && query === "(pointer: coarse)",
  }))
  const { preferences, setPreference } = await reload()
  expect(preferences.survival.autoAim).toBe(coarse)
  expect(preferences.overhead.autoAim).toBe(coarse)
  expect(data.size).toBe(0)
  setPreference("survival", "bars", true)
  setPreference("overhead", "autoAim", coarse)
  pointer = !coarse
  const next = await reload()
  expect(next.preferences.survival.autoAim).toBe(!coarse)
  expect(next.preferences.overhead.autoAim).toBe(coarse)
  data.set(`${split}overhead.autoAim`, "invalid")
  expect((await reload()).preferences.overhead.autoAim).toBe(!coarse)
})

test.each([60, 90, 45] as const)("%i° and ammo use their original keys", async (angle) => {
  const data = storage()
  const { setPreference } = await reload()
  setPreference("overhead", "overheadAngle", angle)
  setPreference("survival", "ammoLimited", true)
  expect(data.get(`${legacy}overheadAngle`)).toBe(String(angle))
  expect(data.get(`${legacy}ammoLimited`)).toBe("true")
  const { preferences } = await reload()
  expect(preferences.overhead.overheadAngle).toBe(angle)
  expect(preferences.survival.ammoLimited).toBe(true)
})

test.each(["20", "205", "103", "high"])("invalid sensitivity %s is not migrated", async (raw) => {
  const data = storage()
  data.set(`${legacy}mouseSensitivity`, raw)
  data.set(`${split}free.mouseSensitivity`, raw)
  const { preferences } = await reload()
  expect(preferences).toEqual(defaults)
  expect(data.has(`${split}survival.mouseSensitivity`)).toBe(false)
})

test("malformed flags, angle and damage numbers do not seed mode keys", async () => {
  const data = storage()
  data.set(`${legacy}numbers`, "invalid")
  data.set(`${legacy}bars`, "yes")
  data.set(`${legacy}autoAim`, "1")
  data.set(`${legacy}ammoLimited`, "yes")
  data.set(`${legacy}overheadAngle`, "90deg")
  const original = new Map(data)
  expect((await reload()).preferences).toEqual(defaults)
  expect(data).toEqual(original)
})

function blocked(): never {
  throw new DOMException("Storage blocked", "SecurityError")
}

test("blocked storage still allows independent changes on the current page", async () => {
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked })
  const { preferences, setPreference } = await reload()
  expect(preferences).toEqual(defaults)
  setPreference("overhead", "autoAim", true)
  setPreference("survival", "numbers", "boss")
  setPreference("free", "mouseSensitivity", 75)
  expect(preferences).toEqual({
    survival: { ...defaults.survival, numbers: "boss" },
    overhead: { ...defaults.overhead, autoAim: true },
    free: { mouseSensitivity: 75 },
  })
})

test("read-only storage still supplies legacy choices", async () => {
  const data = storage()
  data.set(`${legacy}mouseSensitivity`, "130")
  localStorage.setItem = blocked
  const { preferences, setPreference } = await reload()
  expect(preferences.survival.mouseSensitivity).toBe(130)
  expect(preferences.free.mouseSensitivity).toBe(130)
  setPreference("survival", "mouseSensitivity", 80)
  expect(preferences.survival.mouseSensitivity).toBe(80)
  expect(preferences.free.mouseSensitivity).toBe(130)
})
