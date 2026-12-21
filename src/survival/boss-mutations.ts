import type { sculpt } from "./boss-sculpt"
import type { Major } from "./enemies"

type Tools = ReturnType<typeof sculpt>
const iron = 0x514f4b
const rubber = 0x2c2826
const edge = 0xa49b86
const rust = 0x98583c
const ochre = 0xd59a47
const bone = 0xc7b390
const hide = 0x968474
const scar = 0x75483f
const vein = 0x502728
const sides = [-1, 1]

// The press is embedded in the right trapezius. The other shoulder is pulled
// down by the drill assembly; leave the face and both fists unobstructed.
function driller({ mass, cord, shaft, plate }: Tools) {
  mass(scar, [0.24, 1.61, -0.03], [0.41, 0.39, 0.37], 0.6)
  mass(hide, [0.55, 1.63, 0.16], [0.37, 0.36, 0.36], -0.5)
  mass(0x887061, [0.7, 1.45, 0.22], [0.22, 0.32, 0.23], 0.27)
  mass(0x947769, [0.32, 1.7, 0.22], [0.13, 0.27, 0.19], -0.77)
  mass(scar, [-0.48, 1.55, 0.13], [0.323, 0.292, 0.283], 0.4)
  // The broken guard has been stapled through the swollen bicep.
  for (let i = 0; i < 4; i++) {
    const y = 1.39 + i * 0.088
    const x = 0.79 + 0.04 * Math.sin(i)
    plate(i % 2 ? iron : rust, [x, y, 0.36], [0.157, 0.061, 0.075], 0.37 - 0.13 * i)
    shaft(edge, [x, y, 0.39], [x, y, 0.411], 0.023, 0.023, 6)
    cord(
      vein,
      0.023,
      [
        [x, y, 0.31],
        [x + 0.11, y + 0.064, 0.27],
        [x + 0.02, y + 0.11, 0.043],
      ],
      0.008,
    )
  }
  // Torn strands run down the deltoid and around the edge of the socket.
  for (let i = 0; i < 7; i++) {
    const x = 0.41 + i * 0.052
    cord(
      i % 3 === 0 ? vein : i % 2 ? hide : scar,
      0.014 + (i % 3) * 0.009,
      [
        [x - 0.11, 1.8, 0.33],
        [x, 1.72, 0.49],
        [x + 0.018 * Math.sin(i), 1.65, 0.528 - i * 0.006],
        [x + 0.054, 1.59, 0.529 - i * 0.009],
        [x + 0.09 + 0.02 * Math.cos(i), 1.42, 0.412],
        [0.67, 1.24, 0.27],
      ],
      0.006,
    )
    const r = 0.046 + (i % 3) * 0.021
    mass(
      i % 2 ? hide : scar,
      [0.34 + i * 0.059, 1.82 + Math.sin(i * 2.8) * 0.04, 0.36],
      [r, r * 1.4, r],
    )
  }
  // A split row of tread shoes still clings to the opposite shoulder.
  for (let i = 0; i < 5; i++) {
    const angle = 0.42 * i - 0.35
    const x = -0.5 - Math.sin(angle) * 0.28
    const y = 1.54 + Math.cos(angle) * 0.28
    plate(i === 2 ? rust : iron, [x, y, 0.12], [0.103, 0.08, 0.57], angle)
    plate(edge, [x, y, 0.412], [0.078, 0.048, 0.016], angle)
    shaft(rubber, [x, y, 0.42], [x, y, 0.436], 0.019, 0.019, 6)
  }
  // Exposed fasteners along the back of the press, also visible from above.
  for (let i = 0; i < 5; i++) {
    const x = 0.256 - i * 0.027
    const y = 2 - (i - 1) ** 2 * 0.016
    const z = 0.031 - i * 0.087
    plate(i % 2 ? iron : rust, [x, y, z], [0.139, 0.072, 0.056], -0.14, -i * 0.17)
    shaft(edge, [x, y, z], [x, y + 0.056, z], 0.024, 0.024, 6)
  }
  cord(
    rubber,
    0.024,
    [
      [-0.21, 1.7, -0.28],
      [0.076, 1.96, -0.131],
      [0.338, 1.98, -0.218],
      [0.508, 1.72, -0.322],
    ],
    0.031,
    true,
  )
  // Hydraulic ram, recessed bore and corroded collars. The pipes double back
  // into the back rather than ending in space in the overhead camera.
  shaft(iron, [0.43, 1.57, -0.17], [0.64, 2.14, 0.04], 0.192, 0.133)
  shaft(rust, [0.62, 2.08, 0.02], [0.65, 2.17, 0.05], 0.161)
  shaft(edge, [0.64, 2.16, 0.05], [0.69, 2.3, 0.1], 0.088)
  shaft(iron, [0.68, 2.27, 0.09], [0.7, 2.32, 0.11], 0.121)
  shaft(rubber, [0.7, 2.321, 0.11], [0.701, 2.324, 0.111], 0.09)
  for (let i = 0; i < 3; i++) {
    const z = 0.08 - i * 0.127
    cord(
      i === 1 ? rust : rubber,
      0.028,
      [
        [0.54, 1.98, z],
        [0.83, 2.06 - i * 0.034, z],
        [0.98 - i * 0.03, 1.75, z - 0.09],
        [0.79, 1.23, z - 0.18],
        [0.16, 1.08, -0.19],
      ],
      0.034,
      true,
    )
  }
  plate(iron, [0.601, 1.868, 0.395], [0.469, 0.151, 0.137], 0.219, -0.27)
  for (let i = -1; i <= 1; i++) {
    plate(ochre, [0.6 + i * 0.069, 1.886 + i * 0.015, 0.471], [0.031, 0.121, 0.009], -0.32, -0.31)
  }
  for (const s of sides) {
    const x = 0.6 + s * 0.176
    const y = 1.887 + s * 0.039
    shaft(edge, [x, y, 0.445], [x, y, 0.489], 0.034, 0.034, 6)
    cord(
      rubber,
      0.027,
      [
        [s * 0.69, 1.64, 0.01],
        [s * 0.55, 1.27, -0.36],
        [s * 0.15, 1, -0.18],
      ],
      0.019,
      true,
    )
  }
}

export function mutate(id: Major, t: Tools) {
  if (id === "driller") return driller(t)
  const { mass, cord, shaft, plate } = t
  for (const s of sides) {
    // Branch across the collarbone so the growth reads as part of the body
    // from the front as well as an extension of the spine from behind.
    const narrow = id === "phantom" || id === "duality" || id === "empress"
    const broad = id === "toad" || id === "warden" || id === "emperor" || id === "redSun"
    const collar = s * (broad ? 0.41 : 0.247)
    const flesh = id === "redSun" ? 0x4b2b23 : id === "phantom" ? 0x64747b : hide
    for (let i = 0; i < 3; i++) {
      const x = collar + s * 0.041 * i
      cord(
        i === 1 ? scar : flesh,
        broad ? 0.075 : 0.052,
        [
          [x, 1.29, -0.24],
          [x + s * 0.061, 1.55 + i * 0.041, -0.044],
          [x * 0.9, 1.619 + i * 0.017, 0.184],
          [x * 0.74, 1.56 - i * 0.041, narrow ? 0.264 : 0.37],
          [x * 0.31, 1.4 - i * 0.036, 0.214],
        ],
        0.011,
      )
    }
    switch (id) {
      case "exemplar": {
        // A donor rack with one engorged lung and a torn arterial loop.
        const h = s > 0 ? 2.1 : 1.91
        mass(scar, [s * 0.36, 1.58, 0], [0.19, 0.31, 0.22], -s * 0.53)
        shaft(iron, [s * 0.33, 1.29, -0.24], [s * 0.52, h + 0.16, -0.16], 0.026)
        shaft(edge, [s * 0.35, h + 0.09, -0.14], [s * 0.73, h + 0.09, -0.18], 0.017)
        for (let i = 0; i < 3; i++) {
          const x = s * (0.45 + 0.09 * i)
          mass(i === 1 ? vein : 0x924337, [x, h - 0.16, -0.05], [0.091, 0.22, 0.12], -s * 0.21)
          cord(
            i === 0 ? bone : scar,
            0.022,
            [
              [x, h + 0.09, -0.17],
              [x, h - 0.07, 0.066],
              [x - s * 0.029, h - 0.34, 0.058],
              [s * 0.29, 1.46, 0.16],
            ],
            0.006,
          )
        }
        cord(vein, 0.026, [
          [s * 0.68, h, -0.1],
          [s * 0.82, 1.38, -0.08],
          [s * 0.49, 1.07, 0],
          [s * 0.2, 1.27, 0.21],
        ])
        break
      }
      case "conductor":
        // Organ pipes and a cracked loudspeaker, with pleated throat tissue.
        for (let i = 0; i < 4; i++) {
          const h = 1.92 + 0.11 * i + 0.08 * s
          const x = s * (0.32 + i * 0.082)
          shaft(i % 2 ? iron : rust, [x * 0.52, 1.21, -0.25], [x, h, -0.38], 0.041, 0.053)
          shaft(edge, [x, h - 0.046, -0.38], [x, h, -0.38], 0.063)
          cord(
            scar,
            0.042,
            [
              [s * 0.2, 1.31, 0.22],
              [x, 1.54 + i * 0.036, 0.13],
              [s * 0.63, 1.78, -0.19],
            ],
            0.025,
          )
        }
        shaft(iron, [s * 0.42, 1.47, -0.26], [s * 0.64, 1.72, 0.14], 0.083, 0.192)
        shaft(edge, [s * 0.64, 1.72, 0.14], [s * 0.65, 1.73, 0.16], 0.203)
        shaft(rubber, [s * 0.65, 1.73, 0.16], [s * 0.66, 1.74, 0.18], 0.181)
        shaft(rust, [s * 0.66, 1.74, 0.18], [s * 0.69, 1.77, 0.24], 0.06, 0.032)
        break
      case "empress":
        // A broken fan of translucent-looking spines, wired to stage lamps.
        mass(0x75454e, [s * 0.24, 1.41, 0], [0.2, 0.19, 0.24])
        for (let i = 0; i < 6; i++) {
          const x = s * (0.32 + i * 0.121)
          const h = 2.39 - i * 0.097 + Math.sin(i * 2 + s) * 0.11
          cord(
            i % 3 ? bone : 0x8c6064,
            0.069,
            [
              [s * 0.22, 1.27, 0],
              [x * 0.72, 1.71, -0.19],
              [x, h, -0.31],
            ],
            0.002,
          )
          cord(
            vein,
            0.011,
            [
              [x, h - 0.03, -0.31],
              [x * 0.88, 1.71, -0.05],
              [x + s * 0.08, 1.14 + i * 0.059, -0.23],
            ],
            0.003,
          )
        }
        shaft(iron, [s * 0.41, 1.56, -0.07], [s * 0.51, 1.58, 0.14], 0.094, 0.126)
        shaft(ochre, [s * 0.51, 1.58, 0.14], [s * 0.53, 1.58, 0.16], 0.091, 0.077)
        break
      case "warden":
        mass(scar, [s * 0.49, 1.62, 0], [0.32, 0.33, 0.33])
        // Overlapping sheared barricade segments and exposed locking pins.
        for (let i = 0; i < 4; i++) {
          const x = s * (0.62 + i * 0.062)
          const y = 1.94 - i * 0.143 + s * 0.05
          plate(i === 1 ? rust : 0x505960, [x, y, 0.06], [0.53, 0.19, 0.43], -s * 0.17, -0.22)
          plate(iron, [x, y, 0.286], [0.49, 0.054, 0.019], -s * 0.17, -0.22)
          for (const d of sides)
            shaft(edge, [x + d * 0.182, y, 0.25], [x + d * 0.182, y, 0.328], 0.026, 0.026, 6)
        }
        for (let i = 0; i < 3; i++)
          shaft(
            edge,
            [s * (0.4 + i * 0.16), 1.66, -0.12],
            [s * (0.45 + i * 0.16), 2.29 - i * 0.062, -0.11],
            0.037,
          )
        break
      case "marshal":
        // Splintered spars, trailing insulation and one sheared-off wing.
        shaft(iron, [s * 0.21, 1.34, -0.14], [s * 0.44, 1.85 + s * 0.25, -0.16], 0.074)
        shaft(rust, [s * 0.35, 1.9 + s * 0.25, -0.17], [s * 0.93, 1.46 + s * 0.25, -0.17], 0.044)
        for (let i = 0; i < 4; i++) {
          const x = s * (0.44 + i * 0.143)
          const h = 2.08 - i * 0.11 + s * 0.25 + 0.093 * Math.sin(i * 2.5 + s)
          const roll = -s * (0.58 + i * 0.072)
          plate(i % 2 ? edge : iron, [x, h - 0.26, -0.14], [0.129, 0.69, 0.092], roll, -0.32)
          for (let j = -1; j < 2; j++) {
            const dx = x - Math.sin(roll) * 0.18 * j
            const dy = h - 0.24 + Math.cos(roll) * 0.18 * j
            const z = -0.086 - 0.056 * j
            plate(j ? rubber : rust, [dx, dy, z], [0.081, 0.037, 0.009], roll, -0.32)
          }
          shaft(iron, [x - 0.03, h - 0.25, -0.19], [x + s * 0.36, h + 0.079, -0.38], 0.021)
          cord(i % 2 ? rust : rubber, 0.013, [
            [x, h - 0.31, -0.08],
            [x, 1.15, -0.08],
            [x * 0.5, 0.92, -0.24],
            [s * 0.22, 1.31, -0.12],
          ])
        }
        mass(scar, [s * 0.36, 1.55, 0.02], [0.21, 0.2, 0.22])
        break
      case "phantom":
        // A cage like a collapsed ribcage and loose, trailing nerve bundles.
        for (let i = 0; i < 7; i++) {
          const x = s * (0.41 + 0.05 * i) + Math.cos(i * 8.7 + s) * 0.061
          const y = 1.43 + 0.083 * i + Math.sin(i * 3.9) * 0.061
          cord(
            i % 2 ? 0x687975 : 0x405054,
            0.037,
            [
              [s * 0.15, 1.12, 0.02],
              [x, y, -0.26],
              [s * 0.43, y + 0.29, -0.49],
              [s * 0.046, y + 0.3, -0.51],
              [s * 0.06, 1.56, -0.42],
            ],
            0.009,
          )
          cord(
            i % 3 ? 0x414a4c : 0x938a78,
            0.017,
            [
              [x, y, -0.26],
              [x + 0.136 * Math.sin(i + s), 1.22, 0.03],
              [x - 0.08, 0.94, -0.15],
              [x * 0.4, 0.58 + 0.18 * Math.sin(i + s), -0.63],
            ],
            0.003,
          )
        }
        break
      case "toad":
        // Paired vocal sacs with asymmetric warts and stretched throat folds.
        mass(0x6d7854, [s * 0.62, 1.54, 0], [0.405, 0.354, 0.419], s * 0.19)
        for (let i = 0; i < 10; i++) {
          const x = s * (0.43 + i * 0.052)
          const y = 1.66 + 0.136 * Math.sin(i * 3.6 + s)
          const r = 0.05 + 0.041 * Math.sin(1.74 * i) ** 2
          mass(
            i % 2 ? 0x8d8853 : 0x49503c,
            [x, y, 0.305 - (Math.abs(x) - 0.58) ** 2],
            [r, r * 1.23, r],
          )
          cord(
            i % 2 ? hide : 0x97a06e,
            0.019,
            [
              [x, y, 0.29],
              [x * 0.93, 1.49, 0.413],
              [s * 0.38, 1.26, 0.32],
            ],
            0.008,
          )
        }
        break
      case "duality":
        // Split bone and char, two swept, serrated crests instead of ears.
        for (let i = 0; i < 5; i++) {
          const x = s * (0.29 + 0.086 * i)
          const y = 2.32 - 0.14 * i
          cord(
            s > 0 ? bone : 0x3c383c,
            0.092,
            [
              [s * 0.2, 1.28, -0.09],
              [x, 1.64, -0.1],
              [x + s * 0.087, y - 0.19, 0.031],
              [x + s * 0.11, y, 0.19],
            ],
            0.003,
          )
          cord(
            s > 0 ? iron : edge,
            0.012,
            [
              [x, 1.65, -0.13],
              [x + s * 0.36, 1.39, -0.16],
              [x + s * 0.39, 1.13 - i * 0.071, -0.51],
            ],
            0.002,
          )
        }
        break
      case "emperor":
        // Encircling ribs sweep up into a broken crown.
        for (let i = 0; i < 5; i++) {
          const x = s * (0.86 - i * 0.077)
          const y = 1.61 + i * 0.089
          cord(
            i % 2 ? bone : ochre,
            0.077,
            [
              [s * 0.24, y - 0.48, -0.18],
              [x, y - 0.12, -0.13],
              [x * 0.86, y + 0.24, 0.08],
              [s * 0.32, y + 0.41, 0.2],
            ],
            0.005,
          )
          shaft(iron, [x, y - 0.14, -0.12], [x, y + 0.32 + i * 0.024, -0.21], 0.018)
        }
        break
      case "redSun":
        // A burnt, buckled heat shield with radiating fractures.
        for (let i = 0; i < 11; i++) {
          const a = 0.089 + i * 0.248
          const x = s * Math.sin(a)
          const y = Math.cos(a)
          const r = 0.891 + Math.sin(i * 7 + s) * 0.19
          cord(
            i % 2 ? 0x933829 : 0x4b3131,
            0.088,
            [
              [0, 1.57, -0.21],
              [x * 0.6, 1.55 + y * 0.61, -0.41],
              [x * r, 1.55 + y * r, -0.38],
            ],
            0.009,
          )
          plate(
            i % 3 ? iron : rust,
            [x * 0.66, 1.55 + y * 0.66, -0.16],
            [0.128, 0.34, 0.081],
            -s * a,
            i * 0.05,
          )
        }
        break
    }
  }
}
