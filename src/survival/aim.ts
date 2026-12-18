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

function squaredDistance(car: Position, enemy: Enemy) {
  return (enemy.x - car.x) ** 2 + (enemy.z - car.z) ** 2
}

export function canAimAt(
  car: Position,
  enemy: Enemy,
  overhead: boolean,
  squared = squaredDistance(car, enemy),
) {
  if (enemy.hp <= 0 || !squared) return false
  if (overhead && squared > (shotSpeed * shotLifetime + size(enemy)) ** 2) return false
  return !crossesMonument(car, enemy)
}

export function bearing(car: Position, enemy: Enemy) {
  return Math.atan2(enemy.x - car.x, car.z - enemy.z)
}

export function adjacentTarget(
  car: Position,
  enemies: readonly Enemy[],
  overhead: boolean,
  current: Enemy,
  direction: -1 | 1,
) {
  // Bearings increase clockwise. Sort only on a key press, never in the frame loop.
  const targets = enemies.filter((enemy) => canAimAt(car, enemy, overhead))
  if (targets.length < 2) return
  targets.sort((a, b) => bearing(car, a) - bearing(car, b))
  const index = targets.indexOf(current)
  if (index < 0) return
  return targets[(index + direction + targets.length) % targets.length]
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
    const squared = squaredDistance(car, enemy)
    // In chase view a near tie should not swing the camera between two enemies.
    const score = !overhead && enemy === tracked ? squared * 0.9 ** 2 : squared
    if (score >= nearest || !canAimAt(car, enemy, overhead, squared)) continue
    target = enemy
    nearest = score
  }
  if (target) car.azimuth = bearing(car, target)
  return target
}
