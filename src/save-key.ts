export class MapMigrationError extends Error {
  constructor() {
    super("Cannot migrate the saved position to the city map")
  }
}

export function gameSaveKey(
  path: string,
  slot: "drive" | "survival" | "overhead" | "developer" | "developer-settings",
) {
  const directory = path.replace(/\/index\.html$/, "/").replace(/\/+$/, "")
  const version = slot === "developer-settings" ? 1 : 2
  return `tiananmen-tank-simulator.${slot}.v${version}:${directory || "/"}`
}

// Only progress in a known v2 slot can have a compressed-plaza predecessor.
// Do not replace version-like strings in the deployment path itself.
export function legacySaveKey(key: string) {
  const legacy = key.replace(
    /^(tiananmen-tank-simulator\.(?:drive|survival|overhead|developer))\.v2:/,
    "$1.v1:",
  )
  return legacy === key ? undefined : legacy
}

export function readSave(key: string, storage: Pick<Storage, "getItem">) {
  const current = storage.getItem(key)
  if (current !== null) return { raw: current, legacy: false }
  const oldKey = legacySaveKey(key)
  const raw = oldKey ? storage.getItem(oldKey) : null
  if (raw !== null) return { raw, legacy: true }
}
