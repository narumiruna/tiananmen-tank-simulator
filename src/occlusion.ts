import { cityClear } from "./city"
import type { Position } from "./game"
import { bridgeNorth, monumentCore, monumentZ } from "./terrain"

// The riverbank sector in game.clear restricts the hull to the approach and
// five decks. Shells and the camera can still pass over the water.
export function overRiver(x: number, z: number) {
  return z >= bridgeNorth && z <= -70.6 && Math.abs(x) < 200
}

export function openAir(x: number, z: number) {
  return overRiver(x, z) || cityClear(x, z, 0)
}

// Both ends can be on open streets with a corner between them. Sample the
// entire segment, including the short strides of an in-flight shell.
export function streetClear(from: Position, x: number, z: number) {
  const dx = x - from.x
  const dz = z - from.z
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.125))
  for (let i = 0; i <= steps; i++) {
    if (!openAir(from.x + (dx * i) / steps, from.z + (dz * i) / steps)) return false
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
