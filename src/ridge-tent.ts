import * as T from "three"
import { parts } from "./camp-parts"

type Point = [number, number, number]

export function ridgeTentGeometry(): T.BufferGeometry {
  const p = parts()
  function panel(color: number, a: Point, b: Point, c: Point, d?: Point) {
    const geometry = new T.BufferGeometry()
    const vertices = d ? [...a, ...b, ...c, ...a, ...c, ...d] : [...a, ...b, ...c]
    geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3))
    p.add(geometry, color)
  }

  // Narrow raised seams separate three slightly slack lengths of canvas.
  const sections = [-2, -1.97, -1.32, -0.68, -0.65, 0, 0.65, 0.68, 1.32, 1.97, 2]
  const drops = [0, 0.24, 0.53, 0.84, 1]
  const olive = 0x635f3e
  const thread = 0x938461
  for (const side of [-1, 1]) {
    function skin(i: number, t: number): Point {
      const slack = i % 3 === 2 ? 1 : 0
      const sag = slack * (0.075 + 0.04 * side * Math.sin(i))
      const fold =
        i === 0 || i === sections.length - 1 ? 0 : Math.sin(t * Math.PI) * (slack ? -0.065 : 0.02)
      return [side * (1.76 * t + fold), (2.31 - sag) * (1 - t), sections[i]]
    }
    for (let i = 0; i < sections.length - 1; i++) {
      for (let j = 1; j < drops.length; j++) {
        const a = drops[j - 1]
        const b = drops[j]
        const color = i % 3 === 0 ? thread : b === 1 ? 0x514d33 : olive
        panel(color, skin(i, a), skin(i, b), skin(i + 1, b), skin(i + 1, a))
      }
    }
    for (const i of [0, sections.length - 1]) {
      p.rod(0xb7a27c, skin(i, 0.53), [side * 1.89, 0.012, Math.sign(sections[i]) * 2.29], 0.012, 3)
    }

    // Split canvas flaps draw back to expose the shaded interior.
    const peak: Point = [0, 2.31, 2]
    function flap(i: number, hem: boolean): Point {
      const f = i / 5
      const pleat = Math.sin(f * Math.PI) * (i % 2 ? 0.09 : -0.05)
      return hem
        ? [side * (1.76 - f * 1.03), 0.04 * f, 2 + pleat]
        : [side * (1.76 * 0.53 - f * 0.61), 2.31 * 0.47, 2 + pleat]
    }
    for (let i = 0; i < 5; i++) {
      const color = i === 4 ? thread : olive
      panel(color, peak, flap(i, false), flap(i + 1, false))
      panel(color, flap(i, false), flap(i, true), flap(i + 1, true), flap(i + 1, false))
    }

    // Laundry hangs from the entrance ties, with uneven folded hems.
    function cloth(i: number, row: number): Point {
      const f = i / 4
      const x = [0.22, 0.54, 0.71][row] + f * [0.16, 0.4, 0.63][row]
      const y = [1.95 - f * 0.23, 0.94, 0.14 + f * 0.08][row]
      return [side * x, y + 0.035 * (i % 2), 2.09 + 0.055 * (i % 2) + row * 0.022]
    }
    const fabric = side < 0 ? 0xb76d68 : 0xd6c8a6
    for (let i = 0; i < 4; i++) {
      panel(fabric, cloth(i, 0), cloth(i + 1, 0), [side * 0.31, 1.9, 1.96])
      for (let j = 0; j < 2; j++) {
        panel(fabric, cloth(i, j), cloth(i + 1, j), cloth(i + 1, j + 1), cloth(i, j + 1))
      }
    }
    p.rod(0x957452, [0, 0, side * 2.04], [0, 2.36, side * 2.04], 0.034, 5)
  }
  panel(olive, [-1.76, 0, -2], [1.76, 0, -2], [0, 2.31, -2])
  panel(0x191711, [-1.66, 0, 1.32], [1.66, 0, 1.32], [0, 2.17, 1.32])
  panel(0x322a20, [-1.76, 0.01, -2], [-1.76, 0.01, 2], [1.76, 0.01, 2], [1.76, 0.01, -2])

  // A striped quilt rolls over the front edge of the sleeping mat.
  const stripes = [0x394960, 0xd9c9ab, 0x964b46, 0xd9c9ab]
  function quilt(i: number, j: number): Point {
    const x = (i - 8) * 0.14
    const loft = 0.15 + 0.025 * Math.sin(i * 1.7)
    return [x, [0.08, loft, loft * 0.83, 0.015][j], [1.52, 2.08, 2.23, 2.3][j]]
  }
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 3; j++) {
      panel(stripes[i % 4], quilt(i, j), quilt(i, j + 1), quilt(i + 1, j + 1), quilt(i + 1, j))
    }
  }
  for (const i of [0, 16]) {
    panel(stripes[0], quilt(i, 0), quilt(i, 1), quilt(i, 2), quilt(i, 3))
    panel(stripes[0], quilt(i, 0), quilt(i, 3), [(i - 8) * 0.14, 0.01, 1.52])
  }
  // Canvas footprint; the stakes and quilt project beyond the door.
  return p.merge().scale(3 / 3.52, 2.4 / 2.36, 4.5 / 4)
}
