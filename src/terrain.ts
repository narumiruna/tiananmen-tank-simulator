const gardenOffset = 38
export const gardens = [-gardenOffset, gardenOffset]
export const gardenBed = {
  width: 7.9,
  length: 54.8,
  edge: 0.24,
  curb: 0.336,
  soil: 0.57,
  topsoil: 0.08,
}
export const gardenPaths = gardens.map((x) => x - Math.sign(x) * 5.6)
export const gardenZ = -10
export const riverBeds = [-1, 1].flatMap((side) =>
  [7.25, 19.5, 39.5].map((x) => ({ x: side * x, z: -90, width: x === 39.5 ? 14 : 4.7 })),
)
export const bridgeNorth = -119
export const bridgeSouth = -79.5
export const bridgeLength = bridgeSouth - bridgeNorth
export const bridges = [-26, -13, 0, 13, 26].map((x) => ({ x, width: x === 0 ? 9.9 : 6.2 }))
export const approachWidth = 60

export const flagZ = 34
export const flagBaseSize = 9
export const flagPoleRadius = 0.136
export const monumentZ = 299
export const monumentBaseSize = 20
// Lower terrace, below the square upper flight. The notched corners give
// the platform its lobed outline, with a landing at each compass point.
export const terrace = { width: 50.44, length: 61.5, inset: 5, count: 9, run: 0.36, rise: 0.17 }
export const terraceHeight = terrace.count * terrace.rise
export const monumentHeight = 37.94
export const qianmenSite = { z: 745, width: 95, length: 31.45, height: 43.65 }
export const halls = [
  { side: -1, width: 206, length: 336, height: 46.5 },
  { side: 1, width: 149, length: 313, height: 39.83 },
]
export const monumentCore = { width: 12, length: 12 * 0.77 }
export const flagSteps = { count: 4, rise: 0.3, run: 0.3 }
export const monumentSteps = { count: 6, rise: 0.38, run: 0.5 }
export const hallSteps = {
  count: 9,
  rise: 0.33,
  run: 0.48,
  start: 226,
  depth: 9,
  z: 255,
  length: 150,
}

export function deckHeight(z: number) {
  if (z <= bridgeNorth || z >= bridgeSouth) return 0
  return 0.66 * Math.sin((Math.PI * (z - bridgeNorth)) / bridgeLength)
}

const level = { height: 0, tilt: 0, roll: 0 }

// Prints sit on individual treads. The vehicle spans several treads, so use
// a continuous slope between the bottom edge and the top landing for it.
function elevation(steps: typeof flagSteps, depth: number, smooth: boolean) {
  if (depth < 0) return 0
  const treads = depth / steps.run
  const climbed = smooth ? (treads * steps.count) / (steps.count - 1) : Math.floor(treads) + 1
  return Math.min(steps.count, climbed) * steps.rise
}

export function gardenDepth(x: number, z: number) {
  return Math.min(
    gardenBed.width / 2 - Math.abs(Math.abs(x) - gardenOffset),
    gardenBed.length / 2 - Math.abs(z - gardenZ),
  )
}

export function inFlowerBed(x: number, z: number) {
  return (
    gardenDepth(x, z) >= 0 ||
    riverBeds.some((bed) => Math.abs(x - bed.x) <= bed.width / 2 && Math.abs(z - bed.z) <= 1.6)
  )
}

function plazaHeight(x: number, z: number, smooth: boolean) {
  const depth = gardenDepth(x, z)
  if (depth >= 0) {
    if (smooth) return gardenBed.soil * Math.min(1, depth / 0.5)
    return depth < gardenBed.edge ? gardenBed.curb : gardenBed.soil
  }
  const side = Math.abs(x)
  if (
    side >= hallSteps.start &&
    side <= hallSteps.start + hallSteps.depth &&
    Math.abs(z - hallSteps.z) <= hallSteps.length / 2
  )
    return elevation(hallSteps, side - hallSteps.start, smooth)
  if (side > terrace.width / 2) return 0
  const flag = flagBaseSize / 2 - Math.max(side, Math.abs(z - flagZ))
  if (flag >= 0) return elevation(flagSteps, flag, smooth)
  const along = Math.abs(z - monumentZ)
  const xEdge = terrace.width / 2 - side
  const zEdge = terrace.length / 2 - along
  const lower = Math.min(xEdge, zEdge, Math.max(xEdge, zEdge) - terrace.inset)
  const upper = monumentBaseSize / 2 - Math.max(side, along)
  return elevation(terrace, lower, smooth) + elevation(monumentSteps, upper, smooth)
}

// Span the contact patch so the body starts to climb as its leading edge reaches
// the deck. Tilt about world X; the same surface also supports sideways turns.
export function groundAt(x: number, z: number, halfSpan: number) {
  if (z >= bridgeSouth + halfSpan) {
    const height = plazaHeight(x, z, false)
    return height ? { ...level, height } : level
  }
  if (z <= bridgeNorth - halfSpan) return level
  if (!bridges.some((bridge) => Math.abs(x - bridge.x) <= bridge.width / 2)) return level
  const north = deckHeight(z - halfSpan)
  const south = deckHeight(z + halfSpan)
  return {
    height: Math.max(deckHeight(z), (north + south) / 2),
    tilt: Math.atan2(north - south, 2 * halfSpan),
    roll: 0,
  }
}

export function vehicleGround(
  x: number,
  z: number,
  heading: number,
  halfLength: number,
  halfWidth: number,
) {
  if (z < bridgeSouth + halfLength) return groundAt(x, z, halfLength)
  const c = Math.cos(heading)
  const s = Math.sin(heading)
  function corner(forward: number, right: number) {
    return plazaHeight(x + forward * s + right * c, z - forward * c + right * s, true)
  }
  const fl = corner(halfLength, -halfWidth)
  const fr = corner(halfLength, halfWidth)
  const bl = corner(-halfLength, -halfWidth)
  const br = corner(-halfLength, halfWidth)
  const center = plazaHeight(x, z, true)
  if (!(fl || fr || bl || br || center)) return level

  // Fit the slope to both tracks, then rotate it into world axes. Support the
  // body on the higher diagonal or the crest when it straddles a corner.
  const forward = (fl + fr - bl - br) / (4 * halfLength)
  const right = (fr + br - fl - bl) / (4 * halfWidth)
  const east = forward * s + right * c
  const north = forward * c - right * s
  return {
    height: Math.max(center, (fl + br) / 2, (fr + bl) / 2),
    tilt: Math.atan2(north, Math.hypot(1, east)),
    roll: Math.atan(east),
  }
}
