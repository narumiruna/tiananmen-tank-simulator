import * as T from "three"
import { type WheelFace, wheelSize } from "./design"
import { origin, sheetSize } from "./wrap"

function around(point: T.Vector3) {
  return 0.5 - Math.atan2(point.x, point.y) / (2 * Math.PI)
}

// Split triangles at hard edges and the cylindrical seam. A negative U excludes
// the whole triangle from both the shader and the studio's nearest-hit test.
export function partGeometry(source: T.BufferGeometry, face: WheelFace | "barrel") {
  const geometry = source.index ? source.toNonIndexed() : source.clone()
  const p = geometry.getAttribute("position")
  const uv = new T.BufferAttribute(new Float32Array(p.count * 2).fill(-1), 2)
  const a = new T.Vector3()
  const b = new T.Vector3()
  const c = new T.Vector3()
  const normal = new T.Vector3()
  const points = [a, b, c]
  const offset = origin(face)
  const side = face.startsWith("wheelL") ? -1 : 1
  const [width, height] = sheetSize.wheels
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    T.Triangle.getNormal(a, b, c, normal)
    if (face === "barrel") {
      // The barrel points down -Z. Only outward-facing walls, not end caps.
      if (a.x * normal.x + a.y * normal.y < 0.01) continue
      const start = around(a)
      for (const [j, point] of points.entries()) {
        const y = around(point)
        // Interpolate through the underside seam, not across the entire image.
        uv.setXY(i + j, (point.z + 3.653) / 3.723, y + Math.round(start - y))
      }
    } else {
      // Project along the axle. Flip the right side so text reads normally.
      if (side * a.x <= 0 || side * normal.x < 0.01) continue
      for (const [j, point] of points.entries()) {
        const x = (0.5 - (side * point.z) / 0.908) * wheelSize
        const y = (0.5 - point.y / 0.908) * wheelSize
        uv.setXY(i + j, (offset.x + x) / width, (offset.y + y) / height)
      }
    }
  }
  return geometry.setAttribute("uv1", uv)
}
