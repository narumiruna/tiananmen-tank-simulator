import { dimensions, type Face, wheelFaces, wheelSize, wheelsPerSide } from "./design"

export type SurfacePoint = { face: Face; x: number; y: number }
export type Sheet = "body" | "upper" | "barrel" | "wheels"
export const bodyFaces: Face[] = ["right", "top", "left"]

// The side views unfold onto opposite edges of the deck. Rotate the far side
// half a turn so text reads normally when viewed from that side.
const [width, side] = dimensions.left
const deck = dimensions.top[1]
// Transparent gutters keep filtered samples inside each wheel's own tile.
const gutter = 16
const tile = wheelSize + gutter * 2
export const sheetSize: Record<Sheet, [number, number]> = {
  body: [width, side * 2 + deck],
  upper: dimensions.upper,
  barrel: dimensions.barrel,
  wheels: [tile * wheelsPerSide, tile * 2],
}

export function origin(face: Face) {
  switch (face) {
    case "right":
      return { x: width, y: side, sign: -1 }
    case "left":
      return { x: 0, y: side + deck, sign: 1 }
    case "top":
      return { x: 0, y: side, sign: 1 }
    case "upper":
    case "barrel":
      return { x: 0, y: 0, sign: 1 }
    default: {
      const index = wheelFaces.indexOf(face)
      return {
        x: gutter + (index % wheelsPerSide) * tile,
        y: gutter + Math.floor(index / wheelsPerSide) * tile,
        sign: 1,
      }
    }
  }
}

export function localPoint(sheet: Sheet, u: number, v: number): SurfacePoint {
  const [w, h] = sheetSize[sheet]
  const x = u * w
  const y = v * h
  if (sheet === "barrel") return { face: sheet, x, y: (y + h) % h }
  if (sheet === "upper") return { face: sheet, x, y }
  if (sheet === "wheels") {
    const face = wheelFaces[Math.floor(y / tile) * wheelsPerSide + Math.floor(x / tile)]
    return { face, x: (x % tile) - gutter, y: (y % tile) - gutter }
  }
  const face = y < side ? "right" : y < side + deck ? "top" : "left"
  const offset = origin(face)
  return { face, x: (x - offset.x) * offset.sign, y: (y - offset.y) * offset.sign }
}

// Kestrel uses local Z along its length and X across. Measure the outside
// profile over the shoulder and down the flank, not just its top projection.
export function wrapUV(sheet: "body" | "upper", x: number, y: number, z: number) {
  if (sheet === "upper") {
    const dz = z - 0.05
    const r = Math.hypot(x, dz)
    // Unroll the rounded shell radially, including the lip below its widest ring.
    const drop = Math.max(0, 0.914 - y) * 0.89 + Math.max(0, 0.224 - y) * 1.9
    const raised = Math.max(0, y - 1.038)
    const scale = (1 + drop / Math.max(0.1, r) - 0.75 * raised) / 5.6
    return [0.5 + dz * scale, 0.5 - x * scale]
  }
  const across = Math.abs(x)
  const shoulder = 1.27
  const flank = Math.min(1, across / shoulder)
  // Keep the narrow projecting rims in line with the body below them.
  const distance = Math.min(across, 1.66) + Math.max(0, 1.73 - y) * flank
  const offset =
    distance < shoulder
      ? (distance / shoulder) * (deck / 2)
      : deck / 2 + (distance - shoulder) * (side / 1.3)
  const end = Math.sign(z) * Math.max(0, Math.abs(z) - 2.1) * Math.max(0, 1.61 - y) * (1 - flank)
  return [0.5 + (z + end) / 6.42, 0.5 - (Math.sign(x) * offset) / sheetSize.body[1]]
}
