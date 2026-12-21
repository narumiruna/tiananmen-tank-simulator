import { roads } from "./city"
import { flagZ, monumentZ } from "./terrain"

// Contact rectangles in each model's local X/Z plane. A flag is held up by its pole.
export const campSize = {
  tent: [2.2, 2.3],
  orange: [2.2, 2.3],
  ridge: [3, 4.5],
  canopy: [4.5, 3],
  awning: [2.6, 2.8],
  bamboo: [3.2, 1.8],
  leaflets: [2.5, 1.6],
  fallenBike: [1.9, 1.2],
  provisions: [2.3, 1.55],
  bicycle: [1.9, 0.58],
  tricycle: [2.5, 1.1],
  bus: [10.55, 2.5],
  articulated: [16.82, 2.5],
  divider: [3.2, 0.62],
  flag: [0.14, 0.14],
  banner: [5.6, 0.14],
  aid: [4.5, 0.14],
  goddess: [3.4, 3.4],
} as const
export type CampKind = keyof typeof campSize
export const goddessZ = flagZ + 36

export function isBus(kind: string): kind is "bus" | "articulated" {
  return kind === "bus" || kind === "articulated"
}

export function rigidProp(kind: CampKind) {
  return (
    isBus(kind) ||
    kind === "goddess" ||
    kind === "bicycle" ||
    kind === "fallenBike" ||
    kind === "tricycle" ||
    kind === "divider"
  )
}

// The clear lanes between groups are intentional. Locations are illustrative, not surveyed.
function layout() {
  const items: { kind: CampKind; x: number; z: number; angle: number }[] = []
  function place(kind: CampKind, x: number, z: number, angle = 0) {
    items.push({ kind, x, z, angle })
  }
  function station(x: number, z: number, angle: number) {
    place("canopy", x, z, angle)
    place("aid", x + 1.85 * Math.sin(angle), z + 1.85 * Math.cos(angle), angle)
    place("provisions", x + 3.7 * Math.cos(angle), z - 3.7 * Math.sin(angle), angle)
  }
  // Each group has its own bearing, frontage and row lengths. Stagger the ends
  // and keep the short runs of closely pitched tents visible in the photographs.
  function tents(
    x: number,
    z: number,
    angle: number,
    rows: number[],
    kind: "tent" | "orange" | "ridge" = "tent",
  ) {
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const ridge = kind === "ridge"
    let depth = 0
    for (const [i, count] of rows.entries()) {
      const phase = x * 5 + z + i * 11
      const offset = i ? 1.65 * Math.sin(phase) : 0
      const pitch = (ridge ? 5.15 : 3.34) + 0.27 * Math.cos(phase)
      for (let j = 0; j < count; j++) {
        const bend = Math.sin(phase + j * 2.4)
        const gap = ridge ? 0 : 0.1 * (1 + Math.sin(phase + j))
        const along = offset + (pitch + gap) * (j - (count - 1) / 2)
        const across = depth + 0.44 * bend
        const end = j === 0 || j === count - 1
        const facing = (i % 2 ? Math.PI : 0) + (end && bend > 0.72 ? Math.PI / 2 : 0)
        // Small groups sometimes pitch a different tent at the open end of a row.
        const mixed = end && !ridge && Math.cos(phase + 2 * j) > 0.91
        place(
          mixed ? (kind === "tent" ? "orange" : "tent") : kind,
          x + along * c + across * s,
          z - along * s + across * c,
          angle + facing + bend * (end ? 0.24 : 0.12),
        )
      }
      depth += (ridge ? 6.4 : 4.45) + 0.36 * Math.sin(phase)
    }
  }

  // The two small camps at the starting point leave the practice drive clear.
  place("tent", -15.1, 0.25, 0.32)
  place("tent", -11.7, 0.1, 0.08)
  place("tent", -8.55, -0.38, -0.18)
  place("awning", -5.05, 0.35, -0.54)
  place("tent", -11.82, 4.76, 3.38)
  place("tent", -8.46, 4.21, 2.98)
  place("tent", -4.68, 5.62, -0.78)
  place("flag", -16.9, 2.55, 0.2)
  place("provisions", -15.25, 6.83, -0.57)
  place("bamboo", -15.95, 3.98, 0.29)
  place("leaflets", -11.95, 9.42, -0.16)
  place("fallenBike", -5.88, 2.94, 0.19)
  place("orange", 9.35, 9.17, -0.36)
  place("tent", 12.8, 9.92, -0.15)
  place("orange", 16.11, 9.72, 0.16)
  place("orange", 19.7, 8.38, 1.16)
  place("orange", 14.75, 14.18, 3.69)
  place("tent", 18.56, 13.08, 3.37)
  place("awning", 9.94, 14.64, -0.52)
  place("flag", 8.15, 11.1, -0.2)
  place("provisions", 11.29, 12.34, -0.06)
  place("leaflets", 11.93, 17.34, 0.48)
  place("fallenBike", 20.75, 11.28, -0.49)
  place("banner", -10, 7.8, -0.1)
  place("flag", -5.7, 9, -0.38)
  place("flag", 6.4, 7.5, 0.28)
  place("bicycle", -6.6, 10.2, 0.34)
  place("bicycle", 7.35, 13, -1.12)
  place("provisions", -9, 9.8, 0.32)
  place("provisions", 6.5, 16.4, -0.3)
  place("leaflets", -6.15, 12.72, 0.38)
  place("leaflets", 5.61, 10.38, -0.77)
  place("bamboo", 15.97, 17.83, -0.18)
  place("bicycle", 17.25, 16.04, 0.9)
  place("leaflets", -17.43, 15.54, -0.13)
  station(-20, 12, 0.54)
  place("ridge", -20, 1, 0.38)
  place("ridge", 20, 1, -0.24)
  place("banner", 17, 5.5, 0.2)
  place("articulated", -16, -17, 0.23)
  place("articulated", 16, -45, -0.42)
  place("bus", -31, -58, -0.35)
  place("divider", -4, -11, 0.18)
  place("divider", -7.3, -10.7, -0.02)
  place("bicycle", 2.8, -5, -0.35)
  place("divider", 22.5, -18, -0.7)
  place("flag", -9, -12, 0.4)
  place("tricycle", -3.4, -8.2, 0.4)
  place("tricycle", 12.3, 6, -0.5)

  // Unequal pockets of shelter on either side of the flagpole and statue.
  place("goddess", 0, goddessZ)
  place("flag", -3.1, goddessZ - 2.4, -0.38)
  place("flag", -4.4, goddessZ + 1, 0.23)
  place("flag", 3.8, goddessZ - 3.2, 0.61)
  place("flag", 5.7, goddessZ - 1.5, -0.94)
  place("flag", 6.5, goddessZ + 3.55, 0.52)
  place("banner", -10, goddessZ - 5.2, 2.61)
  place("banner", 12.4, goddessZ - 2.1, 3.34)
  place("bicycle", -7, goddessZ + 0.4, 1.18)
  place("fallenBike", 5.54, goddessZ + 0.25, -0.28)
  place("leaflets", -4.9, 62.9, 0.34)
  tents(-15, 34, 0.23, [2, 4, 3], "orange")
  tents(13.7, 43, -0.4, [3, 4, 2])
  tents(-15, 71, 0.3, [3, 2, 4, 2])
  tents(15.8, 74, -0.28, [4, 3])
  place("awning", 7.48, 72.3, -2.37)
  place("ridge", -5.95, 74.85, -0.49)
  place("bamboo", -16, 65, 0.42)
  place("provisions", 14, 70.4, -0.4)
  place("flag", -18, 67.5, 0.47)
  station(-34, 84, Math.PI / 2)
  station(34, 102, -Math.PI / 2)
  tents(-57, 91, -0.55, [4, 4, 2, 1])
  tents(58, 124, 0.66, [2, 5, 4], "orange")
  tents(-12, 145, -0.4, [2, 4, 4, 2])
  tents(14, 168, 0.38, [4, 3, 1])
  place("awning", 8.3, 175, 2.89)
  place("banner", -56, 87, -0.29)
  place("flag", 66, 122, -0.45)
  place("flag", -21.9, 150.65, -0.54)
  place("provisions", -6.86, 155.1, 0.67)
  place("leaflets", 29.1, 99.5, 1.72)
  place("bamboo", 35.2, 98.08, 0.25)

  // Long canvas shelters follow separate frontages, not mirrored ranks.
  tents(-34, 52, 0.35, [2, 3], "ridge")
  tents(37, 60, -0.72, [3], "ridge")
  tents(-34.25, 132, -0.2, [3, 2], "ridge")
  tents(33, 152, 0.45, [2], "ridge")
  tents(-36, 205, 0.61, [2], "ridge")
  tents(36, 191, -0.13, [3, 1], "ridge")
  place("bicycle", -30, 62, 1.23)
  place("flag", -39, 49, 0.8)
  place("banner", 34.8, 53.96, -0.41)
  place("flag", 39.55, 65.2, 0.18)
  place("fallenBike", -35, 128, 0.14)
  place("banner", -35, 142, 0.19)
  place("bamboo", -39.9, 140.55, -0.4)
  place("flag", 31.7, 195.26, -0.84)
  place("provisions", 29.8, 197.02, 0.54)

  // Leave a winding gap towards the monument and break up the denser banks
  // with side entrances, improvised roofs and places to sort supplies.
  const m = monumentZ - 22
  tents(-14, m - 63, 0.31, [2, 4, 3])
  tents(-14, m - 47, -0.35, [4, 4, 2, 3])
  tents(-18.16, m - 27.2, 0.76, [3, 2])
  tents(14, m - 53, -0.23, [3, 4, 2, 4])
  tents(11, m - 33, 0.51, [2, 4, 2], "orange")
  tents(-14, monumentZ + 35, 0.27, [4, 2, 3], "orange")
  tents(14, monumentZ + 39, -0.62, [3, 4, 3])
  place("banner", -16.2, m - 50.7, -0.52)
  place("banner", 14.8, m - 57, 3.43)
  place("flag", -21.7, m - 50, 0.48)
  place("flag", -7.16, m - 45.42, 1.13)
  place("flag", 19, m - 52, -0.67)
  place("leaflets", -5.2, m - 48.3, 0.67)
  place("leaflets", -19.7, m - 53, 0.23)
  place("fallenBike", 20.6, m - 48.9, -1.35)
  place("provisions", -10.7, m - 26.9, 0.35)
  place("bicycle", 18.65, m - 57.4, -0.11)
  place("leaflets", 8.34, m - 37.46, -0.32)
  place("bamboo", -8.6, m - 37.06, 1.44)
  place("flag", -20, m - 47.5, -0.51)
  place("provisions", 6.48, m - 35.78, 0.23)
  place("flag", 5.8, m - 29, 0.61)
  place("awning", -7, m - 51.5, 2.55)
  place("awning", 5.25, m - 47.18, -2.42)
  place("ridge", 20.8, m - 34.5, 0.74)
  place("tent", -10.8, m - 29.5, 2.5)
  place("tent", -8.9, m - 64.9, 2.81)
  place("orange", -18.9, m - 64.45, 1.08)
  place("awning", -13.58, m - 67.3, 3.47)
  place("flag", -15.61, m - 67.75, -0.46)
  place("leaflets", -10.58, m - 67.58, 0.76)
  place("fallenBike", -17.11, m - 67.18, 0.35)
  place("provisions", -16.45, m - 69.42, -0.33)
  place("orange", -8.22, m - 33.9, 0.41)
  place("orange", -4.86, m - 35.5, 2.62)
  place("tent", -4.19, m - 31.6, -1.02)
  place("tent", -7.05, m - 29.4, 0.12)
  place("leaflets", -5.42, m - 26.64, -0.58)
  place("awning", -8.2, m - 24.86, -2.57)
  place("flag", -5.86, m - 24.36, 0.15)
  place("tent", 3.9, m - 44.05, -2.08)
  place("flag", 2.31, m - 42.27, 0.41)
  place("bicycle", 6.05, m - 38.9, 0.19)
  place("tent", 7.1, m - 55.5, 3.98)
  place("bamboo", -10.5, m - 53.5, 0.22)
  place("leaflets", -4.61, m - 55.3, -0.33)
  place("leaflets", 12.3, m - 59.5, 0.38)
  place("fallenBike", -10.4, m - 49.1, -0.49)
  place("bicycle", 10, m - 58.7, 0.43)
  place("provisions", 17, m - 55.6, -0.24)
  place("provisions", -5.72, m - 45.5, -0.65)
  station(-16.5, m - 14, 2.84)
  station(15.6, m - 11.6, 3.57)
  place("tricycle", -18.4, m - 18, 0.68)
  place("tricycle", 13.4, m - 15.7, -0.23)
  place("leaflets", 17.7, m - 17, 0.28)
  place("flag", -13.7, m - 18.3, 0.46)
  place("bamboo", 19.89, m - 12.27, -0.69)
  place("fallenBike", -14.3, m - 10.8, -0.46)

  tents(-36, monumentZ - 65, -0.57, [4, 4, 3, 1])
  tents(36.5, monumentZ - 61, 0.35, [2, 4, 4, 2], "orange")
  place("awning", -34.3, monumentZ - 53.2, -0.76)
  place("flag", -32.61, monumentZ - 59.9, 0.67)
  place("banner", 36, monumentZ - 65.4, 0.57)
  place("provisions", 30.2, monumentZ - 58.1, -0.66)
  place("leaflets", -31.9, monumentZ - 55.12, 0.56)
  place("bamboo", 38.85, monumentZ - 45.05, 1.33)
  tents(-58, monumentZ - 79, -0.33, [4, 6, 5, 3], "orange")
  tents(-60, monumentZ - 54, 0.43, [4, 5, 4, 6, 2])
  tents(-55, monumentZ - 29, -0.48, [3, 4, 6, 2])
  tents(-65, monumentZ - 8, 0.27, [3, 2])
  tents(58, monumentZ - 72, 0.28, [2, 4, 6, 4])
  tents(61.92, monumentZ - 49.6, -0.62, [5, 4, 2], "orange")
  tents(55, monumentZ - 28, 0.18, [4, 6, 5, 3, 4])
  tents(62, monumentZ - 3, -0.33, [3, 3, 5])
  tents(-35, monumentZ - 24, -0.39, [3, 2], "ridge")
  tents(35, monumentZ - 37, 0.13, [2, 3], "ridge")
  tents(-37, monumentZ + 13, 0.72, [2], "ridge")
  tents(37.1, monumentZ + 20, -0.5, [3], "ridge")
  place("awning", -52.8, monumentZ - 58.33, 0.03)
  place("awning", 53.26, monumentZ - 45.92, -0.43)
  place("awning", 35.7, monumentZ - 27, 0.83)
  place("flag", 56.6, monumentZ - 51.95, -0.64)
  place("flag", 62, monumentZ - 31, 1.07)
  place("flag", -52, monumentZ - 25, 0.54)
  place("banner", -56, monumentZ - 34, -0.37)
  place("banner", 57.7, monumentZ - 32, 0.14)
  place("banner", -33, monumentZ - 28, -0.55)
  place("bicycle", 40, monumentZ - 35, 0.27)
  place("provisions", -51.8, monumentZ - 33.1, -0.3)
  place("bamboo", 39.66, monumentZ - 27.26, 1.16)
  place("fallenBike", -51.1, monumentZ - 55.25, 0.42)
  place("leaflets", 51, monumentZ - 34, 0.29)
  for (const side of [-1, 1]) {
    for (const z of [35, 80, 161, 233, 272, 311, 366, 437, 611, 690]) {
      const x = side * (92 + 11 * Math.cos(z))
      place("bicycle", x, z, 0.8)
      place("bicycle", x + 1.1, z + 0.2, 1.03)
      if (z < 320) place("flag", x + 1.7, z + 1.5, 0.62 * side)
    }
  }

  // Staggered buses and displaced panels at Dongdan and the Beijing Hotel approach.
  for (const [x, z] of [
    [1754, -41],
    [1060, -40],
  ]) {
    place("bus", x - 9, z - 11, 0.56)
    place("bus", x - 6, z + 13, -0.97)
    place("bus", x + 8, z - 7, 0.41)
    place("divider", x - 10, z + 2, 0.71)
    place("divider", x - 13, z + 3.4, -0.12)
    place("divider", x + 1, z - 11, -1.04)
    place("bicycle", x - 12, z - 5, 0.84)
    place("tricycle", x - 18, z + 13, -0.27)
  }

  // Follow the actual road tangents, on alternating verges. Keep narrow streets and
  // junctions passable. The bus barricades are concentrated on Chang'an Avenue.
  for (const [road, { width, points }] of roads.entries()) {
    let next = 68 + (road % 4) * 12
    let n = 0
    for (let i = 1; i < points.length; i++) {
      const [sx, sz] = points[i - 1]
      const dx = points[i][0] - sx
      const dz = points[i][1] - sz
      const length = Math.hypot(dx, dz)
      const angle = -Math.atan2(dz, dx)
      for (; next < length; next += road < 2 ? 145 : 182) {
        const x = sx + (next * dx) / length
        const z = sz + (next * dz) / length
        if (Math.abs(x) < 140 && z < 700) continue
        const side = (road + n++) % 2 ? 1 : -1
        const edge = width / 2 - 2.8
        function along(kind: CampKind, distance: number, offset: number, yaw = 0) {
          place(
            kind,
            x + (dx * distance - dz * side * offset) / length,
            z + (dz * distance + dx * side * offset) / length,
            angle + yaw,
          )
        }
        along(n % 3 === 0 ? "tricycle" : "bicycle", 0, edge, 0.24 * side)
        if (n % 3 !== 0) along("bicycle", 2.3, edge, -0.18)
        if (width >= 18) {
          along("divider", -5, edge - 1.5, 0.26 * side)
          along("divider", -8.3, edge - 1.9, -0.04)
        }
        if (road < 2 || (width >= 36 && n % 3 === 1)) {
          const long = road < 2 && n % 3 !== 0
          along(long ? "articulated" : "bus", 12, edge - 4, side * (n % 3 === 0 ? 1.05 : 0.32))
          along("divider", long ? 23 : 20, edge - 4, 0.45)
          if (road < 2 && n % 3 === 1) along("bus", -7, 9.6, -1.15 * side)
        }
        if (width >= 24 && n % 2 === 1) {
          along("flag", -12, edge, 0.7)
          along("banner", -16, edge, side > 0 ? Math.PI : 0)
        }
      }
      next -= length
    }
  }
  return items
}

export const camp = layout()
