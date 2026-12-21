import { campSize, isBus } from "./camp-layout"
import { cityClear } from "./city"
import { footprint, hullHalfLength, hullHalfWidth } from "./footprint"
import type { Position, Prop, Simulation } from "./game"
import { groundAt } from "./terrain"

// Contact and inward normal in coach coordinates. A dent travels with the coach.
export type Dent = Position & { nx: number; nz: number; depth: number }

export function busDent(prop: Prop, point: Position, depth: number): Dent {
  const half = isBus(prop.kind) ? campSize[prop.kind][0] / 2 : 0
  const c = Math.cos(prop.angle ?? 0)
  const s = Math.sin(prop.angle ?? 0)
  const dx = point.x - prop.x
  const dz = point.z - prop.z
  const x = dx * c - dz * s
  const z = dx * s + dz * c
  if (Math.abs(x) - half > Math.abs(z) - 1.25) {
    const nx = x > 0 ? -1 : 1
    return { x: -nx * half, z: Math.max(-1.25, Math.min(1.25, z)), nx, nz: 0, depth }
  }
  const nz = z > 0 ? -1 : 1
  return { x: Math.max(-half, Math.min(half, x)), z: -nz * 1.25, nx: 0, nz, depth }
}

// Minimum separating translation of the coach, not the direction of the tank.
// Sliding parallel to a panel must not drag the entire bus along with the hull.
function separation(car: Simulation, bus: Prop, half: number, angle: number) {
  const dx = bus.x - car.x
  const dz = bus.z - car.z
  const body = footprint(car.heading + angle)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  let overlap = Infinity
  let nx = 0
  let nz = 0
  function axis(x: number, z: number, reach: number) {
    const offset = dx * x + dz * z
    const distance = reach - Math.abs(offset)
    if (distance >= overlap) return
    overlap = distance
    nx = offset < 0 ? -x : x
    nz = offset < 0 ? -z : z
  }
  axis(c, -s, half + body.halfX)
  axis(s, c, 1.25 + body.halfZ)
  const a = Math.cos(car.heading)
  const b = Math.sin(car.heading)
  const along = Math.abs(a * c - b * s)
  const across = Math.abs(b * c + a * s)
  axis(a, b, hullHalfWidth + half * along + 1.25 * across)
  axis(-b, a, hullHalfLength + half * across + 1.25 * along)
  return { nx, nz, overlap }
}

function room(car: Simulation, bus: Prop, x: number, z: number, angle: number, half: number) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  for (const u of [-half, 0, half]) {
    for (const v of [-1.25, 1.25]) {
      const px = x + u * c + v * s
      const pz = z - u * s + v * c
      if (!cityClear(px, pz, 0) || groundAt(px, pz, 0).height) return false
    }
  }
  return !car.props.some(
    (other) => other !== bus && isBus(other.kind) && busTouches(x, z, angle, half, other),
  )
}

export function busTouches(x: number, z: number, angle: number, half: number, other: Prop) {
  const dx = other.x - x
  const dz = other.z - z
  if (Math.abs(dx) > 18 || Math.abs(dz) > 18) return false
  const yaw = other.angle ?? 0
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const [w, d] =
    other.kind === "crate"
      ? other.practiceShed
        ? [3.35, 2.08]
        : [1.21, 1.21]
      : other.kind === "cone"
        ? [0.52, 0.52]
        : campSize[other.kind]
  return footprint(yaw - angle, half, 1.25).touches(dx * c - dz * s, dx * s + dz * c, w / 2, d / 2)
}

// The corner of a diagonal hull contacts a different bay than its centre.
// Blend the two corners at near-square incidence, where a whole edge touches.
function contactPoint(car: Simulation, nx: number, nz: number) {
  const c = Math.cos(car.heading)
  const s = Math.sin(car.heading)
  const right = hullHalfWidth * Math.min(1, Math.max(-1, (nx * c + nz * s) * 8))
  const forward = hullHalfLength * Math.min(1, Math.max(-1, (nx * s - nz * c) * 8))
  return { x: car.x + c * right + s * forward, z: car.z + s * right - c * forward }
}

// Quasi-static push: tyres scrub sideways, roll more easily lengthwise and
// an off-centre load turns the chassis. Never move through a second coach.
export function pushBus(car: Simulation, bus: Prop, restoring: boolean) {
  if (!isBus(bus.kind)) return
  const half = campSize[bus.kind][0] / 2
  const angle = bus.angle ?? 0
  const hit = separation(car, bus, half, angle)
  if (hit.overlap < 0) return
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const cross = hit.nx * s + hit.nz * c
  const along = hit.nx * c - hit.nz * s
  const heading = car.slideHeading ?? car.heading
  const normalSpeed = Math.abs(
    car.speed * (Math.sin(heading) * hit.nx - Math.cos(heading) * hit.nz),
  )
  const point = restoring ? car : contactPoint(car, hit.nx, hit.nz)
  const dent = busDent(
    bus,
    point,
    restoring ? 0.48 : Math.min(1, 0.055 + (normalSpeed / 12) ** 1.5),
  )
  const lever = dent.z * along - dent.x * cross
  const yaw = restoring ? 0 : (1.8 * lever * hit.overlap) / (half * half + 1.8 * lever * lever)
  const turn = angle + yaw
  const remaining = yaw ? separation(car, bus, half, turn) : hit
  const travel = Math.max(0, remaining.overlap) + 0.00001
  let x = bus.x + travel * remaining.nx
  let z = bus.z + travel * remaining.nz
  if (!room(car, bus, x, z, turn, half)) {
    if (!restoring) {
      // A trapped panel can still buckle. Keep one impact until the tank backs off.
      if (bus.pushing) return "blocked"
      bus.dent = dent
      bus.pushing = true
      bus.crushed = true
      return "pinned"
    }
    // A saved pose can be on the kerb side of the parked bus. Prefer
    // clearing the hull towards the other side over clipping a wall.
    const back = travel + 2 * ((bus.x - car.x) * hit.nx + (bus.z - car.z) * hit.nz)
    const oppositeX = bus.x - back * hit.nx
    const oppositeZ = bus.z - back * hit.nz
    if (room(car, bus, oppositeX, oppositeZ, turn, half)) {
      x = oppositeX
      z = oppositeZ
    }
  }
  bus.x = x
  bus.z = z
  bus.angle = turn
  const previous = bus.dent
  const first = !previous || !bus.pushing
  if (first) {
    bus.dent = dent
    if (!restoring) car.speed *= 1 - ((bus.kind === "articulated" ? 0.29 : 0.22) * normalSpeed) / 12
  } else {
    previous.depth = Math.min(1, previous.depth + hit.overlap * 0.11)
  }
  if (!restoring) {
    car.speed *= Math.exp(-travel * (0.07 + 0.16 * Math.abs(cross)))
    car.pushNormal = { x: hit.nx, z: hit.nz }
  }
  bus.pushing = !restoring
  bus.crushed = true
  return first ? "impact" : "pushing"
}
