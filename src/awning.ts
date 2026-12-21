import * as T from "three"
import { parts } from "./camp-parts"

type Point = [number, number, number]

export function awningGeometry(): T.BufferGeometry {
  const p = parts()
  // One gingham sheet: five checks hang past the left rail, three past the right.
  function sheet(i: number, j: number): Point {
    const t = j / 11
    const u = T.MathUtils.clamp((i - 5) / 9, 0, 1)
    const side = 2 * u - 1
    const drop = Math.max(5 - i, i - 14, 0)
    const ripple = Math.sin(2.3 * j + 0.6 * drop)
    const x = side * (1.02 + drop * (0.033 + 0.021 * ripple)) + 0.04 * (t - 0.5)
    const rail = 1.46 + 0.13 * t - u * (0.04 + 0.16 * t)
    const sag =
      Math.sin(Math.PI * u) * (0.23 + 0.09 * Math.sin(Math.PI * t) + 0.026 * Math.sin(i * 2 + j))
    const y = rail - sag - drop * (0.236 + 0.014 * Math.cos(j * 1.5 + i))
    return [x, y, 2.58 * (t - 0.5) + 0.02 * drop * ripple - 0.06 * sag]
  }
  const checks = [0xf1e9d2, 0x9daccc, 0x465e99]
  for (let i = 0; i < 17; i++) {
    for (let j = 0; j < 11; j++) {
      const a = sheet(i, j)
      const b = sheet(i, j + 1)
      const c = sheet(i + 1, j + 1)
      const d = sheet(i + 1, j)
      const tile = new T.BufferGeometry()
      tile.setAttribute(
        "position",
        new T.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3),
      )
      p.add(tile, checks[(i % 2) + (j % 2)])
    }
  }

  for (const i of [5, 14]) {
    const rail = (j: number): Point => {
      const [x, y, z] = sheet(i, j)
      return [x, y - 0.018, z]
    }
    p.rod(0xb89356, rail(0), rail(11), 0.021, 4)
    for (const j of [0, 11]) {
      const [x, y, z] = rail(j)
      const foot: Point = [x * (j ? 1.13 : 0.94), 0.004, z * (i === 5 ? 1.06 : 0.91)]
      p.rod(0xc6a56b, foot, [x, y + 0.078, z], 0.024, 4)
    }
  }

  p.box(0x655039, 0, 0.015625, 0, 1.86, 0.03125, 2.45)
  p.rod(0x586244, [-0.87, 0.21, 0.82], [0.21, 0.21, 0.94], 0.18, 7)
  for (const x of [-0.7, 0]) {
    const z = 0.82 + (x + 0.87) / 9
    p.rod(0xc7af87, [x, 0.21, z], [x + 0.05, 0.21, z + 0.05 / 9], 0.187, 7)
  }
  p.rod(0x994b38, [0.61, 0.18, 0.7], [0.7, 0.18, -0.4], 0.15, 7)
  return p.merge()
}
