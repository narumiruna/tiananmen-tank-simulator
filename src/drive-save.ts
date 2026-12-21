import { footprint } from "./footprint"
import { clear, type Position } from "./game"
import { gameSaveKey, readSave } from "./save-key"
import { legacyClear, migrateGround } from "./save-migration"
import { qianmenSite } from "./terrain"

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

// Only the north/south strips added to the old 24 m gate can cover
// previously valid parked tanks. Preserve their side of the gate.
export function savedPose(value: unknown, legacy: boolean): DrivePose | undefined {
  if (validPose(value, legacy ? legacyClear : clear)) return value
  if (legacy || !validPose(value, () => true)) return
  const { x, z, heading } = value
  const body = footprint(heading)
  const padding = Math.max(body.halfX, body.halfZ)
  const dz = z - qianmenSite.z
  const edge = qianmenSite.length / 2 + padding
  if (
    Math.abs(x) > qianmenSite.width / 2 + padding ||
    Math.abs(dz) < 12 + padding ||
    Math.abs(dz) >= edge
  )
    return
  const next = qianmenSite.z + Math.sign(dz) * (edge + 0.001)
  if (clear(x, next, heading)) return { x, z: next, heading }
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
        const pose = savedPose(JSON.parse(saved.raw), saved.legacy)
        if (!pose) return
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
