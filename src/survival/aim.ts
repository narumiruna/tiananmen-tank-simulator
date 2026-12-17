import type { Position, Simulation } from "../game"
import { monumentCore, monumentZ } from "../terrain"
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

export function aimAtNearest(
  car: Simulation,
  enemies: readonly Enemy[],
  overhead: boolean,
  tracked?: Enemy,
) {
  let target: Enemy | undefined
  let nearest = Infinity
  for (const enemy of enemies) {
    const squared = (enemy.x - car.x) ** 2 + (enemy.z - car.z) ** 2
    // In chase view a near tie should not swing the camera between two enemies.
    const score = enemy === tracked ? squared * 0.9 ** 2 : squared
    if (enemy.hp <= 0 || !squared || score >= nearest) continue
    if (overhead && squared > (shotSpeed * shotLifetime + size(enemy)) ** 2) continue
    if (crossesMonument(car, enemy)) continue
    target = enemy
    nearest = score
  }
  if (target) car.azimuth = Math.atan2(target.x - car.x, car.z - target.z)
  return target
}
