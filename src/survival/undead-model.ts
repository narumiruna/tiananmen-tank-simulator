import * as T from "three"
import type { Kind } from "./enemies"

// A section runs round the body from the back seam. Units are local to the
// joint: the pose supplies the length and thickness of each moving segment.
type Section = [height: number, halfWidth: number, radius: number, forward?: number, dye?: number]
const pale = 0xfff8ed
const seam = 0x656260
const shadow = 0x383332
const rust = 0x772b20
const skin = 0x9f9088
const enamel = 0xd7c8a2
const denim = 0x536982
const tar = 0x29262a
const brass = 0xba8545
const fabric = 0xd8d3cc
const bone = 0xc1ac89
const red = 0x781c19
const yellow = 0xd18c2f

// Build indexed, smooth surfaces with crumpled seams and torn edges, once
// per costume. Parts sharing a joint are baked together, not separate draws.
class Sculpt {
  positions: number[] = []
  indices: number[] = []
  colors: number[] = []
  uv: number[] = []
  constructor(readonly fine: boolean) {}

  surface(
    dye: number,
    rings: Section[],
    options: {
      x?: number
      pitch?: number
      roll?: number
      y?: number
      z?: number
      square?: number
      rag?: number
      sides?: number
      crease?: number
      stripe?: boolean
    } = {},
  ) {
    const {
      x = 0,
      y = 0,
      z = 0,
      pitch = 0,
      roll = 0,
      square = 1,
      rag = 0,
      sides = 12,
      crease = 0,
      stripe = false,
    } = options
    const n = this.fine ? sides : Math.min(8, sides)
    const rotation = new T.Euler(pitch, 0, roll)
    const p = new T.Vector3()
    const tint = new T.Color()
    const power = (v: number) => Math.sign(v) * Math.abs(v) ** square
    for (let j = 0; j < rings.length; j++) {
      const [h, w, depth, center = 0, color = dye] = rings[j]
      // Skip small pleats at a distance, retaining the silhouette and cuffs.
      if (!this.fine && rings.length > 7 && j % 2 && j < rings.length - 2) continue
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2 - Math.PI
        const hash = Math.sin(i * 31.87 + j * 17.731) * 0.5 + 0.5
        const fold = 1 + crease * (hash - 0.5)
        const torn = j === 0 ? rag * (0.28 - Math.sin(i * 3.91) ** 6) : 0
        p.set(power(Math.sin(t)) * w * fold, h + torn, center + power(Math.cos(t)) * depth * fold)
        p.applyEuler(rotation)
        this.positions.push(x + p.x, y + p.y, z + p.z)
        this.uv.push(i / n + (dye % 23) * 0.081 + x, j / (rings.length - 1) + z + y)
        const light = 1 - crease * (1 - hash) * 1.8
        tint.setHex(stripe && Math.abs(Math.sin(t)) > 0.985 ? enamel : color)
        this.colors.push(light * tint.r, light * tint.g, light * tint.b)
        if (!j) continue
        const a = this.positions.length / 3 - 1
        const b = i === n - 1 ? a - n + 1 : a + 1
        this.indices.push(a - n, b - n, a, a, b - n, b)
      }
    }
  }

  // A cloth panel folded over the surface, or a strapped-on object.
  panel(
    dye: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    pitch = 0,
  ) {
    this.surface(
      dye,
      [
        [-h / 2, 0, 0],
        [-h * 0.48, w / 2, d / 2],
        [h * 0.48, w / 2, d / 2],
        [h / 2, 0, 0],
      ],
      { x, y, z, roll, pitch, square: 0.25, sides: 8 },
    )
  }

  knot(
    dye: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    pitch = 0,
  ) {
    this.surface(
      dye,
      [
        [-h / 2, 0, 0],
        [-h * 0.22, w * 0.45, d * 0.44],
        [h * 0.16, w * 0.5, d / 2],
        [h / 2, 0, 0],
      ],
      { x, y, z, roll, pitch, sides: 8, crease: 0.12 },
    )
  }

  finish() {
    const mesh = new T.BufferGeometry()
    mesh.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3))
    mesh.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3))
    mesh.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2))
    mesh.setIndex(this.indices)
    mesh.computeVertexNormals()
    return mesh
  }
}

function torso(kind: Kind, fine: boolean) {
  const g = new Sculpt(fine)
  const brute = kind === "brute"
  const walker = kind === "walker"
  const uniform = brute
    ? 0xb3a28a
    : kind === "runner"
      ? 0xac3836
      : kind === "spitter"
        ? 0x3f7672
        : kind === "exploder"
          ? 0xde682e
          : fabric
  // Weight hangs off the shoulders, with a narrow waist over a kicked-out hem.
  g.surface(
    uniform,
    [
      [-0.16, 0.435, 0.455, 0, brute ? denim : 0x71615b],
      [-0.125, 0.444, 0.46, 0, brute ? denim : uniform],
      [0.025, 0.39, 0.462, 0, brute ? denim : uniform],
      [0.115, 0.409, 0.436, 0, brute ? denim : uniform],
      [0.176, 0.38, 0.389, 0, brute ? denim : uniform],
      [0.224, 0.41, 0.43, 0, brute ? denim : uniform],
      [0.39, 0.417, 0.44],
      [0.53, 0.432, 0.476],
      [0.75, 0.5, 0.52, -0.014],
      [0.91, 0.527, 0.476, -0.08],
      [1, 0.505, 0.393, -0.116],
      [1.084, 0.38, 0.398, -0.099],
      [1.181, 0.197, 0.294, 0.014, seam],
      [1.13, 0, 0],
    ],
    { sides: 24, rag: 0.21, crease: 0.116 },
  )
  if (brute) {
    g.panel(denim, 0, 0.405, 0.338, 0.61, 0.56, 0.35, 0.04, 0.1)
    for (const side of [-1, 1]) {
      g.panel(denim, side * 0.287, 0.86, 0.369, 0.108, 0.5, 0.122, -side * 0.14, -0.37)
      if (fine) {
        g.panel(denim, side * 0.3, 0.856, -0.395, 0.099, 0.51, 0.105, 0, 0.49)
        g.panel(brass, side * 0.26, 0.665, 0.537, 0.07, 0.071, 0.036)
      }
    }
    if (fine) g.panel(0x344251, -0.03, 0.49, 0.526, 0.31, 0.208, 0.055, 0.04, 0.1)
  } else if (kind === "spitter") {
    g.panel(0x9e6b2b, 0, 0.66, -0.996, 1.23, 1.27, 1.2, 0.04)
    g.panel(tar, 0, 1.15, -1, 1.27, 0.095, 1.23, 0.04)
    g.panel(0x507571, 0, 0.45, -1, 1.26, 0.135, 1.22, 0.04)
    for (const side of [-1, 1]) {
      g.panel(0x483724, side * 0.285, 0.622, 0.365, 0.117, 0.81, 0.131, -side * 0.064)
      if (fine) {
        g.panel(brass, side * 0.285, 0.65, 0.442, 0.085, 0.075, 0.026)
        g.panel(tar, side * 0.39, 0.62, -1.563, 0.056, 1.21, 0.051)
      }
    }
  } else if (kind === "exploder") {
    for (const y of [0.13, 0.315])
      g.surface(
        enamel,
        [
          [y, 0.435, 0.472],
          [y + 0.059, 0.44, 0.478],
        ],
        { roll: y * 0.25 },
      )
    for (const side of [-1, 1]) {
      g.panel(0xc5bc81, side * 0.235, 0.668, 0.413, 0.083, 0.584, 0.115, -side * 0.088)
      if (fine) g.panel(enamel, side * 0.226, 0.68, -0.515, 0.082, 0.657, 0.111)
    }
  } else if (walker) {
    g.panel(seam, 0, 0.418, 0.438, 0.041, 1.03, 0.1, -0.05)
    if (fine) {
      for (const side of [-1, 1]) {
        for (const y of [0.067, 0.592]) {
          const z = y > 0.4 ? 0.401 : 0.368
          g.panel(0xb1aea1, side * 0.222, y, z, 0.255, 0.21, 0.14, 0.032)
          g.panel(0x93918b, side * 0.222, y + 0.072, z + 0.078, 0.255, 0.059, 0.047, -side * 0.06)
        }
      }
      for (let i = 0; i < 5; i++)
        g.knot(brass, 0.009 * i - 0.018, 0.072 + i * 0.174, 0.501, 0.042, 0.04, 0.027)
    }
  } else {
    g.panel(enamel, -0.006, 0.386, 0.439, 0.033, 0.99, 0.121, 0.066)
    for (const side of [-1, 1])
      g.panel(enamel, side * 0.218, 0.726, 0.427, 0.45, 0.084, 0.111, side * 0.43)
  }
  if (fine) {
    // Open collar, exposed sternum, split seam, strips hanging off the hem.
    g.surface(
      0x68483b,
      [
        [0.702, 0.032, 0.075, 0.462, shadow],
        [0.849, 0.104, 0.071, 0.449, 0x582c20],
        [0.955, 0.16, 0.105, 0.339],
        [1.106, 0.162, 0.173, 0.214, 0x937568],
        [1.141, 0.115, 0.134, 0.157],
      ],
      { sides: 10, crease: 0.138 },
    )
    for (const side of [-1, 1]) {
      g.surface(
        uniform,
        [
          [-0.197, 0.012, 0.029, 0.041, seam],
          [-0.102, 0.067, 0.048, 0.043],
          [0.073, 0.117, 0.059],
          [0.14, 0.106, 0.063, -0.031],
          [0.189, 0.022, 0.062, -0.114, seam],
        ],
        {
          x: side * 0.138,
          y: 0.956,
          z: 0.402,
          roll: -side * 0.486,
          pitch: -0.567,
          crease: 0.178,
          rag: 0.052,
          sides: 8,
        },
      )
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 2.43
      g.surface(
        brute ? denim : uniform,
        [
          [-0.22 - (i % 3) * 0.05, 0.004, 0.016, 0, rust],
          [-0.14, 0.034, 0.035],
          [-0.065, 0.049, 0.033],
        ],
        { x: 0.41 * Math.sin(a), z: 0.421 * Math.cos(a), sides: 5, roll: Math.sin(a) * 0.088 },
      )
    }
    if (walker || brute) {
      for (let i = 0; i < 3; i++) {
        g.knot(
          i ? rust : shadow,
          -0.179 - i * 0.021,
          0.792 - i * 0.057,
          0.441,
          0.217 - i * 0.027,
          0.019,
          0.044,
          0.318,
          -0.113,
        )
      }
    }
  }
  return g.finish()
}

function hair(kind: Kind, fine: boolean) {
  const g = new Sculpt(fine)
  const runner = kind === "runner"
  const cap = kind === "walker"
  const cloth = cap ? fabric : runner ? tar : kind === "exploder" ? 0xc65722 : yellow
  const w = cap || runner ? 0.132 : 0.151
  g.surface(
    cloth,
    [
      [0.052, w * 0.88, w * 0.98, -0.004, tar],
      [0.057, w * 0.985, w * 1.135, 0.002, shadow],
      [0.076, w, w * 1.184, -0.003],
      [0.116, w * (cap ? 1.07 : 0.99), w * 1.15, -0.021],
      [0.148, w * 0.9, w, -0.022],
      [cap ? 0.157 : 0.184, w * 0.63, w * 0.78, -0.026],
      [cap ? 0.162 : 0.209, 0, 0, -0.026],
    ],
    { sides: 18, rag: runner ? 0.083 : 0, crease: runner ? 0.23 : cap ? 0.063 : 0.015 },
  )
  if (!runner) {
    g.knot(
      cloth,
      0,
      0.072,
      cap ? 0.133 : 0.05,
      w * 1.91,
      0.023,
      cap ? 0.193 : 0.363,
      cap ? 0.067 : -0.039,
      0.109,
    )
    if (!cap && fine) g.panel(cloth, 0, 0.187, -0.02, 0.037, 0.051, 0.238, 0, 0.027)
  }
  if (fine) {
    for (const side of [-1, 1]) {
      g.knot(skin, side * 0.109, -0.013, 0.002, 0.039, 0.076, 0.048, -side * 0.134)
      g.knot(0x593329, side * 0.12, -0.01, 0.015, 0.017, 0.049, 0.034)
    }
    // Wet locks follow the skull at the nape and break across one temple.
    for (let i = 0; i < 21; i++) {
      const a = (i * Math.PI) / 15 + 1.04
      const length = 0.084 + (0.085 + (runner ? 0.06 : 0)) * Math.cos(i * 4.32) ** 2
      g.surface(
        i % 4 ? tar : 0x43342d,
        [
          [-length, 0.001, 0.001],
          [-length * 0.55, 0.012, 0.014],
          [0, 0.018, 0.022],
        ],
        {
          x: Math.sin(a) * 0.106,
          y: 0.104,
          z: Math.cos(a) * 0.143 - 0.003,
          sides: 4,
          roll: -0.133 * Math.cos(i),
        },
      )
    }
  }
  return g.finish()
}

function hand(side: number, fine: boolean) {
  const g = new Sculpt(fine)
  // The wrist sits at the origin, fingers extend down and curl towards the palm.
  g.surface(
    fabric,
    [
      [-0.111, 0.048, 0.019, 0, seam],
      [-0.083, 0.056, 0.028],
      [-0.043, 0.048, 0.031],
      [0.001, 0.036, 0.038],
      [0.034, 0.026, 0.028],
    ],
    { sides: 10, crease: 0.114 },
  )
  if (fine) {
    for (let i = 0; i < 4; i++) {
      const x = side * (i - 1.5) * 0.025
      const l = [0.114, 0.122, 0.112, 0.085][i]
      const curl = -0.023 - (i / 3) ** 2 * 0.046
      g.surface(
        i === 2 ? 0xd09277 : fabric,
        [
          [-l, 0.004, 0.004, curl, rust],
          [-l + 0.014, 0.009, 0.008, curl, 0x98513c],
          [-l * 0.68, 0.011, 0.012, curl * 0.33],
          [-l * 0.49, 0.012, 0.011, -0.004, 0xb39281],
          [-0.013, 0.013, 0.014, -0.005],
          [0.012, 0.012, 0.013],
        ],
        { x, y: -0.093, roll: side * (i - 1.5) * 0.186, sides: 6 },
      )
      g.knot(pale, x * 0.91, -0.064, 0.025, 0.008, 0.077, 0.012, side * (i - 1.5) * 0.147)
    }
    g.surface(
      fabric,
      [
        [-0.102, 0.007, 0.007, -0.054, rust],
        [-0.071, 0.014, 0.015, -0.018],
        [-0.033, 0.019, 0.019, -0.011],
        [0, 0.021, 0.021],
      ],
      { x: -side * 0.033, y: -0.031, roll: -side * 0.57, sides: 7 },
    )
  } else {
    for (let i = 0; i < 3; i++)
      g.knot(fabric, (i - 1) * 0.038, -0.142, -0.006, 0.031, 0.128, 0.041, (i - 1) * 0.188)
  }
  return g.finish()
}

function limb(fine: boolean, style: "denim" | "stripe" | "flesh" | "sleeve") {
  const g = new Sculpt(fine)
  const flesh = style === "flesh"
  const cut = style === "sleeve"
  g.surface(
    fabric,
    [
      [-0.5, flesh ? 0.143 : 0.28, flesh ? 0.167 : 0.3, 0, flesh ? 0xa57767 : seam],
      [-0.431, flesh ? 0.273 : 0.376, flesh ? 0.292 : 0.395],
      [-0.372, 0.341, 0.382, 0.018],
      [-0.328, 0.386, 0.41],
      [-0.217, 0.365, 0.381, -0.026],
      [-0.107, 0.422, 0.476],
      [0.053, 0.455, 0.501, -0.064],
      [0.115, 0.423, 0.458, -0.059],
      [0.242, 0.51, 0.51, -0.042],
      [0.361, 0.483, 0.472, 0.012],
      [0.468, 0.389, 0.398],
      [0.51, 0.098, 0.116],
    ],
    { sides: 12, rag: cut ? 0.188 : 0, crease: flesh ? 0.063 : 0.152, stripe: style === "stripe" },
  )
  if (fine && (flesh || cut)) {
    for (let i = 0; i < 5; i++) {
      const a = i * 2.971
      g.knot(
        i % 2 ? rust : 0xa9513c,
        0.364 * Math.cos(a),
        (i - 3) * 0.079,
        0.39 * Math.sin(a),
        0.132,
        0.21,
        0.09,
        0.37,
      )
    }
  }
  return g.finish()
}

function boot(fine: boolean) {
  const g = new Sculpt(fine)
  g.surface(
    shadow,
    [
      [0, 0, 0],
      [0.003, 0.49, 0.49],
      [0.021, 0.51, 0.505],
      [0.034, 0.494, 0.502],
    ],
    { square: 0.55 },
  )
  g.surface(
    fabric,
    [
      [0.032, 0.481, 0.493],
      [0.072, 0.491, 0.483],
      [0.096, 0.477, 0.442],
      [0.113, 0.435, 0.319, -0.132],
      [0.17, 0.41, 0.225, -0.211],
      [0.19, 0.406, 0.197, -0.216],
    ],
    { square: 0.75, crease: 0.064 },
  )
  if (fine)
    for (let i = 0; i < 3; i++)
      g.panel(
        seam,
        0,
        0.1 + i * 0.015,
        0.16 - i * 0.05,
        0.481,
        0.009,
        0.034,
        i % 2 ? 0.021 : -0.021,
      )
  return g.finish()
}

function mutation(fine: boolean, spur: boolean) {
  const g = new Sculpt(fine)
  if (spur) {
    g.surface(
      bone,
      [
        [-0.5, 0.408, 0.481, 0, red],
        [-0.28, 0.46, 0.489, 0, rust],
        [-0.11, 0.378, 0.381, 0.079, seam],
        [0.134, 0.277, 0.29, 0.116],
        [0.345, 0.146, 0.139, 0.072],
        [0.515, 0.008, 0.008, -0.101, 0x905740],
      ],
      { sides: 9, crease: 0.312 },
    )
  } else {
    g.surface(
      fabric,
      [
        [-0.5, 0, 0],
        [-0.318, 0.342, 0.341],
        [-0.15, 0.473, 0.451],
        [0.082, 0.518, 0.527],
        [0.284, 0.398, 0.337],
        [0.475, 0.24, 0.232],
        [0.524, 0, 0],
      ],
      { sides: 13, crease: 0.251 },
    )
    if (fine)
      for (let i = 0; i < 17; i++) {
        const a = i * 2.43
        const r = 0.132 + (i % 4) * 0.051
        g.knot(
          i % 3 === 0 ? rust : i % 2 ? pale : 0x9b7565,
          0.406 * Math.sin(a),
          Math.sin(i * 7.38) * 0.273,
          0.411 * Math.cos(a),
          r,
          r * 1.31,
          r,
          0.583,
        )
      }
  }
  return g.finish()
}

function shapes(fine: boolean) {
  const neck = new Sculpt(fine)
  neck.surface(
    fabric,
    [
      [-0.515, 0.642, 0.563, 0, 0x6e413b],
      [-0.314, 0.646, 0.431, 0, 0x9e6c5f],
      [-0.158, 0.532, 0.414, 0, 0xbe9182],
      [0.087, 0.455, 0.42, 0, 0x98816f],
      [0.251, 0.469, 0.424, 0, 0x977668],
      [0.5, 0.422, 0.43, 0, seam],
    ],
    { crease: 0.076 },
  )
  return {
    walker: torso("walker", fine),
    runner: torso("runner", fine),
    brute: torso("brute", fine),
    exploder: torso("exploder", fine),
    spitter: torso("spitter", fine),
    walkerCap: hair("walker", fine),
    runnerCap: hair("runner", fine),
    bruteCap: hair("brute", fine),
    exploderCap: hair("exploder", fine),
    spitterCap: hair("spitter", fine),
    left: hand(-1, fine),
    right: hand(1, fine),
    boot: boot(fine),
    neck: neck.finish(),
    flesh: limb(fine, "flesh"),
    sleeve: limb(fine, "sleeve"),
    stripe: limb(fine, "stripe"),
    denim: limb(fine, "denim"),
    cyst: mutation(fine, false),
    spur: mutation(fine, true),
  }
}

export type Shape = keyof ReturnType<typeof shapes>
export type Anatomy = (
  shape: Shape | "face",
  dye: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  pitch?: number,
  roll?: number,
) => void

// A tiled soot, dried blood and weave map. The seed is local: building the
// horde must never advance the random sequence used by a wave or checkpoint.
function distress() {
  const n = 256
  const bytes = new Uint8Array(n * n * 4)
  let state = 27365
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let i = 0; i < n * n; i++) {
    const x = i % n
    const y = Math.floor(i / n)
    const smear = Math.sin(0.231 * x + Math.sin(y * 0.073) * 2.37) * Math.sin(y * 0.123 + x * 0.061)
    const dirt = Math.sin(x * 0.087 - y * 0.026) * Math.cos(0.071 * y + smear)
    const stain = smear * 0.43 + dirt * 0.76 + random() * 0.457
    const blood = T.MathUtils.smoothstep(stain, 0.748, 1.242)
    const grain = 106 + 111 * random() + 18 * (i % 2) + 17 * (y % 2)
    const value = Math.min(254, grain * (0.875 - 0.161 * dirt - 0.104 * smear))
    bytes[i * 4] = value * (1 - 0.49 * blood)
    bytes[i * 4 + 1] = value * (0.975 - 0.89 * blood)
    bytes[i * 4 + 2] = value * (0.961 - 0.9 * blood)
    bytes[i * 4 + 3] = 255
  }
  const map = new T.DataTexture(bytes, n, n)
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.needsUpdate = true
  return map
}

export function undeadModel(root: T.Group, capacity: number) {
  const detailed = shapes(true)
  const distant = shapes(false)
  const all = [...Object.values(detailed), ...Object.values(distant)]
  const map = distress()
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    map,
    bumpMap: map,
    bumpScale: 0.0026,
    roughness: 0.81,
  })
  const mesh = new T.BatchedMesh(
    capacity * 29,
    all.reduce((sum, g) => sum + g.attributes.position.count, 0),
    all.reduce((sum, g) => sum + (g.index?.count ?? 0), 0),
    material,
  )
  mesh.name = "Undead anatomy"
  mesh.castShadow = mesh.receiveShadow = true
  // The shadow camera covers only a fraction of the horde visible to the player.
  mesh.frustumCulled = mesh.sortObjects = false
  root.add(mesh)
  function register(geometries: typeof detailed) {
    const ids = {} as Record<Shape, number>
    for (const key of Object.keys(geometries) as Shape[])
      ids[key] = mesh.addGeometry(geometries[key])
    return ids
  }
  const near = register(detailed)
  const far = register(distant)
  let used = 0
  let allocated = 0
  return {
    draw(shape: Shape, fine: boolean, color: T.Color, matrix: T.Matrix4) {
      const id = (fine ? near : far)[shape]
      if (allocated === used) {
        mesh.addInstance(id)
        allocated++
      } else {
        if (mesh.getGeometryIdAt(used) !== id) mesh.setGeometryIdAt(used, id)
        mesh.setVisibleAt(used, true)
      }
      mesh.setMatrixAt(used, matrix)
      mesh.setColorAt(used, color)
      used++
    },
    finish() {
      mesh.visible = used > 0
      for (let i = used; i < allocated; i++) mesh.setVisibleAt(i, false)
      used = 0
    },
    dispose() {
      mesh.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
