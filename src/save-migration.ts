import { footprint } from "./footprint"
import { clear, type Position } from "./game"
import { bridgeNorth, bridgeSouth, hallSteps, monumentZ } from "./terrain"

// Freeze the v1 collision rules. In particular, a pose inside the old monument
// must not become a valid checkpoint just because the monument moved.
export function legacyClear(x: number, z: number, heading: number) {
  const side = Math.abs(x)
  if (side > 94.5 || z < -94.4 || z > 126 || (z < -70.6 && side > 30)) return false
  const body = footprint(heading)
  if (z - body.halfZ < -79.5) {
    return [0, 13, 26].some(
      (center) => Math.abs(side - center) + body.halfX <= (center === 0 ? 4.95 : 3.1),
    )
  }
  if (side + body.halfX > 94.5) return false
  if (side + body.halfX > 85.5 && Math.abs(z - 33) + body.halfZ > 46) return false
  return !body.touches(-x, 85 - z, 6, 6 * 0.77)
}

// Interpolate between landmarks, keeping metre offsets beyond the outer pair.
function project(value: number, anchors: readonly [number, number][]) {
  let [from, to] = anchors[0]
  if (value <= from) return value + (to - from)
  for (let i = 1; i < anchors.length; i++) {
    const [end, target] = anchors[i]
    if (value < end) {
      if (from === to && end === target) return value
      return to + ((value - from) * (target - to)) / (end - from)
    }
    from = end
    to = target
  }
  return value + (to - from)
}

const across: [number, number][] = [
  [46, 46], // garden lamps
  [70, 156], // side roads
  [85.5, hallSteps.start],
]
const axis: [number, number][] = [
  [-115, -161], // gatehouse
  [-103, -141],
  [-98, bridgeNorth],
  [-79.5, bridgeSouth],
  [44, 44], // spawn, gardens and flag platform stay in place
  [75, monumentZ - 10],
  [95, monumentZ + 10],
  [142, 470], // memorial hall
]
const halls: [number, number][] = [
  [-79.5, bridgeSouth],
  [-13, hallSteps.z - hallSteps.length / 2],
  [79, hallSteps.z + hallSteps.length / 2],
  [142, 470],
]

// Mutate only the coordinates of a parsed v1 record. Blend the two north-south
// profiles across the square so neighbouring positions stay together.
export function migratePoint(point: Position) {
  const side = Math.abs(point.x)
  const z = project(point.z, axis)
  const weight = Math.max(0, Math.min(1, (side - 46) / (85.5 - 46)))
  point.x = Math.sign(point.x) * project(side, across)
  point.z = point.z <= -79.5 ? z : z + weight * (project(point.z, halls) - z)
}

// Only standing objects need a clear footprint. Never snap a flying round,
// skill warning or book impact to the nearest road, even over water.
export function migrateGround(point: Position, heading = 0) {
  migratePoint(point)
  if (clear(point.x, point.z, heading)) return true
  // A rotated body can straddle a new edge. Search locally, never respawn.
  for (let radius = 1; radius <= 12; radius++) {
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8
      const x = point.x + radius * Math.cos(angle)
      const z = point.z + radius * Math.sin(angle)
      if (!clear(x, z, heading)) continue
      point.x = x
      point.z = z
      return true
    }
  }
  return false
}
