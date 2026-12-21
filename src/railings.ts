import type { footprint } from "./footprint"
import type { Simulation } from "./game"
import { bridgeLength, bridgeNorth, bridges, gardenPaths, gardenZ, monumentZ } from "./terrain"

export const panels = {
  avenue: { length: 2.31, depth: 0.11 },
  garden: { length: 2.25, depth: 0.18 },
  end: { length: 3.02, depth: 0.22 },
  monument: { length: 1.44, depth: 0.25 },
  bridge: { length: bridgeLength / 11, depth: 0.42 },
}

export type Rail = { kind: keyof typeof panels; x: number; z: number; vertical?: boolean }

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
  for (const side of [-1, 1]) {
    for (let i = -5; i < 5; i++) {
      const along = (i + 0.5) * panels.monument.length
      rails.push({ kind: "monument", x: along, z: monumentZ + side * 7.2 })
      rails.push({ kind: "monument", x: side * 7.2, z: monumentZ + along, vertical: true })
    }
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
const longestHalfPanel = Math.max(...Object.values(panels).map(({ length }) => length / 2))

export function alongZ(rail: Rail) {
  return rail.kind === "garden" || rail.kind === "bridge" || rail.vertical === true
}

export function collideWithRails(car: Simulation, body: ReturnType<typeof footprint>) {
  const reachX = body.halfX + longestHalfPanel
  const reachZ = body.halfZ + longestHalfPanel
  for (const rail of railings) {
    const dx = rail.x - car.x
    const dz = rail.z - car.z
    if (Math.abs(dx) > reachX || Math.abs(dz) > reachZ || car.brokenRails.has(rail)) continue
    const { length, depth } = panels[rail.kind]
    const vertical = alongZ(rail)
    const w = (vertical ? depth : length) / 2
    const d = (vertical ? length : depth) / 2
    if (!body.touches(dx, dz, w, d)) continue
    car.brokenRails.set(rail, Math.sign(vertical ? -dx : dz) || 1)
  }
}
