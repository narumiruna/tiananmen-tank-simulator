export const startHeading = Math.PI / 6
export const startZ = 12
export const trackOffset = 1.32
export const limits = { west: -83, east: 83, north: -68, south: 126 }
export const lamps = [-61, -34, -7, 20, 47, 74, 101, 128].flatMap((z) =>
  [-1, 1].map((side) => ({ x: side * 46, z })),
)
export const monumentZ = 85
export const flagZ = 34
export const gardens = [-38, 38]
export const gardenPaths = gardens.map((x) => x - Math.sign(x) * 5.6)
export const gardenZ = -10
export const maxSpeed = 12

export type Position = { x: number; z: number }
export type Prop = Position & { kind: "crate" | "cone"; crushed: boolean; practiceShed?: boolean }
export type Drive = { forward: number; turn: number; brake: boolean }

export function createProps() {
  const props: Prop[] = []
  function add(x: number, z: number, kind: Prop["kind"]) {
    props.push({ x, z, kind, crushed: false })
  }
  // The right and left tracks meet different props on the first straight drive.
  function onPath(distance: number, side: number, kind: Prop["kind"]) {
    const offset = side * trackOffset
    add(
      distance * Math.sin(startHeading) + offset * Math.cos(startHeading),
      startZ - distance * Math.cos(startHeading) + offset * Math.sin(startHeading),
      kind,
    )
  }
  onPath(14, 1, "crate")
  onPath(20, -1, "cone")
  for (const [x, z] of [
    [-7, 5],
    [16, -24],
    [-21, -30],
    [-8, -52],
    [5, 40],
    [-26, 53],
    [57, 12],
    [-60, -12],
    [37, 106],
  ]) {
    add(x, z, "crate")
    add(x - 1.35, z - 0.5, "crate")
    add(x + 1.6, z + 0.4, "cone")
  }
  for (const [x, z] of [
    [-9.8, 2],
    [6.9, 6],
    [10.5, 3],
    [-12, 0],
    [-16, -6],
    [4, -32],
    [-1, -34],
    [-6, -36],
  ])
    add(x, z, "cone")
  props.push({ x: 12, z: -15, kind: "crate", crushed: false, practiceShed: true })
  return props
}

export function contact(car: Position & { heading: number }, prop: Prop) {
  if (prop.practiceShed) return false
  const dx = prop.x - car.x
  const dz = prop.z - car.z
  const c = Math.cos(car.heading)
  const s = Math.sin(car.heading)
  const along = dx * s - dz * c
  const across = Math.abs(dx * c + dz * s)
  const radius = prop.kind === "crate" ? 0.5 : 0.225
  const gap = Math.max(0, Math.abs(across - trackOffset) - 0.34)
  return Math.hypot(gap, Math.max(0, Math.abs(along) - 2.26)) <= radius
}

function clear(x: number, z: number) {
  if (x < limits.west || x > limits.east || z < limits.north || z > limits.south) return false
  if (Math.abs(x) < 7 && Math.abs(z - flagZ) < 7) return false
  if (Math.abs(z - gardenZ) < 30.5) {
    if (gardens.some((garden) => Math.abs(x - garden) < 6.9)) return false
    if (gardenPaths.some((path) => Math.abs(x - path) < 4.6)) return false
  }
  if (Math.abs(x) < 13 && Math.abs(z - monumentZ) < 13) return false
  return !lamps.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 3.65 ** 2)
}

function approach(value: number, target: number, step: number) {
  return value + Math.max(-step, Math.min(step, target - value))
}

export class Simulation {
  x = 0
  z = startZ
  heading = startHeading
  azimuth = 0.8
  speed = 0
  turnRate = 0
  left = 0
  right = 0
  props = createProps()

  reset() {
    Object.assign(this, new Simulation())
  }

  breakProp(index: number) {
    const prop = this.props[index]
    if (!prop || prop.crushed) return false
    prop.crushed = true
    return true
  }

  step(input: Drive, seconds: number, crush: (index: number) => void) {
    // Keep even a slow frame from stepping over the edge of a prop.
    if (seconds <= 0) return
    const steps = Math.ceil(seconds * 90)
    const dt = seconds / steps
    for (let i = 0; i < steps; i++) {
      const target = input.brake ? 0 : input.forward * (input.forward < 0 ? 6 : maxSpeed)
      const decelerating = input.brake || target * this.speed < 0
      this.speed = approach(this.speed, target, dt * (decelerating ? 10 : target ? 4.7 : 3.7))
      this.turnRate = approach(
        this.turnRate,
        input.turn * (1.14 - Math.abs(this.speed) * 0.046),
        4.2 * dt,
      )
      const rotation = this.turnRate * dt
      this.heading += rotation
      let distance = this.speed * dt
      const x = this.x + distance * Math.sin(this.heading)
      const z = this.z - distance * Math.cos(this.heading)
      if (clear(x, z)) {
        this.x = x
        this.z = z
      } else {
        this.speed = 0
        distance = 0
      }
      if (!distance && !rotation) continue
      this.left += distance + rotation * trackOffset
      this.right += distance - rotation * trackOffset
      this.props.forEach((prop, index) => {
        if (contact(this, prop) && this.breakProp(index)) crush(index)
      })
    }
  }
}
