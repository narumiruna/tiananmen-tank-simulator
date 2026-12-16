import * as T from "three"
import { type Simulation, trackHalfLength, trackHalfWidth, trackOffset } from "./game"
import { gardenBed, gardens, gardenZ } from "./terrain"

const width = gardenBed.width - gardenBed.edge * 2
const length = gardenBed.length - gardenBed.edge * 2
const cols = Math.ceil(width / 0.13)
const rows = Math.ceil(length / 0.13)
const reach = Math.hypot(trackHalfLength, trackOffset + trackHalfWidth + 0.2)

// Only the visible soil moves. The driving surface stays level across overlapping ruts.
export function createGardenSoil(scenery: T.Group, earth: T.Texture) {
  earth.wrapS = earth.wrapT = T.RepeatWrapping
  earth.repeat.set(width / 3, length / 3)
  const material = new T.MeshStandardMaterial({
    map: earth,
    bumpMap: earth,
    bumpScale: 0.035,
    vertexColors: true,
    flatShading: true,
  })
  const beds = gardens.map((x) => {
    const grid = new T.PlaneGeometry(width, length, cols, rows).rotateX(-Math.PI / 2)
    const pos = grid.getAttribute("position") as T.BufferAttribute
    // Tuck the perimeter into the solid base, including where a rut meets the curb.
    for (let i = 0; i < pos.count; i++) {
      const edge =
        i <= cols || i >= rows * (cols + 1) || i % (cols + 1) === 0 || i % (cols + 1) === cols
      pos.setY(i, edge ? -gardenBed.topsoil : 0)
    }
    const color = new T.Float32BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3)
    grid.setAttribute("color", color)
    const mesh = new T.Mesh(grid, material)
    mesh.position.set(x, gardenBed.soil, gardenZ)
    mesh.receiveShadow = true
    scenery.add(mesh)
    return { x, pos, color, original: pos.array.slice() }
  })
  return {
    reset() {
      for (const { pos, color, original } of beds) {
        pos.array.set(original)
        color.array.fill(1)
        for (const attribute of [pos, color]) {
          // Restoring a pose may add a local patch before the next render.
          attribute.clearUpdateRanges()
          attribute.addUpdateRange(0, attribute.array.length)
          attribute.needsUpdate = true
        }
      }
    },
    update(car: Simulation) {
      const z = car.z - gardenZ
      if (Math.abs(z) > length / 2 + reach) return
      for (const bed of beds) {
        const x = car.x - bed.x
        if (Math.abs(x) > width / 2 + reach) continue
        const { pos, color } = bed
        const c = Math.cos(car.heading)
        const s = Math.sin(car.heading)
        const start = Math.max(0, Math.floor(((z - reach) / length + 0.5) * rows))
        const end = Math.min(rows, Math.ceil(((z + reach) / length + 0.5) * rows))
        let changed = false
        for (let i = start * (cols + 1); i < (end + 1) * (cols + 1); i++) {
          const dx = pos.getX(i) - x
          const dz = pos.getZ(i) - z
          if (Math.abs(dx * s - dz * c) > trackHalfLength) continue
          const d = Math.abs(Math.abs(dx * c + dz * s) - trackOffset)
          if (d > trackHalfWidth + 0.16) continue
          const previous = pos.getY(i)
          const inTrack = d <= trackHalfWidth
          // A later pass can flatten a ridge, but never fill an existing groove.
          if (previous < -0.01 || (!inTrack && previous > 0.01)) continue
          const grain = Math.sin(i * 57.47)
          const shade = inTrack ? 0.46 + grain * 0.1 : 0.86 + grain * 0.18
          pos.setY(i, inTrack ? -0.061 + grain * 0.009 : 0.042 + grain * 0.027)
          color.setXYZ(i, shade, shade, shade)
          changed = true
        }
        if (changed) {
          const stride = (cols + 1) * 3
          for (const attribute of [pos, color]) {
            attribute.addUpdateRange(start * stride, (end - start + 1) * stride)
            attribute.needsUpdate = true
          }
        }
      }
    },
  }
}
