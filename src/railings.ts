import type { Simulation } from "./game"
import { bridgeLength, bridgeNorth, bridges, gardenPaths, gardenZ } from "./terrain"

export const panels = {
  avenue: { length: 2.31, depth: 0.11 },
  garden: { length: 2.25, depth: 0.18 },
  end: { length: 3.02, depth: 0.22 },
  bridge: { length: bridgeLength / 11, depth: 0.42 },
}

export type Rail = { kind: keyof typeof panels; x: number; z: number }

function layout() {
  const rails: Rail[] = []
  for (let i = -55; i < 55; i++) {
    rails.push({ kind: "avenue", x: (i + 0.5) * panels.avenue.length, z: -73 })
  }
  for (const path of gardenPaths) {
    const x = path - Math.sign(path) * 1.48
    for (let i = -12; i < 12; i++) {
      rails.push({ kind: "garden", x, z: gardenZ + (i + 0.5) * panels.garden.length })
    }
    for (const edge of [-27, 27]) rails.push({ kind: "end", x: path, z: gardenZ + edge })
  }
  for (const bridge of bridges) {
    for (const side of [-1, 1]) {
      const x = bridge.x + side * (bridge.width / 2 - 0.16)
      for (let i = 0; i < 11; i++) {
        rails.push({ kind: "bridge", x, z: bridgeNorth + (i + 0.5) * panels.bridge.length })
      }
    }
  }
  return rails
}

export const railings = layout()

export function alongZ(rail: Rail) {
  return rail.kind === "garden" || rail.kind === "bridge"
}

// Test the rectangular body, including the space between tracks, against each
// nearby panel on both world axes and both vehicle axes. Pivots count too.
export function collideWithRails(car: Simulation) {
  const c = Math.cos(car.heading)
  const s = Math.sin(car.heading)
  const absCos = Math.abs(c)
  const absSin = Math.abs(s)
  const halfWidth = 1.75
  const halfLength = 3.05
  for (const rail of railings) {
    const dx = rail.x - car.x
    const dz = rail.z - car.z
    if (Math.abs(dx) > 5.1 || Math.abs(dz) > 5.1 || car.brokenRails.has(rail)) continue
    const { length, depth } = panels[rail.kind]
    const vertical = alongZ(rail)
    const w = (vertical ? depth : length) / 2
    const d = (vertical ? length : depth) / 2
    if (Math.abs(dx) > w + halfWidth * absCos + halfLength * absSin) continue
    if (Math.abs(dz) > d + halfWidth * absSin + halfLength * absCos) continue
    if (Math.abs(dx * c + dz * s) > halfWidth + w * absCos + d * absSin) continue
    if (Math.abs(dx * s - dz * c) > halfLength + w * absSin + d * absCos) continue
    car.brokenRails.set(rail, Math.sign(vertical ? -dx : dz) || 1)
  }
}
