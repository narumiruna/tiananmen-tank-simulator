export const gardens = [-38, 38]
export const gardenBed = { width: 7.9, length: 54.8 }
export const gardenPaths = gardens.map((x) => x - Math.sign(x) * 5.6)
export const gardenZ = -10
export const bridgeNorth = -98
export const bridgeSouth = -79.5
export const bridgeLength = bridgeSouth - bridgeNorth
export const bridges = [-26, -13, 0, 13, 26].map((x) => ({ x, width: x === 0 ? 9.9 : 6.2 }))
export const approachWidth = 60

export function deckHeight(z: number) {
  if (z <= bridgeNorth || z >= bridgeSouth) return 0
  return 0.66 * Math.sin((Math.PI * (z - bridgeNorth)) / bridgeLength)
}

const level = { height: 0, tilt: 0 }

// Span the contact patch so the body starts to climb as its leading edge reaches
// the deck. Tilt about world X; the same surface also supports sideways turns.
export function groundAt(x: number, z: number, halfSpan: number) {
  if (z >= bridgeSouth + halfSpan || z <= bridgeNorth - halfSpan) return level
  if (!bridges.some((bridge) => Math.abs(x - bridge.x) <= bridge.width / 2)) return level
  const north = deckHeight(z - halfSpan)
  const south = deckHeight(z + halfSpan)
  return {
    height: Math.max(deckHeight(z), (north + south) / 2),
    tilt: Math.atan2(north - south, 2 * halfSpan),
  }
}
