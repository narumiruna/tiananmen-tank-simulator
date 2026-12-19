const prefix = "tiananmen-tank-simulator."
export let temporaryPreferences = false

export function readPreference(key: string) {
  try {
    return localStorage.getItem(prefix + key)
  } catch {
    temporaryPreferences = true
    return null
  }
}

export function writePreference(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(prefix + key)
    else localStorage.setItem(prefix + key, String(value))
  } catch {
    temporaryPreferences = true
  }
}
