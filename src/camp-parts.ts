import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { tint } from "./tint"

type Point = [number, number, number]

// Each prop shares a single vertex-coloured geometry across all its instances.
export function parts() {
  const pieces: T.BufferGeometry[] = []
  function add(geometry: T.BufferGeometry, color: number, printed = false) {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry
    if (!piece.attributes.normal) piece.computeVertexNormals()
    if (!printed) {
      // The last square of the cloth atlas is white for unprinted surfaces.
      const uv = new T.BufferAttribute(new Float32Array(piece.attributes.position.count * 2), 2)
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.875, 0.0625)
      piece.setAttribute("uv", uv)
    }
    pieces.push(tint(piece, color))
  }
  function box(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const geometry = new T.BoxGeometry(w, h, d)
    geometry.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)))
    add(geometry.translate(x, y, z), color)
  }
  function rod(color: number, from: Point, to: Point, radius: number, segments = 6) {
    const start = new T.Vector3(...from)
    const axis = new T.Vector3(...to).sub(start)
    const center = start.addScaledVector(axis, 0.5)
    const shape = new T.CylinderGeometry(radius, radius, axis.length(), segments)
    shape.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()),
    )
    add(shape.translate(center.x, center.y, center.z), color)
  }
  return { add, box, rod, merge: () => mergeGeometries(pieces) }
}
