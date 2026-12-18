export type OverheadAngle = 60 | 90 | 45

type Combat = {
  autoAim: boolean
  bars: boolean
  numbers: "all" | "off" | "boss"
}

type Preferences = {
  survival: Combat & { mouseSensitivity: number; ammoLimited: boolean }
  overhead: Combat & { overheadAngle: OverheadAngle }
  free: { mouseSensitivity: number }
}
export type GameMode = keyof Preferences

const prefix = "tiananmen-tank-simulator."

function storageKey(mode: GameMode, key: string) {
  if (key === "ammoLimited" || key === "overheadAngle") return `survival.${key}`
  return `options.${mode}.${key}`
}

function read(key: string) {
  try {
    return localStorage.getItem(prefix + key)
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, String(value))
  } catch {
    // The current page still uses the in-memory preference.
  }
}

// Seed each mode from the original key, never from another mode or a device default.
function load<T>(mode: GameMode, key: string, parse: (raw: string | null) => T | undefined) {
  const name = storageKey(mode, key)
  const saved = parse(read(name))
  const legacy = `survival.${key}`
  if (saved !== undefined || name === legacy) return saved
  const initial = parse(read(legacy))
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

function combat(mode: "survival" | "overhead"): Combat {
  return {
    autoAim:
      load(mode, "autoAim", flag) ?? globalThis.matchMedia?.("(pointer: coarse)").matches ?? false,
    bars: load(mode, "bars", flag) ?? false,
    numbers: load(mode, "numbers", numbers) ?? "off",
  }
}

export const preferences: Preferences = {
  survival: {
    ...combat("survival"),
    mouseSensitivity: load("survival", "mouseSensitivity", sensitivity) ?? 100,
    ammoLimited: load("survival", "ammoLimited", flag) ?? false,
  },
  overhead: {
    ...combat("overhead"),
    overheadAngle: load("overhead", "overheadAngle", angle) ?? 60,
  },
  free: { mouseSensitivity: load("free", "mouseSensitivity", sensitivity) ?? 100 },
}

export function setPreference<M extends GameMode, K extends keyof Preferences[M] & string>(
  mode: M,
  key: K,
  value: Preferences[M][K],
) {
  preferences[mode][key] = value
  write(storageKey(mode, key), value)
}
