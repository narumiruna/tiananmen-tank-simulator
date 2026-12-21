import * as T from "three"
import landscape from "./beijing-landscape.json" with { type: "json" }
import { onStreet, roads } from "./city"
import { facadeMaterial } from "./facades"
import type { Position } from "./game"

const span = 192
const radius = 2
function key(x: number, z: number) {
  return x + 64 * z
}

// OSM provides the street alignments, not the detailed facades. Infill stays behind
// both curbs at corners and out of the authored square and landmark footprints.
export function frontage() {
  const sectors = new Map<number, T.Matrix4[]>()
  const pose = new T.Object3D()
  let seed = 27
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function add(x: number, z: number, w: number, h: number, d: number, angle: number) {
    const id = key(Math.floor(x / span), Math.floor(z / span))
    const instances = sectors.get(id) ?? []
    pose.position.set(x, h / 2, z)
    pose.rotation.y = angle
    pose.scale.set(w, h, d)
    pose.updateMatrix()
    instances.push(pose.matrix.clone())
    sectors.set(id, instances)
  }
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
          const h = alley ? 7 + random() * 5 : 13 + random() * (road.width > 40 ? 38 : 22)
          const offset = side * (road.width / 2 + d / 2 + 2 + 2.5 * random())
          const px = x + dx * along - dz * offset
          const pz = z + dz * along + dx * offset
          if (Math.abs(px) < 246 && pz < 808) continue
          if (Math.abs(px) < 468 && pz > 68 && pz < 448) continue
          let overlaps = false
          for (const u of [-w / 2, 0, w / 2]) {
            for (const v of [-d / 2, 0, d / 2]) {
              if (onStreet(px + dx * u - dz * v, pz + dz * u + dx * v)) overlaps = true
            }
          }
          if (overlaps) continue
          add(px, pz, w, h, d, -Math.atan2(dz, dx))
        }
      }
    }
  }
  // OSM provides these background footprints, not their heights.
  for (const [x, z, w, d] of landscape.buildings) add(x, z, w, 12 + Math.min(w, d) * random(), d, 0)
  return sectors
}

// Compact road furniture into reusable batches. One extra cell covers the full
// length of a lane stripe whose centre lies just outside the visible districts.
export function nearbyInstances(
  batch: T.InstancedMesh,
  transforms: T.Matrix4[],
  colors?: number[],
) {
  const tint = new T.Color()
  let last = Number.NaN
  return ({ x, z }: Position) => {
    const cx = Math.floor(x / span)
    const cz = Math.floor(z / span)
    const center = key(cx, cz)
    if (center === last) return
    last = center
    let count = 0
    for (let i = 0; i < transforms.length; i++) {
      const matrix = transforms[i]
      const m = matrix.elements
      if (
        Math.abs(Math.floor(m[12] / span) - cx) > radius + 1 ||
        Math.abs(Math.floor(m[14] / span) - cz) > radius + 1
      )
        continue
      batch.setMatrixAt(count, matrix)
      if (colors) batch.setColorAt(count, tint.setHex(colors[i]))
      count++
    }
    batch.count = count
    batch.visible = !!count
    batch.boundingSphere = null
    for (const attribute of [batch.instanceMatrix, batch.instanceColor]) {
      if (!attribute || !count) continue
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, count * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }
}

// Only the matrices near the player get GL buffers. The extra ring preloads both
// directions of travel and a saved pose can jump straight to any district.
export function createDistricts(parent: T.Group, material = facadeMaterial()) {
  const sectors = frontage()
  const cube = new T.BoxGeometry()
  const active = new Map<number, T.InstancedMesh>()
  let last = Number.NaN
  return (car: Position, overhead: boolean) => {
    const cx = Math.floor(car.x / span)
    const cz = Math.floor(car.z / span)
    const center = key(cx, cz)
    if (last !== center) {
      last = center
      const keep = new Set<number>()
      for (let i = cx - radius; i <= cx + radius; i++) {
        for (let j = cz - radius; j <= cz + radius; j++) {
          const id = key(i, j)
          keep.add(id)
          const transforms = sectors.get(id)
          if (active.has(id) || !transforms) continue
          const batch = new T.InstancedMesh(cube, material, transforms.length)
          batch.name = `District ${i},${j}`
          batch.userData.facade = true
          transforms.forEach((matrix, k) => {
            batch.setMatrixAt(k, matrix)
          })
          batch.castShadow = true
          active.set(id, batch)
          parent.add(batch)
        }
      }
      for (const [id, batch] of active) {
        if (keep.has(id)) continue
        batch.removeFromParent()
        batch.dispose()
        active.delete(id)
      }
    }
    // Only shorten the visible walls. Ray tests still use the full building.
    material.uniforms.cutaway.value = overhead
  }
}
