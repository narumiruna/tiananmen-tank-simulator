import * as T from "three"
import { parts } from "./camp-parts"

type Section = [x: number, y: number, z: number, width: number, depth: number]
const V = T.Vector3
const plaster = 0xf6f4ed
const cloth = 0xeae9e3
const hair = 0xe2e1db

export function goddessGeometry(): T.BufferGeometry {
  const p = parts()
  p.box(0xc6c4bb, 0, 0.0625, 0, 3.4, 0.125, 3.4)
  p.box(0xdad8cf, 0, 0.6625, 0, 3.28, 1.075, 3.28)
  p.box(0xe6e3da, 0, 1.25, 0, 3.4, 0.1, 3.4)

  // Join successive contours with flat facets, keeping the chisel edges sharp.
  function carve(color: number, rings: T.Vector3[][]) {
    const vertices: T.Vector3[] = []
    const last = rings[rings.length - 1]
    const first = rings[0]
    for (let i = 0; i < first.length; i++) {
      const j = (i + 1) % first.length
      for (let r = 1; r < rings.length; r++) {
        const a = rings[r - 1]
        const b = rings[r]
        vertices.push(a[i], b[i], a[j], a[j], b[i], b[j])
      }
      if (i > 0 && j !== 0) vertices.push(first[0], first[i], first[j], last[0], last[j], last[i])
    }
    p.add(new T.BufferGeometry().setFromPoints(vertices), color)
  }

  const headPose = new T.Matrix4().makeRotationFromEuler(new T.Euler(0.1, 0.26, -0.045, "YXZ"))
  headPose.setPosition(-0.13, 7.55, -0.12)
  const head = (v: T.Vector3) => v.applyMatrix4(headPose)

  // Width and depth are radii normal to the centreline of each sculpted form.
  function sweep(color: number, sides: number, rows: Section[], pose = (v: T.Vector3) => v) {
    const centers = rows.map(([x, y, z]) => new V(x, y, z))
    const span = centers[centers.length - 1].clone().sub(centers[0]).normalize()
    const guide = Math.abs(span.z) > 0.8 ? new V(0, 1, 0) : new V(0, 0, 1)
    carve(
      color,
      rows.map(([, , , w, d], i) => {
        const axis = (centers[i + 1] ?? centers[i])
          .clone()
          .sub(centers[i - 1] ?? centers[i])
          .normalize()
        const right = new V().crossVectors(axis, guide).normalize()
        const front = new V().crossVectors(axis, right)
        return Array.from({ length: sides }, (_, k) => {
          const t = (2 * Math.PI * k) / sides
          return pose(
            centers[i]
              .clone()
              .addScaledVector(right, w * Math.sin(t))
              .addScaledVector(front, d * Math.cos(t)),
          )
        })
      }),
    )
  }

  // The pleats twist around the planted leg, bunch at the hip, then pull
  // diagonally towards the higher shoulder. Each row is one continuous hem.
  type Fold = [...Section, relief: number, twist: number, slope: number]
  const gown: Fold[] = [
    [-0.03, 1.29, 0.09, 1.19, 1.01, 0.15, -0.32, 0],
    [-0.07, 1.51, 0.09, 1.16, 0.98, 0.16, -0.32, 0.07],
    [-0.09, 2.34, 0.03, 1.02, 0.87, 0.15, -0.22, 0.15],
    [0.02, 3.36, -0.04, 0.92, 0.79, 0.13, -0.09, 0.25],
    [0.09, 4.17, 0.02, 0.95, 0.72, 0.11, 0.08, 0.27],
    [0.08, 4.65, 0.08, 0.97, 0.74, 0.09, 0.17, 0.23],
    [0.05, 4.83, 0.08, 0.84, 0.62, 0.08, 0.18, 0.22],
    [0.03, 5.02, 0.06, 0.9, 0.7, 0.08, 0.17, 0.23],
    [0, 5.3, 0.04, 0.75, 0.57, 0.06, 0.1, 0.27],
    [-0.04, 5.72, -0.02, 0.76, 0.63, 0.08, -0.04, 0.27],
    [-0.06, 6.12, -0.11, 0.87, 0.72, 0.07, -0.13, 0.14],
    [-0.05, 6.47, -0.09, 0.95, 0.62, 0.06, -0.17, 0.11],
    [-0.03, 6.78, -0.04, 0.86, 0.51, 0.06, -0.2, 0.09],
    [-0.07, 6.95, -0.04, 0.42, 0.36, 0.04, -0.2, 0.04],
    [-0.08, 6.91, -0.04, 0.27, 0.23, 0.01, -0.2, 0.03],
  ]
  carve(
    cloth,
    gown.map(([x, y, z, w, d, relief, twist, slope]) =>
      Array.from({ length: 32 }, (_, i) => {
        const t = (i * Math.PI) / 16 + twist + 0.06 * Math.sin(2.7 * i)
        const ridge = relief * ((i % 2 ? 1 : -0.55) + 0.5 * Math.sin(i * 1.3))
        const side = Math.sin(t)
        const front = Math.cos(t)
        const sag = y > 6.4 ? 0.22 * Math.max(0, front) ** 3 : 0
        return new V(x + (w + ridge) * side, y + slope * side - sag, z - (d + ridge) * front)
      }),
    ),
  )

  // A gathered fold rises from the hip and doubles back over the shoulder.
  sweep(cloth, 8, [
    [-0.78, 4.47, -0.31, 0.065, 0.07],
    [-0.58, 4.62, -0.476, 0.15, 0.114],
    [-0.28, 4.94, -0.58, 0.205, 0.151],
    [0.04, 5.36, -0.526, 0.18, 0.112],
    [0.23, 5.81, -0.656, 0.195, 0.135],
    [0.38, 6.19, -0.69, 0.233, 0.138],
    [0.445, 6.62, -0.51, 0.19, 0.149],
    [0.51, 6.878, -0.23, 0.156, 0.121],
    [0.58, 6.884, 0.027, 0.126, 0.105],
  ])

  sweep(plaster, 12, [
    [-0.07, 6.67, -0.06, 0.41, 0.38],
    [-0.09, 7.02, -0.06, 0.3, 0.28],
    [-0.13, 7.36, -0.1, 0.31, 0.32],
  ])
  // The bent arm comes across the chest, clear of the chin. Both sleeves
  // flare below the elbows and fall back from the bare forearms.
  sweep(cloth, 12, [
    [-0.46, 6.49, -0.08, 0.38, 0.4],
    [-0.79, 6.49, -0.32, 0.48, 0.49],
    [-0.71, 6.44, -0.68, 0.44, 0.52],
    [-0.53, 6.44, -0.93, 0.37, 0.41],
    [-0.43, 6.47, -1.06, 0.42, 0.46],
    [-0.31, 6.54, -1.18, 0.3, 0.32],
  ])
  sweep(plaster, 10, [
    [-0.51, 6.51, -0.99, 0.29, 0.28],
    [-0.22, 6.57, -1.35, 0.26, 0.27],
    [0, 6.76, -1.45, 0.23, 0.22],
    [0.24, 7.12, -1.42, 0.245, 0.21],
    [0.63, 7.7, -1.27, 0.17, 0.16],
    [0.89, 8.19, -1.16, 0.137, 0.13],
  ])
  sweep(cloth, 12, [
    [0.42, 6.57, -0.06, 0.42, 0.4],
    [0.77, 6.68, -0.17, 0.44, 0.44],
    [1.01, 6.81, -0.3, 0.33, 0.36],
    [1.09, 6.87, -0.37, 0.39, 0.39],
    [1.2, 6.98, -0.45, 0.29, 0.3],
  ])
  sweep(plaster, 10, [
    [1.07, 6.87, -0.38, 0.27, 0.26],
    [1.38, 7.16, -0.61, 0.235, 0.21],
    [1.44, 7.33, -0.71, 0.21, 0.22],
    [1.36, 7.56, -0.86, 0.21, 0.19],
    [1.12, 8.01, -1.09, 0.14, 0.14],
  ])

  // The jaw narrows independently of the cranium. Recess the eye line
  // between the cheekbones and the projecting brow.
  const face: Section[] = [
    [0, -0.45, -0.28, 0.115, 0.14],
    [0, -0.39, -0.15, 0.225, 0.32],
    [0, -0.31, -0.09, 0.29, 0.36],
    [0, -0.22, -0.05, 0.345, 0.41],
    [0, -0.095, -0.01, 0.395, 0.455],
    [0, 0.012, 0.01, 0.39, 0.427],
    [0, 0.095, 0, 0.403, 0.472],
    [0, 0.28, 0.035, 0.415, 0.468],
    [0, 0.42, 0.06, 0.36, 0.396],
    [0, 0.51, 0.05, 0.21, 0.26],
  ]
  carve(
    plaster,
    face.map(([, y, z, w, d]) =>
      Array.from({ length: 16 }, (_, i) => {
        const t = (i * Math.PI) / 8
        const c = Math.cos(t)
        return head(new V(w * Math.sin(t), y, z - d * (c > 0 ? c ** 0.69 : c)))
      }),
    ),
  )
  sweep(
    plaster,
    6,
    [
      [0, -0.17, -0.456, 0.065, 0.034],
      [0, -0.126, -0.49, 0.098, 0.108],
      [0, -0.091, -0.506, 0.067, 0.102],
      [0, 0.07, -0.447, 0.045, 0.048],
      [0, 0.118, -0.435, 0.068, 0.04],
    ],
    head,
  )
  for (const s of [-1, 1]) {
    sweep(
      plaster,
      6,
      [
        [s * 0.059, -0.015, -0.415, 0.02, 0.025],
        [s * 0.156, -0.002, -0.4, 0.039, 0.049],
        [s * 0.272, 0.008, -0.337, 0.014, 0.023],
      ],
      head,
    )
    sweep(
      plaster,
      5,
      [
        [s * 0.026, 0.059, -0.45, 0.036, 0.034],
        [s * 0.172, 0.082, -0.423, 0.046, 0.055],
        [s * 0.304, 0.066, -0.328, 0.017, 0.027],
      ],
      head,
    )
    sweep(
      0xc2beb4,
      4,
      [
        [s * 0.073, -0.012, -0.438, 0.005, 0.006],
        [s * 0.155, -0.009, -0.45, 0.009, 0.009],
        [s * 0.251, 0, -0.371, 0.005, 0.005],
      ],
      head,
    )
  }
  for (const y of [-0.228, -0.27]) {
    sweep(
      plaster,
      6,
      [
        [-0.143, -0.25, -0.414, 0.01, 0.018],
        [-0.06, y, -0.452, 0.023, 0.038],
        [0, y - 0.005, -0.457, 0.021, 0.032],
        [0.06, y, -0.452, 0.023, 0.038],
        [0.143, -0.25, -0.414, 0.01, 0.018],
      ],
      head,
    )
  }

  // Broad broken locks stream behind the head, away from the torch.
  sweep(
    hair,
    12,
    [
      [0, -0.34, 0.21, 0.28, 0.21],
      [-0.045, -0.12, 0.24, 0.46, 0.38],
      [-0.05, 0.23, 0.18, 0.53, 0.47],
      [-0.02, 0.42, 0.08, 0.5, 0.51],
      [0, 0.55, 0.03, 0.29, 0.35],
      [0.03, 0.59, -0.03, 0.12, 0.17],
    ],
    head,
  )
  for (const s of [-1, 1]) {
    sweep(
      hair,
      7,
      [
        [0.13, 0.37, -0.344, 0.1, 0.126],
        [s * 0.251, 0.406, -0.24, 0.173, 0.158],
        [s * 0.46, 0.34, 0.06, 0.18, 0.173],
        [s * 0.46 - 0.12, 0.31, 0.491, 0.169, 0.174],
        [s * 0.4 - 0.27, 0.39, 0.83, 0.046, 0.039],
      ],
      head,
    )
    sweep(
      hair,
      7,
      [
        [s * 0.35, 0.16, -0.21, 0.09, 0.09],
        [s * 0.456, 0.063, 0.04, 0.135, 0.153],
        [s * 0.46 - 0.04, 0.052, 0.44, 0.17, 0.128],
        [s * 0.35 - 0.22, 0.09, 0.77, 0.076, 0.03],
      ],
      head,
    )
    sweep(
      hair,
      6,
      [
        [s * 0.31, -0.205, -0.06, 0.062, 0.08],
        [s * 0.39, -0.158, 0.2, 0.134, 0.123],
        [s * 0.35 - 0.14, -0.12, 0.53, 0.139, 0.117],
        [s * 0.26 - 0.23, 0.005, 0.704, 0.033, 0.037],
      ],
      head,
    )
  }

  sweep(
    hair,
    7,
    [
      [0.12, 0.33, -0.408, 0.065, 0.075],
      [-0.124, 0.415, -0.376, 0.105, 0.125],
      [-0.396, 0.339, -0.259, 0.12, 0.116],
      [-0.563, 0.182, 0.128, 0.124, 0.116],
      [-0.65, 0.156, 0.47, 0.101, 0.102],
      [-0.78, 0.274, 0.715, 0.018, 0.022],
    ],
    head,
  )

  p.rod(0xdad9d1, [1, 7.68, -1.12], [1, 8.65, -1.12], 0.099, 10)
  for (const s of [-1, 1]) {
    const y = s > 0 ? 8.028 : 8.309
    sweep(plaster, 8, [
      [1 + s * 0.136, y - 0.182, -1.109, 0.123, 0.114],
      [1 + s * 0.102, y - 0.036, -1.115, 0.132, 0.159],
      [1 + s * 0.069, y + 0.1, -1.132, 0.128, 0.135],
    ])
    for (let i = 0; i < 4; i++) {
      const h = y + 0.093 - i * 0.061
      sweep(plaster, 5, [
        [1 + s * 0.146, h, -1.187, 0.045, 0.055],
        [1 + s * 0.059, h, -1.265, 0.047, 0.048],
        [1 - s * 0.049, h - 0.01, -1.248, 0.039, 0.045],
        [1 - s * 0.106, h - 0.022, -1.18, 0.03, 0.031],
      ])
    }
    sweep(plaster, 6, [
      [1 + s * 0.14, y - 0.088, -1.055, 0.075, 0.059],
      [1 - s * 0.04, y + 0.018, -0.99, 0.068, 0.064],
      [1 - s * 0.119, y + 0.1, -1.116, 0.047, 0.041],
    ])
  }
  sweep(cloth, 10, [
    [1, 8.48, -1.12, 0.11, 0.11],
    [1, 8.578, -1.12, 0.157, 0.157],
    [1, 8.65, -1.12, 0.305, 0.305],
    [1, 8.711, -1.12, 0.32, 0.32],
  ])
  sweep(plaster, 9, [
    [1, 8.688, -1.12, 0.275, 0.27],
    [1.02, 8.841, -1.138, 0.331, 0.298],
    [0.954, 9.058, -1.12, 0.235, 0.212],
    [0.98, 9.18, -1.09, 0.146, 0.139],
    [0.892, 9.314, -1.045, 0.028, 0.025],
  ])
  sweep(plaster, 6, [
    [0.94, 8.708, -1.295, 0.12, 0.08],
    [1.147, 8.865, -1.327, 0.152, 0.102],
    [1.203, 9.01, -1.282, 0.086, 0.072],
    [1.173, 9.177, -1.202, 0.015, 0.015],
  ])
  sweep(plaster, 6, [
    [0.816, 8.724, -1.1, 0.121, 0.134],
    [0.725, 8.897, -1.093, 0.126, 0.15],
    [0.75, 9.031, -1.17, 0.071, 0.055],
    [0.673, 9.118, -1.109, 0.012, 0.016],
  ])
  return p.merge()
}
