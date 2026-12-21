import { clear, type Position } from "./game"
import { gameSaveKey, readSave } from "./save-key"
import { legacyClear, migrateGround } from "./save-migration"

export type DrivePose = Position & { heading: number }
type StorageAccess = () => Pick<Storage, "getItem" | "setItem">

export { gameSaveKey }

export function driveSaveKey(path: string) {
  return gameSaveKey(path, "drive")
}

export function validPose(value: unknown, canStand = clear): value is DrivePose {
  if (!value || typeof value !== "object") return false
  const { x, z, heading } = value as Partial<DrivePose>
  return (
    typeof x === "number" &&
    typeof z === "number" &&
    typeof heading === "number" &&
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Number.isFinite(heading) &&
    canStand(x, z, heading)
  )
}

export function createDriveSave(key: string, storage: StorageAccess) {
  let previous: string | null = null
  let unavailable = false
  let failed = false

  function write({ x, z, heading }: DrivePose) {
    if (unavailable || failed) return
    const raw = JSON.stringify({ x, z, heading })
    if (raw === previous) return
    try {
      storage().setItem(key, raw)
      previous = raw
    } catch {
      // Keep the in-memory pose and retry on the next save.
    }
  }

  return {
    get loadFailed() {
      return failed
    },
    load(): DrivePose | undefined {
      previous = null
      failed = false
      // If even reading fails, do not overwrite an unseen save on pagehide.
      unavailable = true
      try {
        const saved = readSave(key, storage())
        unavailable = false
        if (!saved) return
        const pose: unknown = JSON.parse(saved.raw)
        if (!validPose(pose, saved.legacy ? legacyClear : clear)) return
        const current = { x: pose.x, z: pose.z, heading: pose.heading }
        if (saved.legacy) {
          failed = true
          if (!migrateGround(current, current.heading) || !validPose(current)) return
          failed = false
          write(current)
        } else previous = saved.raw
        return current
      } catch {
        // Corrupt records or unavailable browser storage must not block play.
      }
    },
    write,
  }
}
