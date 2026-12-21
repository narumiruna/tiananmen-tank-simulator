import { cityBlocks } from "./city-blocks"
import type { Position } from "./game"
import { bridgeNorth, hallSteps, halls, monumentCore, monumentZ, qianmenSite } from "./terrain"

// The riverbank sector in game.clear restricts the hull to the approach and
// five decks. Shells and the camera can still pass over the water.
export function overRiver(x: number, z: number) {
  return z >= bridgeNorth && z <= -70.6 && Math.abs(x) < 200
}

const cell = 64
type Wall = Position & { w: number; d: number; cos: number; sin: number }
const walls = new Map<number, Wall[]>()
function block(x: number, z: number, width: number, depth: number, angle = 0) {
  const w = width / 2
  const d = depth / 2
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const wall = { x, z, w, d, cos, sin }
  const reachX = w * Math.abs(cos) + d * Math.abs(sin)
  const reachZ = w * Math.abs(sin) + d * Math.abs(cos)
  for (let i = Math.floor((x - reachX) / cell); i <= Math.floor((x + reachX) / cell); i++) {
    for (let j = Math.floor((z - reachZ) / cell); j <= Math.floor((z + reachZ) / cell); j++) {
      const key = i + 128 * j
      const list = walls.get(key) ?? []
      list.push(wall)
      walls.set(key, list)
    }
  }
}
for (const { x, z, w, d, angle } of cityBlocks) block(x, z, w, d, angle)
for (const { side, width, length } of halls) {
  block(side * (hallSteps.start + hallSteps.depth + width / 2), hallSteps.z, width, length)
}
block(0, 530.5, 106, 121)
block(0, qianmenSite.z, qianmenSite.width, qianmenSite.length)
block(0, -161, 112, 40)

// Test a finite segment against each nearby oriented rectangle. The two axes of
// the wall and the normal to the segment are the three possible separating axes.
export function streetClear(from: Position, x: number, z: number) {
  const dx = (x - from.x) / 2
  const dz = (z - from.z) / 2
  const mx = from.x + dx
  const mz = from.z + dz
  const minX = Math.floor(Math.min(from.x, x) / cell)
  const maxX = Math.floor(Math.max(from.x, x) / cell)
  const minZ = Math.floor(Math.min(from.z, z) / cell)
  const maxZ = Math.floor(Math.max(from.z, z) / cell)
  for (let i = minX; i <= maxX; i++) {
    for (let j = minZ; j <= maxZ; j++) {
      const nearby = walls.get(i + 128 * j)
      if (!nearby) continue
      for (const wall of nearby) {
        const { cos, sin, w, d } = wall
        const ax = mx - wall.x
        const az = mz - wall.z
        const u = dx * cos - dz * sin
        const v = dx * sin + dz * cos
        if (
          Math.abs(ax * cos - az * sin) <= w + Math.abs(u) &&
          Math.abs(ax * sin + az * cos) <= d + Math.abs(v) &&
          Math.abs(ax * dz - az * dx) <= w * Math.abs(v) + d * Math.abs(u)
        )
          return false
      }
    }
  }
  return true
}

export function clearShot(from: Position, x: number, z: number) {
  // Test the solid core, not the wider steps or pathfinding clearance.
  const w = monumentCore.width / 2
  const d = monumentCore.length / 2
  if (
    Math.min(from.x, x) <= w &&
    Math.max(from.x, x) >= -w &&
    Math.min(from.z, z) <= monumentZ + d &&
    Math.max(from.z, z) >= monumentZ - d
  ) {
    const dx = x - from.x
    const dz = z - from.z
    if (Math.abs(from.x * dz - (from.z - monumentZ) * dx) <= w * Math.abs(dz) + d * Math.abs(dx))
      return false
  }
  return streetClear(from, x, z)
}
