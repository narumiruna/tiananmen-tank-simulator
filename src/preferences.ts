export type OverheadAngle = 60 | 90 | 45
export type EffectQuality = "low" | "medium" | "high"

type Combat = {
  autoAim: boolean
  bars: boolean
  numbers: "all" | "off" | "boss"
}
type Mouse = { mouseSensitivity: number; holdToFire: boolean; invertMouseY: boolean }
type Preferences = {
  shared: {
    effectQuality: EffectQuality
    showFps: boolean
    masterVolume: number
    effectsVolume: number
  }
  survival: Combat & Mouse & { ammoLimited: boolean; screenShake: boolean }
  overhead: Combat & { overheadAngle: OverheadAngle; screenShake: boolean }
  free: Mouse & { screenShake: boolean }
}
export type OptionTab = keyof Preferences
export type GameMode = Exclude<OptionTab, "shared">

const prefix = "tiananmen-tank-simulator."
export let temporaryPreferences = false

function storageKey(mode: OptionTab, key: string) {
  if (key === "ammoLimited" || key === "overheadAngle") return `survival.${key}`
  return `options.${mode}.${key}`
}

function read(key: string) {
  try {
    return localStorage.getItem(prefix + key)
  } catch {
    temporaryPreferences = true
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, String(value))
  } catch {
    temporaryPreferences = true
  }
}

// Only the four previously shared controls have a legacy value to import.
function load<T>(mode: OptionTab, key: string, parse: (raw: string | null) => T | undefined) {
  const name = storageKey(mode, key)
  const saved = parse(read(name))
  if (saved !== undefined || !["autoAim", "bars", "numbers", "mouseSensitivity"].includes(key))
    return saved
  const initial = parse(read(`survival.${key}`))
  if (initial !== undefined) write(name, initial)
  return initial
}

function flag(raw: string | null) {
  if (raw === "true" || raw === "false") return raw === "true"
}

function numbers(raw: string | null) {
  if (raw === "all" || raw === "off" || raw === "boss") return raw
}

function sensitivity(raw: string | null) {
  const percent = Number(raw)
  if (percent >= 25 && percent <= 200 && percent % 5 === 0) return percent
}

function angle(raw: string | null): OverheadAngle | undefined {
  if (raw === "90") return 90
  if (raw === "45") return 45
  if (raw === "60") return 60
}

function quality(raw: string | null) {
  if (raw === "low" || raw === "medium" || raw === "high") return raw
}

function volume(raw: string | null) {
  if (raw && /^(\d{1,2}|100)$/.test(raw)) return Number(raw)
}

const combat: Combat = {
  autoAim: globalThis.matchMedia?.("(pointer: coarse)").matches ?? false,
  bars: false,
  numbers: "off",
}
const mouse: Mouse = { mouseSensitivity: 100, holdToFire: true, invertMouseY: false }
export const defaults: Preferences = {
  shared: { effectQuality: "medium", showFps: false, masterVolume: 100, effectsVolume: 100 },
  survival: { ...combat, ...mouse, ammoLimited: false, screenShake: true },
  overhead: { ...combat, overheadAngle: 60, screenShake: true },
  free: { ...mouse, screenShake: true },
}

function readCombat(mode: "survival" | "overhead"): Combat {
  return {
    autoAim: load(mode, "autoAim", flag) ?? combat.autoAim,
    bars: load(mode, "bars", flag) ?? combat.bars,
    numbers: load(mode, "numbers", numbers) ?? combat.numbers,
  }
}

function readMouse(mode: "survival" | "free"): Mouse {
  return {
    mouseSensitivity: load(mode, "mouseSensitivity", sensitivity) ?? mouse.mouseSensitivity,
    holdToFire: load(mode, "holdToFire", flag) ?? mouse.holdToFire,
    invertMouseY: load(mode, "invertMouseY", flag) ?? mouse.invertMouseY,
  }
}

export const preferences: Preferences = {
  shared: {
    effectQuality: load("shared", "effectQuality", quality) ?? defaults.shared.effectQuality,
    showFps: load("shared", "showFps", flag) ?? defaults.shared.showFps,
    masterVolume: load("shared", "masterVolume", volume) ?? defaults.shared.masterVolume,
    effectsVolume: load("shared", "effectsVolume", volume) ?? defaults.shared.effectsVolume,
  },
  survival: {
    ...readCombat("survival"),
    ...readMouse("survival"),
    screenShake: load("survival", "screenShake", flag) ?? defaults.survival.screenShake,
    ammoLimited: load("survival", "ammoLimited", flag) ?? defaults.survival.ammoLimited,
  },
  overhead: {
    ...readCombat("overhead"),
    screenShake: load("overhead", "screenShake", flag) ?? defaults.overhead.screenShake,
    overheadAngle: load("overhead", "overheadAngle", angle) ?? defaults.overhead.overheadAngle,
  },
  free: {
    ...readMouse("free"),
    screenShake: load("free", "screenShake", flag) ?? defaults.free.screenShake,
  },
}

export function setPreference<M extends OptionTab, K extends keyof Preferences[M] & string>(
  mode: M,
  key: K,
  value: Preferences[M][K],
) {
  preferences[mode][key] = value
  write(storageKey(mode, key), value)
}

export function resetPreferences(tab: OptionTab) {
  Object.assign(preferences[tab], defaults[tab])
  // Deleting keys would import the old shared preferences again on the next load.
  for (const [key, value] of Object.entries(defaults[tab])) write(storageKey(tab, key), value)
}
