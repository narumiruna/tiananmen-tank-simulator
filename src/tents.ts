import * as T from "three"
import { parts } from "./camp-parts"

// Height, distance from the centre to a corner (as a fraction of the base),
// and how far the cloth draws in between poles.
const profile = [
  [0, 1, 0.045],
  [0.42, 0.947, 0.085],
  [0.77, 0.856, 0.104],
  [1.08, 0.732, 0.09],
  [1.35, 0.55, 0.067],
  [1.54, 0.302, 0.04],
  [1.6, 0, 0],
]

export function tentGeometry(red: boolean, label = 0): T.BufferGeometry {
  const p = parts()
  const closed = label === 2
  const skirt = closed ? (red ? 0x842d34 : 0x20203e) : red ? 0x983540 : 0x344579
  const canopy = closed ? (red ? 0xc34d39 : 0x31305a) : red ? 0xf27664 : 0x95b9ee
  const trim = closed ? (red ? 0x9e382e : 0x27274b) : red ? 0xb33436 : 0x4364a3
  const seam = red ? 0x632738 : 0x202e53
  const panels = new Map<number, number[]>()
  function patch(color: number, a: T.Vector3, b: T.Vector3, c: T.Vector3, d?: T.Vector3) {
    const vertices = panels.get(color) ?? []
    vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray())
    if (d) vertices.push(...a.toArray(), ...c.toArray(), ...d.toArray())
    panels.set(color, vertices)
  }

  // Work clockwise from the door. Keep the corners taut, with alternating
  // creases in the cloth beside them and a shallow arch over the entrance.
  const walls = [0, 1, 2, 3].map((side) => {
    const angle = (side * Math.PI) / 2
    const sin = Math.sin(angle)
    const cos = Math.cos(angle)
    return profile.map(([height, scale, draw], row) =>
      [-1, -0.79, -0.56, 0, 0.56, 0.79, 1].map((u, column) => {
        const corner = Math.abs(u) === 1
        const fold = Math.abs(u) === 0.79 ? (row % 2 ? 0.44 : 1.25) : 1
        const x = u * scale
        const recess = !closed && side === 0 && column === 3 && row < 3 ? 0.17 : 0
        const z = scale - (corner ? 0 : draw * fold) - recess
        const arch = column === 3 && row === 3 ? 0.055 : 0
        const point = new T.Vector3(
          1.3 * (cos * x + sin * z),
          height + arch,
          1.4 * (cos * z - sin * x),
        )
        // Let the crown lean left without moving the rolled door or number patch.
        if (label === 1 && row > 3) {
          point.y -= (height - 1.08) * (0.23 - 0.14 * point.x)
          point.x -= (height - 1.08) * 0.37
        }
        return point
      }),
    )
  })
  for (const [side, wall] of walls.entries()) {
    for (let i = 0; i < wall.length - 1; i++) {
      const low = wall[i]
      const high = wall[i + 1]
      for (let j = 0; j < 6; j++) {
        const door = side === 0 && i < 3 && (j === 2 || j === 3)
        const outer = j === 0 || j === 5
        const color = door ? (closed ? trim : 0x1b1929) : i < 2 ? skirt : outer ? trim : canopy
        patch(color, low[j], low[j + 1], high[j + 1], i === wall.length - 2 ? undefined : high[j])
      }
    }

    // Raised pole sleeves follow the exact corner profile to the crown.
    const next = walls[(side + 1) % 4]
    const sleeve = wall.map((row, i) => {
      const corner = row[6]
      const left = corner.clone().lerp(row[5], 0.105)
      const right = corner.clone().lerp(next[i][1], 0.105)
      const ridge = corner.clone().multiplyScalar(i === 0 ? 1 : 1.013)
      left.y += 0.004
      right.y += 0.004
      return { left, right, ridge }
    })
    for (let i = 1; i < sleeve.length; i++) {
      const a = sleeve[i - 1]
      const b = sleeve[i]
      patch(seam, a.left, a.ridge, b.ridge, b.left)
      patch(seam, a.ridge, a.right, b.right, b.ridge)
    }
  }

  if (!red) {
    const number = new T.PlaneGeometry()
    const { position, uv } = number.attributes
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i)
      const v = uv.getY(i)
      const at = walls[1][0][3].clone().lerp(walls[1][1][3], 0.03 + 0.94 * v)
      position.setXYZ(i, at.x + 0.005, at.y, (0.5 - u) * 0.63 - 0.04 * v)
      uv.setXY(i, (label + 0.04 + 0.92 * u) / 4, (0.03 + 0.94 * v) / 8)
    }
    number.computeVertexNormals()
    p.add(number, 0xffffff, true)
  }

  for (const [color, vertices] of panels) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3))
    p.add(geometry, color)
  }

  p.box(0x38384a, 0, 0.013, 0, 2.48, 0.024, 2.79)
  // Keep the same cut and seams on both the taut and sagging versions.
  const finish = () => p.merge().scale(2.2 / 2.6, 1.35 / (1.6 * 1.013), 2.3 / 2.8)
  if (closed) return finish()

  p.rod(trim, [-0.59, 1.08, 0.95], [0.59, 1.08, 0.95], 0.078, 8)
  for (const x of [-0.37, 0.37]) {
    p.rod(seam, [x - 0.023, 1.08, 0.95], [x + 0.023, 1.08, 0.95], 0.084, 8)
  }
  p.box(0xbb815b, -0.15, 0.066, 1.179, 0.77, 0.085, 0.39, 0, -0.066)
  p.box(0xf0d7aa, -0.146, 0.088, 1.324, 0.79, 0.062, 0.083, 0, -0.066)
  return finish()
}
