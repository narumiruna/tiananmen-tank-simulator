import { clear, type Position } from "./game"

export type DrivePose = Position & { heading: number }
type StorageAccess = () => Pick<Storage, "getItem" | "setItem">

export function gameSaveKey(path: string, slot: "drive" | "survival" | "overhead") {
  const directory = path.replace(/\/index\.html$/, "/").replace(/\/+$/, "")
  return `tiananmen-tank-simulator.${slot}.v1:${directory || "/"}`
}

export function driveSaveKey(path: string) {
  return gameSaveKey(path, "drive")
}

export function validPose(value: unknown): value is DrivePose {
  if (!value || typeof value !== "object") return false
  const { x, z, heading } = value as Partial<DrivePose>
  return (
    typeof x === "number" &&
    typeof z === "number" &&
    typeof heading === "number" &&
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Number.isFinite(heading) &&
    clear(x, z, heading)
  )
}

export function createDriveSave(key: string, storage: StorageAccess) {
  let previous: string | null = null
  return {
    load(): DrivePose | undefined {
      previous = null
      try {
        const raw = storage().getItem(key)
        if (raw === null) return
        const pose: unknown = JSON.parse(raw)
        if (!validPose(pose)) return
        previous = raw
        return { x: pose.x, z: pose.z, heading: pose.heading }
      } catch {
        // Corrupt records or unavailable browser storage must not block play.
      }
    },
    write({ x, z, heading }: DrivePose) {
      const raw = JSON.stringify({ x, z, heading })
      if (raw === previous) return
      try {
        storage().setItem(key, raw)
        previous = raw
      } catch {
        // The game still works when storage is blocked or full.
      }
    },
  }
}
