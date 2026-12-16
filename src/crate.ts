import * as T from "three"
import type { Position } from "./game"

// The cut is antisymmetric so rotating a copy half a turn closes the seam.
const cut = [0, 0.14, -0.2, 0.2, -0.14, 0]
const splinter = Math.max(...cut)
const halves = [
  new T.Matrix4().makeScale(0.5, 1, 1).setPosition(-0.25, 0, 0),
  new T.Matrix4().makeScale(-0.5, -1, 1).setPosition(0.25, 0, 0),
]

export function crateBoards(wood: T.Texture, rest: T.Matrix4[]) {
  const geometry = new T.BoxGeometry(1, 1, 1, 1, cut.length - 1, 1)
  const { position, uv, normal } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    if (position.getX(i) < 0) continue
    const offset = cut[Math.round((position.getY(i) + 0.5) * (cut.length - 1))]
    position.setX(i, 0.5 + offset)
    // Keep the wood grain straight up to the torn edge.
    const u = (1 + offset) / (1 + splinter)
    if (normal.getZ(i)) uv.setX(i, normal.getZ(i) > 0 ? u : 1 - u)
  }
  geometry.computeVertexNormals()
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshStandardMaterial({ map: wood, roughness: 0.94 }),
    rest.length * 2,
  )
  const shade = new T.Color()
  for (let i = 0; i < rest.length; i++) {
    shade.setScalar(0.81 + 0.19 * Math.sin(i * 23))
    mesh.setColorAt(i * 2, shade)
    mesh.setColorAt(i * 2 + 1, shade)
  }
  const pose = new T.Object3D()
  const landing = new T.Quaternion()
  const spin = new T.Euler(0, 0, 0, "YXZ")

  function join(matrix: T.Matrix4, board: number) {
    for (let h = 0; h < 2; h++) {
      mesh.setMatrixAt(board * 2 + h, pose.matrix.multiplyMatrices(matrix, halves[h]))
    }
  }

  function press(
    { start, end }: { start: number; end: number },
    center: Position,
    { heading, time }: { heading: number; time: number },
  ) {
    const c = Math.cos(heading)
    const s = Math.sin(heading)
    for (let id = start * 2; id < end * 2; id++) {
      pose.matrix.multiplyMatrices(rest[Math.floor(id / 2)], halves[id % 2])
      const m = pose.matrix.elements
      const x = m[12] - center.x
      const z = m[14] - center.z
      // Sweep the break across the crate from the leading edge, top boards first.
      const age = time - Math.max(0, (x * s - z * c + 0.56) * 0.12 + (1.2 - m[13]) * 0.025)
      if (age <= 0) continue
      pose.matrix.decompose(pose.position, pose.quaternion, pose.scale)
      const loose = id % 5 === 0 && m[13] > 0.45
      const scatter = Math.sin(id * 54)
      const t = Math.min(1, age / (loose ? 0.52 : 0.28))
      const slide = 1 - (1 - t) ** 2
      const side = Math.sign(x * c + z * s) * (loose ? 0.85 : 0.17) * (1 + 0.45 * scatter)
      const ahead = 0.26 + (loose ? 0.48 : 0.14) * Math.cos(id * 23)
      pose.position.x += slide * (side * c + ahead * s)
      pose.position.z += slide * (side * s - ahead * c)

      const drop = loose ? t * t : T.MathUtils.smoothstep(age, 0, 0.2)
      const yaw = Math.atan2(-m[2], m[0]) + scatter * (loose ? 3 : 0.7)
      spin.set(-Math.PI / 2, yaw, 0)
      pose.quaternion.slerp(landing.setFromEuler(spin), loose ? t : drop)
      pose.position.y *= 1 - drop
      if (loose) pose.position.y += 1.2 * t * (1 - t)
      pose.updateMatrix()
      // Include the longest splinter in the vertical extent. Stagger the resting heights.
      const extent = (0.5 + splinter) * Math.abs(m[1]) + 0.5 * (Math.abs(m[5]) + Math.abs(m[9]))
      m[13] = Math.max(m[13], extent + 0.004 * (1 + scatter))
      mesh.setMatrixAt(id, pose.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, join, press }
}
