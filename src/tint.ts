import * as T from "three"

// Bake the color into each part before merging the geometry into one draw.
export function tint(geometry: T.BufferGeometry, color: number) {
  const c = new T.Color(color)
  const colors = new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3)
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b)
  return geometry.setAttribute("color", colors)
}
