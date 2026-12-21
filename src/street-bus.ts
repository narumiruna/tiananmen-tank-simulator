import * as T from "three"
import { parts } from "./camp-parts"

const ivory = 0xe6d9b9
const blue = 0x367491
const rubber = 0x202125
const glass = 0x21333d
const steel = 0x92968c
const amber = 0xec8c30

// A flat panel, optionally with clipped corners. Local +Z faces out.
function panel(width: number, height: number, cut = 0) {
  if (!cut) return new T.PlaneGeometry(width, height)
  const w = width / 2
  const h = height / 2
  const shape = new T.Shape()
  shape.moveTo(-w + cut, -h)
  shape.lineTo(w - cut, -h)
  shape.lineTo(w, -h + cut)
  shape.lineTo(w, h - cut)
  shape.lineTo(w - cut, h)
  shape.lineTo(-w + cut, h)
  shape.lineTo(-w, h - cut)
  shape.lineTo(-w, -h + cut)
  return new T.ShapeGeometry(shape)
}

// Beijing BK652 (short) and BK670 (articulated) street-scene proxies.
// Metres, +X forward, +Z kerb side. Length includes both bumpers.
export function busGeometry(turquoise = false, articulated = false) {
  const p = parts()
  const skirtPaint = turquoise ? 0x318e90 : 0xb83c30
  const belt = turquoise ? blue : skirtPaint
  const half = articulated ? 8.41 : 5.275
  const face = half - 0.125
  const roof = articulated ? 2.92 : 3.02
  const windowTop = roof - 0.237
  const axles = articulated ? [-5.024, 1.23, 6.73] : [-2.68, 2.82]
  const joint = -0.96
  const jointHalf = 0.64

  // Bake the sky tint into the upper glass without a second material.
  function addPanel(geometry: T.BufferGeometry, paint: number) {
    const surface = geometry.toNonIndexed()
    p.add(surface, paint)
    if (paint !== glass) return
    const { position, color } = surface.attributes
    const base = new T.Color(glass)
    const sky = new T.Color(0x46626e)
    const tint = new T.Color()
    for (let i = 0; i < position.count; i++) {
      const reflection = (position.getY(i) - 1.6) / (windowTop - 1.6)
      tint.lerpColors(base, sky, reflection)
      color.setXYZ(i, tint.r, tint.g, tint.b)
    }
  }

  // Bridge successive contours with flat-shaded quads.
  function strip(color: number, a: number[][], b: number[][], open = false) {
    const vertices: number[] = []
    for (let i = 0; i < a.length - (open ? 1 : 0); i++) {
      const j = (i + 1) % a.length
      vertices.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j])
    }
    const g = new T.BufferGeometry()
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3))
    p.add(g, color)
  }

  // Keep the two shells independent, including their gutters and roofs.
  function body(back: number, front: number) {
    const left = back + 0.16
    const right = front - 0.16
    function section(y: number, inset = 0) {
      const a = back + inset
      const b = front - inset
      const z = 1.23 - inset
      return [
        [b - 0.16, y, z],
        [a + 0.16, y, z],
        [a, y, z - 0.16],
        [a, y, -z + 0.16],
        [a + 0.16, y, -z],
        [b - 0.16, y, -z],
        [b, y, -z + 0.16],
        [b, y, z - 0.16],
      ]
    }
    let lower = section(0.42)
    function band(color: number, y: number, inset = 0) {
      const upper = section(y, inset)
      strip(color, lower, upper)
      lower = upper
    }
    // The ends continue around the corners. Build the side skins separately
    // at wheel openings and in individual bays behind the glazing.
    function ends(color: number, y: number) {
      const upper = section(y)
      for (const i of [1, 5]) {
        const cap = [i, i + 1, i + 2, (i + 3) % 8]
        strip(
          color,
          cap.map((k) => lower[k]),
          cap.map((k) => upper[k]),
          true,
        )
      }
      lower = upper
    }
    ends(skirtPaint, 1.15)
    band(ivory, 1.41)
    band(blue, 1.445)
    band(ivory, 1.503)
    band(belt, 1.59)
    ends(ivory, windowTop)
    band(ivory, roof - 0.18)
    band(steel, roof - 0.15, -0.02)
    band(ivory, roof - 0.056, 0.043)
    band(ivory, roof, 0.194)
    const cap = new T.Shape(lower.map(([x, , z]) => new T.Vector2(x, -z)))
    p.add(new T.ShapeGeometry(cap).rotateX(-Math.PI / 2).translate(0, roof, 0), ivory)
    const center = (back + front) / 2
    p.box(0x332f2c, center, 0.785, 0, front - back - 0.04, 0.73, 1.86)

    // Slightly raised centre roof strip and pressed-steel escape hatches.
    p.box(0xc9c4b3, center, roof + 0.009, 0, front - back - 0.72, 0.018, 1.04)
    const hatches = articulated ? 3 : 4
    for (let i = 0; i < hatches; i++) {
      const x = back + 1.06 + ((front - back - 2.12) * i) / (hatches - 1)
      p.box(0x544f47, x, roof + 0.043, 0, 0.78, 0.05, 0.86)
      p.box(0xb9b6a6, x, roof + 0.08, 0, 0.86, 0.032, 0.94)
      for (const offset of [-0.2, 0, 0.2]) {
        p.box(steel, x + offset, roof + 0.098, 0, 0.043, 0.004, 0.73)
      }
    }

    const wheels = axles.filter((x) => x > back && x < front)
    for (const s of [-1, 1]) {
      function side(
        color: number,
        x: number,
        y: number,
        depth: number,
        w: number,
        h: number,
        cut = 0,
      ) {
        addPanel(
          panel(w, h, cut)
            .rotateY(s < 0 ? Math.PI : 0)
            .translate(x, y, s * depth),
          color,
        )
      }

      // The opening, rolled edge and wheel house share the same contour.
      let start = left
      function skirt(end: number) {
        side(skirtPaint, (start + end) / 2, 0.785, 1.23, end - start, 0.73)
        p.add(
          panel(end - start, 0.3)
            .rotateX(Math.PI / 2)
            .translate((start + end) / 2, 0.42, s * 1.08),
          0x332f2c,
        )
      }
      for (const x of wheels) {
        skirt(x - 0.59)
        const edge = Array.from({ length: 11 }, (_, i) => {
          const a = (Math.PI * i) / 10
          return [x + s * 0.59 * Math.cos(a), 0.52 + 0.59 * Math.sin(a), s * 1.23]
        })
        strip(
          skirtPaint,
          edge,
          edge.map(([u, , z]) => [u, 1.15, z]),
          true,
        )
        edge.unshift([x + s * 0.59, 0.42, s * 1.23])
        edge.push([x - s * 0.59, 0.42, s * 1.23])
        strip(
          0x302e2c,
          edge.map(([u, v]) => [u, v, s * 0.93]),
          edge,
          true,
        )
        strip(
          0x4c4740,
          edge,
          edge.map(([u, v]) => [
            x + (u - x) * 1.055,
            v < 0.52 ? v : 0.52 + (v - 0.52) * 1.055,
            s * 1.239,
          ]),
          true,
        )
        start = x + 0.59
        p.box(0x393734, x - 0.575, 0.333, s * 1.055, 0.039, 0.214, 0.275)
        p.rod(rubber, [x, 0.52, s * 0.91], [x, 0.52, s * 1.184], 0.52, 16)
        function disc(color: number, r: number, z: number, dx = 0, dy = 0, segments = 16) {
          p.add(
            new T.CircleGeometry(r, segments)
              .rotateY(s < 0 ? Math.PI : 0)
              .translate(x + dx, 0.52 + dy, s * z),
            color,
          )
        }
        disc(0x393734, 0.42, 1.188)
        disc(steel, 0.33, 1.193)
        disc(0x534f49, 0.274, 1.2)
        disc(0xa7a393, 0.188, 1.21)
        p.rod(0x68645c, [x, 0.52, s * 1.21], [x, 0.52, s * 1.242], 0.09, 10)
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * i) / 3
          disc(0x413b33, 0.023, 1.218, 0.138 * Math.sin(a), 0.138 * Math.cos(a), 6)
        }
      }
      skirt(right)

      function bay(x: number, width: number) {
        side(ivory, x, (windowTop + 1.59) / 2, 1.23, width, windowTop - 1.59)
      }
      function windows(a: number, b: number, count: number) {
        const pitch = (b - a) / count
        for (let i = 0; i < count; i++) {
          const x = a + (i + 0.5) * pitch
          bay(x, pitch)
          const divider = windowTop - 0.245
          side(rubber, x, (windowTop + 1.627) / 2, 1.234, pitch - 0.064, windowTop - 1.627, 0.055)
          side(glass, x, (divider + 1.648) / 2, 1.239, pitch - 0.117, divider - 1.673, 0.036)
          side(0x425861, x, windowTop - 0.133, 1.239, pitch - 0.117, 0.187, 0.023)
          side(0xbab9ac, x, divider, 1.244, pitch - 0.078, 0.03)
          side(steel, x, windowTop - 0.133, 1.244, 0.028, 0.198)
        }
      }

      // Four glazed folding leaves, rubber hinges and a stainless threshold.
      function door(x: number) {
        bay(x, 1.3)
        side(rubber, x, (windowTop + 0.42) / 2, 1.233, 1.29, windowTop - 0.42, 0.025)
        for (const dx of [-0.465, -0.155, 0.155, 0.465]) {
          const u = x + dx
          side(ivory, u, (windowTop + 0.48) / 2, 1.237, 0.286, windowTop - 0.54)
          side(glass, u, (windowTop + 1.52) / 2, 1.242, 0.167, windowTop - 1.74, 0.042)
          side(belt, u, 1.5465, 1.242, 0.286, 0.087)
          side(blue, u, 1.4275, 1.242, 0.286, 0.035)
          side(skirtPaint, u, 0.83, 1.242, 0.286, 0.64)
        }
        p.box(steel, x, 0.438, s * 1.18, 1.3, 0.07, 0.14)
      }
      if (s < 0) {
        // Half bay and opening quarter light alongside the driver's seat.
        if (front === face) {
          windows(left, right - 1.02, articulated ? 4 : 6)
          windows(right - 1.02, right, 1)
          side(steel, right - 0.32, (1.66 + windowTop - 0.245) / 2, 1.244, 0.038, windowTop - 1.905)
        } else windows(left, right, 4)
      } else if (!articulated) {
        windows(left, -1.94, 2)
        door(-1.29)
        windows(-0.64, right - 1.3, 3)
        door(right - 0.65)
      } else if (front === face) {
        windows(left, 3.65, 2)
        door(4.3)
        windows(4.95, right, 2)
      } else {
        door(left + 0.65)
        windows(left + 1.3, right - 1.3, 2)
        door(right - 0.65)
      }
      if (front === face && (s < 0 || articulated)) {
        // Louvres in the engine access panel, just ahead of the steering axle.
        for (let i = 0; i < 5; i++)
          side(0x4b3b32, right - 0.38, 0.591 + i * 0.075, 1.236, 0.57, 0.033)
        side(amber, right - 0.138, 1.283, 1.24, 0.142, 0.059)
      }
      if (back === -face && (!articulated || s < 0))
        side(0xc43b25, left + 0.13, 1.282, 1.24, 0.134, 0.06)
    }
  }

  if (articulated) {
    body(-face, joint - jointHalf)
    body(joint + jointHalf, face)
    // Pleated bellows wrap across the roof as well as down both flanks.
    function hoop(x: number, depth: number) {
      const z = 1.115 + depth
      const y = roof - 0.143 + depth
      return [
        [x, 0.43, z],
        [x, y - 0.13, z],
        [x, y, z - 0.13],
        [x, y, -z + 0.13],
        [x, y - 0.13, -z],
        [x, 0.43, -z],
      ]
    }
    const folds = 10
    const pitch = (2 * jointHalf) / folds
    let ring = hoop(joint - jointHalf, -0.06)
    for (let i = 0; i < folds; i++) {
      const x = joint - jointHalf + pitch * i
      const lip = hoop(x + pitch / 2 - 0.012, 0.112)
      const ridge = hoop(x + pitch / 2 + 0.012, 0.112)
      const valley = hoop(x + pitch, i === folds - 1 ? -0.06 : 0.02)
      strip(0x393634, ring, lip)
      strip(0x53504b, lip, ridge)
      strip(0x252526, ridge, valley)
      ring = valley
    }
  } else body(-face, face)

  function end(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    cut = 0,
    tilt = 0,
  ) {
    addPanel(
      panel(w, h, cut)
        .rotateZ(tilt)
        .rotateY((Math.sign(x) * Math.PI) / 2)
        .translate(x, y, z),
      color,
    )
  }
  // Split windscreen with low-mounted wipers. No route marking.
  const windshield = (windowTop + 1.605) / 2
  end(rubber, face + 0.005, windshield, 0, 2.127, windowTop - 1.605, 0.095)
  end(rubber, -face - 0.005, windshield, 0, 2.056, windowTop - 1.66, 0.084)
  // Cream nose and stamped radiator grille with a small enamel crest.
  end(ivory, face + 0.004, 0.945, 0, 2.14, 0.43)
  end(steel, face + 0.012, 1.052, 0, 1.102, 0.657, 0.056)
  end(0x282c2d, face + 0.018, 1.052, 0, 1.04, 0.605, 0.037)
  for (let i = 0; i < 7; i++) end(0xaaa99e, face + 0.025, 0.785 + i * 0.088, 0, 1.032, 0.03)
  end(steel, face + 0.032, 1.28, 0, 0.228, 0.12, 0.04)
  end(0x992b22, face + 0.038, 1.28, 0, 0.157, 0.074, 0.021)
  for (const s of [-1, 1]) {
    end(glass, face + 0.011, windshield, s * 0.528, 1.006, windowTop - 1.684, 0.061)
    end(glass, -face - 0.011, windshield, s * 0.5, 0.945, windowTop - 1.73, 0.054)
    end(0x484947, face + 0.021, 1.819, s * 0.56 - 0.19, 0.024, 0.538, 0, 0.78)
    end(0x151819, face + 0.025, 2.01, s * 0.56, 0.038, 0.598, 0, 0.32)
    p.rod(
      steel,
      [face - 0.146, windowTop, s * 1.21],
      [face + 0.069, windowTop - 0.074, s * 1.16],
      0.018,
    )
    p.box(rubber, face + 0.072, windowTop - 0.218, s * 1.16, 0.061, 0.292, 0.146, 0, s * 0.27)
    p.box(steel, s * (half - 0.071), 0.546, 0, 0.108, 0.185, 2.4)
    for (const z of [-1.15, 1.15]) p.box(steel, s * (face - 0.06), 0.546, z, 0.12, 0.185, 0.1)
    p.box(rubber, s * (half - 0.016), 0.55, 0, 0.032, 0.073, 2.316)
    p.box(0xb84b32, s * (face + 0.046), 0.671, 0, 0.066, 0.142, 0.401)
    for (const [r, offset, color] of [
      [0.168, 0.015, 0x55544b],
      [0.146, 0.021, steel],
      [0.111, 0.028, 0xffebbf],
    ]) {
      p.add(
        new T.CircleGeometry(r, 16).rotateY(Math.PI / 2).translate(face + offset, 0.972, s * 0.823),
        color,
      )
    }
    end(amber, face + 0.018, 1.257, s * 0.829, 0.171, 0.073, 0.027)
    end(rubber, -face - 0.012, 0.913, s * 0.911, 0.198, 0.424, 0.036)
    end(amber, -face - 0.02, 1.028, s * 0.911, 0.148, 0.113, 0.019)
    end(0xce2520, -face - 0.02, 0.846, s * 0.911, 0.148, 0.193, 0.019)
  }
  const bus = p.merge()
  bus.computeBoundingBox()
  return bus.translate(0, -(bus.boundingBox?.min.y ?? 0), 0)
}
