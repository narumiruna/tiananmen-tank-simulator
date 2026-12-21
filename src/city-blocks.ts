import landscape from "./beijing-landscape.json" with { type: "json" }
import { onStreet, roads } from "./city"

// Simulation and rendering must agree on the position of a corner even when
// the district isn't loaded. A pavement setback is not a solid wall.
export type Block = {
  x: number
  z: number
  w: number
  h: number
  d: number
  angle: number
}

function layout() {
  const blocks: Block[] = []
  let seed = 27
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function add(x: number, z: number, w: number, h: number, d: number, angle: number) {
    blocks.push({ x, z, w, h, d, angle })
  }
  // Match the facade shader's shop, cornice and storey heights. The 1980s
  // planning bands constrain the skyline, not individual surveyed buildings.
  const height = (floors: number) => 4.6 + 3.45 * floors
  for (const road of roads) {
    const alley = road.width < 20
    for (let i = 1; i < road.points.length; i++) {
      const [x, z] = road.points[i - 1]
      const [ex, ez] = road.points[i]
      const length = Math.hypot(ex - x, ez - z)
      const dx = (ex - x) / length
      const dz = (ez - z) / length
      const count = Math.round(length / (alley ? 19 : 34))
      for (const side of [-1, 1]) {
        for (let j = 0; j < count; j++) {
          const along = ((j + 0.5) * length) / count
          const w = length / count - 0.6 - random() * 1.8
          const d = (alley ? 10 : 19) + random() * 6
          const floors = alley
            ? Math.floor(2 * random())
            : 2 + Math.floor(random() * (road.width > 40 ? 9 : 6))
          const h = height(floors)
          const offset = side * (road.width / 2 + d / 2 + 2 + 2.5 * random())
          const px = x + dx * along - dz * offset
          const pz = z + dz * along + dx * offset
          if (Math.abs(px) < 246 && pz < 808) continue
          if (Math.abs(px) < 468 && pz > 68 && pz < 448) continue
          function crosses(u: number) {
            for (const v of [-d / 2, 0, d / 2]) {
              if (onStreet(px + dx * u - dz * v, pz + dz * u + dx * v)) return true
            }
            return false
          }
          // Trim the end unit at an intersection rather than leaving an entire
          // lot empty where a shopfront would extend into a crossing street.
          let left = -w / 2
          let right = w / 2
          while (right - left > 10 && crosses(left)) left += 1
          while (right - left > 10 && crosses(right)) right -= 1
          const center = (left + right) / 2
          if (right - left <= 10 || crosses(center)) continue
          add(px + center * dx, pz + center * dz, right - left, h, d, -Math.atan2(dz, dx))
        }
      }
    }
  }
  // OSM provides these background footprints, not their heights.
  for (const [x, z, w, d] of landscape.buildings) {
    const levels = Math.min(10, Math.ceil(Math.min(w, d) / 4))
    add(x, z, w, height(Math.ceil(levels * random())), d, 0)
  }
  return blocks
}

export const cityBlocks = layout()
