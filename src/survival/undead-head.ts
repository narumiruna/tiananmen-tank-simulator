import * as T from "three"

// Horizontal sections through the mandible, cheekbones, orbits and cranium.
// The frontal portrait is projected only over the facial plane; the temples
// and occiput sample the edge of the skin, not a second copy of the face.
const skull = [
  // v from crown, half width, front to back radius, forward displacement
  [0, 0.001, 0.001, -0.02],
  [0.04, 0.053, 0.074, -0.02],
  [0.11, 0.087, 0.115, -0.016],
  [0.22, 0.105, 0.14, -0.009],
  [0.32, 0.109, 0.144, -0.006],
  [0.365, 0.107, 0.143, -0.005],
  [0.405, 0.105, 0.136, -0.004],
  [0.43, 0.104, 0.134, -0.004],
  [0.47, 0.106, 0.139, -0.002],
  [0.52, 0.108, 0.141, 0],
  [0.565, 0.104, 0.139, 0.002],
  [0.595, 0.1, 0.134, 0.004],
  [0.635, 0.095, 0.131, 0.007],
  [0.69, 0.092, 0.123, 0.015],
  [0.74, 0.089, 0.11, 0.024],
  [0.805, 0.086, 0.092, 0.042],
  [0.86, 0.079, 0.075, 0.058],
  [0.923, 0.064, 0.061, 0.067],
  [0.975, 0.043, 0.039, 0.08],
  [1, 0.001, 0.001, 0.084],
]

export function undeadHead(portrait: boolean, fine: boolean) {
  const positions: number[] = []
  const uv: number[] = []
  const colors: number[] = []
  const index: number[] = []
  const n = fine ? 40 : 12
  const bands = fine ? skull : skull.filter((_, i) => i % 3 === 0 || i === skull.length - 1)
  for (const [v, w, d, forward] of bands) {
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n - Math.PI
      const x = Math.sin(a) * w
      const y = (0.5 - v) * 0.306
      const front = Math.cos(a)
      const cheek = Math.abs(x)
      const side = x < 0 ? -1 : 1
      const eye = 0.425 + side * 0.009
      const hollow = (cx: number, cy: number, wx: number, wy: number) =>
        Math.exp(-(((cheek - cx) / wx) ** 2 + ((v - cy) / wy) ** 2))
      const orbit = hollow(0.046, eye, 0.031, 0.056)
      const socket = hollow(0.046, eye, 0.041, 0.082)
      const mouth = hollow(0, 0.751, 0.042, 0.083)
      const brow = hollow(0.046, 0.351 - cheek * 0.24, 0.057, 0.05)
      const nostril = hollow(0.016, 0.595, 0.009, 0.015)
      const z =
        forward +
        d * front +
        (front < 0
          ? 0
          : 0.014 * brow -
            (0.022 + side * 0.004) * orbit +
            0.015 * hollow(0.068, 0.51, 0.036, 0.053) -
            0.019 * hollow(0.069, 0.655, 0.028, 0.093) +
            0.021 * hollow(0, 0.493, 0.015, 0.102) +
            0.03 * hollow(0, 0.56, 0.021, 0.039) -
            0.012 * nostril -
            0.018 * mouth)
      const jaw = T.MathUtils.smoothstep(v, 0.67, 1)
      positions.push(x + jaw * 0.009, y - side * 0.004 * jaw, z)
      const u = 0.5 + T.MathUtils.clamp(a * 0.402, -0.469, 0.469)
      uv.push(u, 1 - v)
      const ao = front < 0 ? 0.45 : 1 - 0.5 * socket - 0.55 * mouth - 0.7 * nostril
      const value = portrait ? 1.53 : 0.42 - 0.22 * socket - 0.21 * mouth
      colors.push(ao * value, ao * value * 0.96, ao * value * 0.87)
      if (v === 0) continue
      const b = positions.length / 3 - 1
      const c = i === n - 1 ? b - n + 1 : b + 1
      index.push(b, c, b - n, b - n, c, c - n)
    }
  }
  const head = new T.BufferGeometry()
  head.setAttribute("position", new T.Float32BufferAttribute(positions, 3))
  head.setAttribute("uv", new T.Float32BufferAttribute(uv, 2))
  head.setAttribute("color", new T.Float32BufferAttribute(colors, 3))
  head.setIndex(index)
  head.computeVertexNormals()
  return head
}
