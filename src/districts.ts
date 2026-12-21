import * as T from "three"
import { cityBlocks } from "./city-blocks"
import { facadeMaterial } from "./facades"
import type { Position } from "./game"
import { CursorRay } from "./surfaces"

const span = 192
const radius = 2
function key(x: number, z: number) {
  return x + 64 * z
}

export function frontage() {
  const sectors = new Map<number, T.Matrix4[]>()
  const pose = new T.Object3D()
  for (const { x, z, w, h, d, angle } of cityBlocks) {
    const id = key(Math.floor(x / span), Math.floor(z / span))
    const instances = sectors.get(id) ?? []
    pose.position.set(x, h / 2, z)
    pose.rotation.y = angle
    pose.scale.set(w, h, d)
    pose.updateMatrix()
    instances.push(pose.matrix.clone())
    sectors.set(id, instances)
  }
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

// Keep a CPU-only copy of the 1.2 m cutaway for cursor picks. A regular ray or
// shell still sees the complete building, even with the overhead camera.
class District extends T.InstancedMesh<T.BoxGeometry, T.ShaderMaterial> {
  private low?: T.InstancedMesh
  override raycast(ray: T.Raycaster, hits: T.Intersection[]) {
    if (!(ray instanceof CursorRay && this.material.uniforms.cutaway.value))
      return super.raycast(ray, hits)
    if (!this.low) {
      this.low = new T.InstancedMesh(this.geometry, this.material, this.count)
      const matrix = new T.Matrix4()
      for (let i = 0; i < this.count; i++) {
        this.getMatrixAt(i, matrix)
        matrix.elements[5] = 1.2
        matrix.elements[13] = 0.6
        this.low.setMatrixAt(i, matrix)
      }
    }
    this.low.matrixWorld.copy(this.matrixWorld)
    const start = hits.length
    this.low.raycast(ray, hits)
    for (let i = start; i < hits.length; i++) hits[i].object = this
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
          const batch = new District(cube, material, transforms.length)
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
    // Keep physical hits on full walls; only the cursor follows the rendered height.
    material.uniforms.cutaway.value = overhead
  }
}
