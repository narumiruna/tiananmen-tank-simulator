import * as T from "three"
import { parts } from "./camp-parts"

type Point = [number, number, number]

export function canopyGeometry(): T.BufferGeometry {
  const p = parts()
  const bamboo = 0xb58b50
  const cane = 0x947144
  const canvas = 0xeee3cb
  const stripes = [0x527f89, canvas, 0xba6359, canvas]

  // A central ridge pole carries the sheet. The eaves hang free between posts.
  p.rod(bamboo, [-2.32, 2.62, 0], [2.32, 2.62, 0], 0.043)
  for (const side of [-1, 1]) {
    const x = side * 2.15
    p.rod(cane, [x, 0, 0], [x, 2.62, 0], 0.05, 5)
    for (const end of [-1, 1]) {
      const z = end * 1.42
      p.rod(bamboo, [x, 0, z], [x, 2.21, z], 0.044, 5)
      p.rod(cane, [x, 2.6, 0], [x, 2.17, end * 1.54], 0.035, 5)
      p.rod(bamboo, [x, 1.47, z], [x, 2.39, end * 0.69], 0.029, 5)
      p.rod(0x705134, [x, 2.08, z], [x, 2.17, z], 0.055, 5)
    }
  }

  function patch(color: number, a: Point, b: Point, c: Point, d: Point) {
    const panel = new T.BufferGeometry()
    panel.setAttribute("position", new T.Float32BufferAttribute([...a, ...b, ...c, ...d], 3))
    p.add(panel.setIndex([0, 1, 2, 0, 2, 3]), color)
  }

  // The extra row past each eave turns down into a short, rippled valance.
  function sheet(i: number, row: number): Point {
    const u = i / 4
    const t = Math.min(1, Math.abs(row) / 6)
    const sag = (1 - u * u) * t * 0.19
    const y = 2.67 - 0.45 * t - sag - 0.04 * Math.sin(Math.PI * t)
    const z = Math.sign(row) * t * 1.5
    if (Math.abs(row) > 6) {
      return [2.25 * u, y - 0.17 + 0.034 * Math.sin(i * 4), z + 0.048 * Math.cos(i * 3)]
    }
    return [2.25 * u, y, z]
  }
  for (let j = -7; j < 7; j++) {
    const color = stripes[(j + 8) % 4]
    for (let i = -4; i < 4; i++) {
      patch(color, sheet(i, j), sheet(i, j + 1), sheet(i + 1, j + 1), sheet(i + 1, j))
    }
  }

  // One side is pulled higher to expose the supplies and the diagonal braces.
  for (const side of [-1, 1]) {
    function flap(j: number, drop: number): Point {
      const [x, y, z] = sheet(side * 4, j)
      const hem = (side < 0 ? 0.57 : 1.23) + 0.28 * z + 0.055 * Math.cos(j * 2)
      return [x + 0.06 * drop * Math.sin(j * 2), y + (hem - y) * drop, z]
    }
    for (let j = -6; j < 6; j++) {
      patch(stripes[(j + 8) % 4], flap(j, 0), flap(j + 1, 0), flap(j + 1, 1), flap(j, 1))
    }
  }

  // Rough plank counter with low stretchers.
  p.box(0xa3784e, -0.2, 0.8, 0.68, 2.2, 0.06, 0.79)
  for (const x of [-1.18, 0.78]) {
    for (const z of [0.39, 0.97]) p.box(0x785239, x, 0.385, z, 0.068, 0.77, 0.068)
    p.box(cane, x, 0.21, 0.68, 0.046, 0.07, 0.6)
  }

  function carton(x: number, base: number, z: number, w: number, h: number, color: number) {
    const top = base + h + 0.002
    const front = z + 0.252
    p.box(color, x, base + h / 2, z, w, h, 0.5)
    // Packing tape wraps over the lid and down the front.
    const l = x - 0.038
    const r = x + 0.038
    patch(0xd9b879, [l, top, z - 0.25], [l, top, front], [r, top, front], [r, top, z - 0.25])
    patch(
      0xd9b879,
      [l, top, front],
      [l, top - 0.12, front],
      [r, top - 0.12, front],
      [r, top, front],
    )
    p.add(new T.PlaneGeometry(0.14, 0.085).translate(x - w * 0.27, base + 0.13, front), canvas)
  }
  carton(-1.68, 0, 0.92, 0.67, 0.46, 0xb28252)
  carton(-1.62, 0.46, 0.91, 0.54, 0.38, 0xc59862)
  carton(-0.74, 0, 0.6, 0.66, 0.4, 0x9c6d41)
  carton(1.43, 0, 0.34, 0.86, 0.51, 0xb28252)
  carton(1.34, 0.51, 0.37, 0.62, 0.43, 0xcb975d)
  carton(1.56, 0, 1.03, 0.61, 0.39, 0xd1a669)
  carton(-0.89, 0.83, 0.65, 0.57, 0.34, 0xbd905a)

  // A hollow flared loudhailer, resting on its rim and handle.
  const horn = new T.LatheGeometry(
    [
      new T.Vector2(0.065, 0),
      new T.Vector2(0.175, 0.26),
      new T.Vector2(0.158, 0.26),
      new T.Vector2(0.055, 0),
    ],
    10,
  )
  p.add(
    horn
      .rotateX(Math.PI / 2)
      .rotateY(-0.55)
      .translate(0.36, 1.005, 0.66),
    canvas,
  )
  p.rod(0xb1372d, [0.46, 1.005, 0.5], [0.35, 1.005, 0.68], 0.078, 8)
  p.box(0x433832, 0.43, 0.9, 0.55, 0.052, 0.14, 0.065, 0, -0.55)
  const geometry = p.merge()
  geometry.computeBoundingBox()
  return geometry.translate(0, -(geometry.boundingBox?.min.y ?? 0), 0)
}
