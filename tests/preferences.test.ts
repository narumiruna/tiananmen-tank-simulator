import { afterEach, expect, test, vi } from "vitest"

const legacy = "tiananmen-tank-simulator.survival."
const split = "tiananmen-tank-simulator.options."
const combatDefaults = { autoAim: false, bars: false, numbers: "off" }
const mouseDefaults = { mouseSensitivity: 100, holdToFire: true, invertMouseY: false }
const defaults = {
  shared: { effectQuality: "medium", showFps: false, masterVolume: 100, effectsVolume: 100 },
  survival: { ...combatDefaults, ...mouseDefaults, ammoLimited: false, screenShake: true },
  overhead: { ...combatDefaults, overheadAngle: 60, screenShake: true },
  free: { ...mouseDefaults, screenShake: true },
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
    shared: defaults.shared,
    survival: { ...defaults.survival, ...combat, mouseSensitivity: 130 },
    overhead: { ...defaults.overhead, ...combat },
    free: { ...defaults.free, mouseSensitivity: 130 },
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
    shared: defaults.shared,
    survival: { ...defaults.survival, bars: true, mouseSensitivity: 120 },
    overhead: { ...defaults.overhead, autoAim: true, numbers: "all" },
    free: { ...defaults.free, mouseSensitivity: 80 },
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
    shared: defaults.shared,
    survival: { ...defaults.survival, numbers: "boss" },
    overhead: { ...defaults.overhead, autoAim: true },
    free: { ...defaults.free, mouseSensitivity: 75 },
  })
})

test("new controls and feedback persist separately, including zero volume", async () => {
  storage()
  const { setPreference } = await reload()
  setPreference("survival", "holdToFire", false)
  setPreference("free", "invertMouseY", true)
  setPreference("overhead", "screenShake", false)
  setPreference("shared", "effectQuality", "high")
  setPreference("shared", "showFps", true)
  setPreference("shared", "masterVolume", 0)
  setPreference("shared", "effectsVolume", 35)
  expect((await reload()).preferences).toEqual({
    survival: { ...defaults.survival, holdToFire: false },
    free: { ...defaults.free, invertMouseY: true },
    overhead: { ...defaults.overhead, screenShake: false },
    shared: { effectQuality: "high", showFps: true, masterVolume: 0, effectsVolume: 35 },
  })
})

test.each(["", " ", "-1", "0.5", "101", "loud"])(
  "invalid volume %j and flags fall back",
  async (raw) => {
    const data = storage()
    data.set(`${split}shared.masterVolume`, raw)
    data.set(`${split}shared.effectQuality`, "ultra")
    data.set(`${split}shared.showFps`, "1")
    data.set(`${split}survival.screenShake`, "0")
    data.set(`${split}free.holdToFire`, "never")
    expect((await reload()).preferences).toEqual(defaults)
  },
)

test("reset overwrites earlier imports for just one tab, never a save or developer settings", async () => {
  const data = storage()
  data.set(`${legacy}mouseSensitivity`, "140")
  data.set(`${legacy}ammoLimited`, "true")
  data.set("save", "untouched")
  const { resetPreferences, setPreference, preferences } = await reload()
  setPreference("shared", "showFps", true)
  setPreference("survival", "holdToFire", false)
  setPreference("overhead", "screenShake", false)
  const before = new Map(data)
  resetPreferences("survival")
  expect(preferences.survival).toEqual(defaults.survival)
  for (const [key, raw] of before) {
    if (!key.startsWith(`${split}survival.`) && key !== `${legacy}ammoLimited`)
      expect(data.get(key)).toBe(raw)
  }
  expect((await reload()).preferences).toEqual(preferences)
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
