import * as T from "three"
import type { Dent } from "./bus-contact"

// The window panes, trim and bodywork need the same fold lines. Subdividing
// each triangle at its own midpoint makes the layers cut through one another.
function strips(face: T.Vector3[], axis: "x" | "y" | "z", step: number) {
  const values = face.map((p) => p[axis])
  const end = Math.max(...values) - 0.00001
  const start = Math.floor(Math.min(...values) / step) + 1
  const pieces: T.Vector3[][] = []
  for (let cut = start * step; cut < end; cut += step) {
    const left: T.Vector3[] = []
    const right: T.Vector3[] = []
    let prev = face[face.length - 1]
    for (const point of face) {
      if ((prev[axis] - cut) * (point[axis] - cut) < 0) {
        const seam = prev.clone().lerp(point, (cut - prev[axis]) / (point[axis] - prev[axis]))
        left.push(seam)
        right.push(seam)
      }
      if (point[axis] <= cut) left.push(point)
      if (point[axis] >= cut) right.push(point)
      prev = point
    }
    if (left.length >= 3) pieces.push(left)
    face = right
  }
  pieces.push(face)
  return pieces
}

// Each source triangle is solid-coloured. Only struck coaches need this skin.
function panelSkin(source: T.BufferGeometry) {
  const { position, color } = source.attributes
  const vertices: number[] = []
  const colors: number[] = []
  for (let i = 0; i < position.count; i += 3) {
    const triangle = [0, 1, 2].map((j) => new T.Vector3().fromBufferAttribute(position, i + j))
    const faces = strips(triangle, "x", 0.32)
      .flatMap((face) => strips(face, "z", 0.42))
      .flatMap((face) => strips(face, "y", 0.7))
    for (const face of faces) {
      for (let j = 2; j < face.length; j++) {
        for (const v of [face[0], face[j - 1], face[j]]) {
          vertices.push(v.x, v.y, v.z)
          colors.push(color.getX(i), color.getY(i), color.getZ(i))
        }
      }
    }
  }
  const skin = new T.BufferGeometry()
  skin.setAttribute("position", new T.Float32BufferAttribute(vertices, 3))
  skin.setAttribute("color", new T.Float32BufferAttribute(colors, 3))
  return skin
}

const material = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.8,
  metalness: 0.13,
})

export function damagedBus(source: T.BufferGeometry, index: number) {
  const geometry = panelSkin(source)
  const panel = new T.Mesh(geometry, material)
  panel.name = "Damaged bus"
  panel.userData.propIndex = index
  panel.castShadow = panel.receiveShadow = true
  const { position, color } = geometry.attributes
  const rest = position.clone()
  const paint = color.clone()
  const offset = new Float32Array(position.count * 3)
  let last: Dent | undefined
  let depth = -1

  function dent(hit: Dent, progress: number) {
    if (hit !== last) {
      // A second collision starts from the previous, permanently bent shell.
      last = hit
      depth = -1
      rest.copyArray(position.array)
      paint.copyArray(color.array)
      for (let i = 0; i < rest.count; i++) {
        const x = rest.getX(i) - hit.x
        const z = rest.getZ(i) - hit.z
        const y = rest.getY(i)
        const lateral = x * hit.nz - z * hit.nx
        const inward = x * hit.nx + z * hit.nz
        const width = hit.nz ? 2.65 : 1.95
        const falloff = 1 - T.MathUtils.smoothstep(Math.abs(lateral), 0.46, width)
        const through = 1 - T.MathUtils.smoothstep(inward, 0.25, hit.nz ? 2.42 : 3.1)
        // Leave the tyres on the road. Crush the waist rail most and pull
        // the roof down only where the pillars have lost their support.
        const load = falloff * through * T.MathUtils.smoothstep(y, 0.3, 1.1)
        const buckle = 0.83 - 0.22 * T.MathUtils.smoothstep(y, 1.1, 1.4)
        const fold = Math.sin(lateral * 5) * 0.091
        offset[3 * i] = hit.nx * load * (buckle + fold)
        offset[3 * i + 1] = -load * Math.min(y / 1.4, 1) * (0.49 + 0.115 * Math.cos(lateral * 4))
        offset[3 * i + 2] = hit.nz * load * (buckle + fold)
      }
    }
    const amount = hit.depth * progress
    if (amount === depth) return
    depth = amount
    for (let i = 0; i < position.count; i++) {
      const dx = offset[3 * i] * amount
      const dy = offset[3 * i + 1] * amount
      const dz = offset[3 * i + 2] * amount
      position.setXYZ(i, rest.getX(i) + dx, rest.getY(i) + dy, rest.getZ(i) + dz)
      const shade = 1 - 0.57 * (Math.abs(dx) + Math.abs(dz))
      color.setXYZ(i, shade * paint.getX(i), shade * paint.getY(i), shade * paint.getZ(i))
    }
    position.needsUpdate = color.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  }
  return { panel, dent }
}
