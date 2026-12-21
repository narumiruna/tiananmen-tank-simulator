import network from "./beijing.json" with { type: "json" }
import { qianmenSite } from "./terrain"

export const cityBounds = { west: -2100, east: 1860, north: -470, south: 935 }
export const roads = network as { name: string; width: number; points: [number, number][] }[]

// A street is the union of its segments with round joins. Keep the spatial index independent
// of Three.js so travel, sight lines and spawning still work in unloaded districts.
const bucket = 64
function key(x: number, z: number) {
  return Math.floor(x / bucket) + Math.floor(z / bucket) * 128
}
type Segment = { x: number; z: number; dx: number; dz: number; length2: number; radius: number }
const streets = new Map<number, Segment[]>()
for (const { width, points } of roads) {
  const radius = width / 2
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1]
    const [endX, endZ] = points[i]
    const dx = endX - x
    const dz = endZ - z
    const length2 = dx * dx + dz * dz
    if (!length2) continue
    const segment = { x, z, dx, dz, length2, radius }
    for (
      let row = Math.min(z, endZ) - radius;
      row <= Math.max(z, endZ) + radius + bucket;
      row += bucket
    ) {
      for (
        let col = Math.min(x, endX) - radius;
        col <= Math.max(x, endX) + radius + bucket;
        col += bucket
      ) {
        const id = key(col, row)
        const list = streets.get(id)
        if (list) list.push(segment)
        else streets.set(id, [segment])
      }
    }
  }
}

export function onStreet(x: number, z: number, padding = 0) {
  const nearby = streets.get(key(x, z))
  if (!nearby) return false
  for (const s of nearby) {
    const ax = x - s.x
    const az = z - s.z
    const t = Math.max(0, Math.min(1, (ax * s.dx + az * s.dz) / s.length2))
    const r = s.radius - padding
    if (r > 0 && (ax - t * s.dx) ** 2 + (az - t * s.dz) ** 2 <= r * r) return true
  }
  return false
}

export function cityClear(x: number, z: number, padding: number) {
  const { west, east, north, south } = cityBounds
  if (!(x >= west && x <= east && z >= north && z <= south)) return false
  const side = Math.abs(x) + padding
  if (side <= 235 && z >= -70.6 && z <= 784) {
    if (side > 226 && Math.abs(z - 255) + padding > 75) return onStreet(x, z, padding)
    if (Math.abs(x) < 53 + padding && z > 470 - padding && z < 591 + padding) return false
    if (
      Math.abs(x) < qianmenSite.width / 2 + padding &&
      Math.abs(z - qianmenSite.z) < qianmenSite.length / 2 + padding
    )
      return false
    return true
  }
  return onStreet(x, z, padding)
}
