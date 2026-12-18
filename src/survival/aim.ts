import { Vector3 } from "three"
import type { GameCamera } from "../camera"
import type { Position, Simulation } from "../game"
import type { controls } from "../input"
import { groundAt, monumentCore, monumentZ } from "../terrain"
import type { Enemy } from "./enemies"
import { size } from "./figures"
import { shotLifetime, shotSpeed } from "./shots"

// Test the segment against the solid core, not the wider pathfinding clearance.
function crossesMonument(from: Position, to: Position) {
  const w = monumentCore.width / 2
  const d = monumentCore.length / 2
  if (Math.min(from.x, to.x) > w || Math.max(from.x, to.x) < -w) return false
  if (Math.min(from.z, to.z) > monumentZ + d || Math.max(from.z, to.z) < monumentZ - d) return false
  // The remaining separating axis is perpendicular to the shot.
  const dx = to.x - from.x
  const dz = to.z - from.z
  return Math.abs(from.x * dz - (from.z - monumentZ) * dx) <= w * Math.abs(dz) + d * Math.abs(dx)
}

type AimView = Pick<
  ReturnType<typeof controls>["view"],
  "aiming" | "overhead" | "cursor" | "aimX" | "aimY" | "aimSource" | "aimTime"
>

function eligible(car: Simulation, enemy: Enemy, overhead: boolean) {
  const squared = (enemy.x - car.x) ** 2 + (enemy.z - car.z) ** 2
  return (
    enemy.hp > 0 &&
    squared > 0 &&
    (!overhead || squared <= (shotSpeed * shotLifetime + size(enemy)) ** 2) &&
    !crossesMonument(car, enemy)
  )
}

function center(point: Vector3, enemy: Enemy) {
  const { x, z } = enemy
  return point.set(x, groundAt(x, z, 0.3).height + 1.25 * size(enemy), z)
}

export class AimAssist {
  private locked?: Enemy
  private released?: Enemy
  private x = 0
  private y = 0
  private directional = false
  private time = -Infinity
  private point = new Vector3()

  update(
    car: Simulation,
    enemies: readonly Enemy[],
    camera: GameCamera,
    view: AimView,
    stickHeld: boolean,
    now: number,
  ) {
    const { overhead, cursor, aimSource, aimTime, aimX, aimY } = view
    if (overhead ? !cursor : !view.aiming) {
      this.locked = undefined
      return
    }
    const directional = !!cursor && "dx" in cursor
    const moved =
      aimSource === "direct"
        ? aimTime !== this.time
        : Math.hypot(aimX - this.x, aimY - this.y) >= (aimSource === "touch" ? 14 : 10)
    if (this.locked && (stickHeld || moved || directional !== this.directional)) {
      this.released = this.locked
      this.locked = undefined
    }
    camera.updateMatrixWorld()
    const radius = Math.max(32, Math.min(64, Math.min(innerWidth, innerHeight) * 0.075))
    const offset = (enemy: Enemy) => {
      const p = center(this.point, enemy).project(camera)
      if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1) return Infinity
      if (directional) {
        // A released stick specifies a bearing, not a point on the ground.
        const delta = Math.atan2(enemy.x - car.x, car.z - enemy.z) - car.azimuth
        return Math.acos(Math.cos(delta)) / 0.1
      }
      const x = (p.x * innerWidth) / 2 - (cursor ? cursor.x - innerWidth / 2 : 0)
      const y = (-p.y * innerHeight) / 2 - (cursor ? cursor.y - innerHeight / 2 : 0)
      return Math.hypot(x, y) / radius
    }
    if (this.released && (!enemies.includes(this.released) || offset(this.released) > 1)) {
      this.released = undefined
    }
    if (
      this.locked &&
      (!enemies.includes(this.locked) ||
        !eligible(car, this.locked, overhead) ||
        (overhead && !Number.isFinite(offset(this.locked))))
    ) {
      this.locked = undefined
    }
    if (!this.locked) {
      // Wait for a pause in manual motion so a sweep across a crowd never grabs a target.
      if (stickHeld || now - aimTime < 80) return
      let best = 1
      for (const enemy of enemies) {
        if (enemy === this.released || !eligible(car, enemy, overhead)) continue
        const score = offset(enemy)
        if (score > best) continue
        this.locked = enemy
        best = score
      }
      if (!this.locked) return
      this.x = aimX
      this.y = aimY
      this.time = aimTime
      this.directional = directional
    }
    return center(this.point, this.locked)
  }
}
