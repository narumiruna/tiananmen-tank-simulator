import { busDent, busTouches, type Dent, pushBus } from "./bus-contact"
import { type CampKind, camp, campSize, isBus } from "./camp-layout"
import { cityClear } from "./city"
import { flowers, plazaBeds } from "./flowers"
import { footprint } from "./footprint"
import { collideWithRails, type Rail } from "./railings"
import {
  approachWidth,
  bridgeNorth,
  bridgeSouth,
  bridges,
  flagPoleRadius,
  flagZ,
  gardenBed,
  gardenZ,
  hallSteps,
  monumentCore,
  monumentZ,
  vehicleGround,
} from "./terrain"

export {
  flagBaseSize,
  flagZ,
  gardenPaths,
  gardens,
  gardenZ,
  monumentBaseSize,
  monumentZ,
} from "./terrain"

export const startHeading = Math.PI / 6
export const startZ = 12
export const trackOffset = 1.32
export const trackHalfWidth = 0.375
export const trackHalfLength = 2.26
export const coneHalfWidth = 0.26
export const shedWalls = { width: 3.35, depth: 2.08 }
const brakeRate = 10
const stepsPerSecond = 90
const contactReach = 13
const hallEdge = hallSteps.start + hallSteps.depth
const northBody = footprint(0)
// Local plaza contacts only: the hall faces and the stops on the central axis.
export const limits = {
  west: -hallEdge,
  east: hallEdge,
  north: bridgeNorth + 3.6,
  south: 470 - northBody.halfZ,
}
export const lampBaseRadius = 0.52
function plazaLights(z: number) {
  return [-1, 1].map((side) => ({ x: side * 46, z }))
}
export const lamps = [
  ...[-61, -34, -7, 20, 47, 74, 101, 128].flatMap(plazaLights),
  ...[-114, -88, -62, -36.4, 36.4, 62, 88, 114].map((x) => ({ x, z: -75.3 })),
  // Continue the two rows past the monument without renumbering the avenue lights.
  ...[155, 182, 209, 236, 263, 290, 317, 344, 371].flatMap(plazaLights),
]
export const maxSpeed = 12

export type Position = { x: number; z: number }
export type Prop = Position & {
  kind: "crate" | "cone" | CampKind
  crushed: boolean
  angle?: number
  practiceShed?: boolean
  dent?: Dent
  pushing?: boolean
}
export type Drive = { forward: number; turn: number; brake: boolean }
type Barrier = Position & { radius: number }

// A warned barrier can become solid under the tank. Always let it back out.
function passable(car: Simulation, x: number, z: number, barriers: readonly Barrier[]) {
  if (!clear(x, z, car.heading)) return false
  for (const b of barriers) {
    const body = footprint(car.heading)
    if (
      body.touchesCircle(b.x - x, b.z - z, b.radius) &&
      Math.hypot(b.x - x, b.z - z) < Math.hypot(b.x - car.x, b.z - car.z)
    )
      return false
  }
  return true
}

export function createProps() {
  const props: Prop[] = []
  function add(x: number, z: number, kind: Prop["kind"]) {
    props.push({ x, z, kind, crushed: false, angle: Math.sin(props.length * 55) * 0.44 })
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
  props.push({ x: 12, z: -15, kind: "crate", crushed: false, practiceShed: true })
  for (const item of camp) props.push({ ...item, crushed: false })
  return props
}

export function contact(car: Position & { heading: number }, prop: Prop) {
  const dx = prop.x - car.x
  const dz = prop.z - car.z
  if (Math.abs(dx) > contactReach || Math.abs(dz) > contactReach) return false
  if (prop.kind !== "crate" && prop.kind !== "cone") {
    // Rotate the hull into the object's frame, including for diagonal street barriers.
    const [w, d] = campSize[prop.kind]
    const angle = prop.angle ?? 0
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    return footprint(car.heading + angle).touches(dx * c - dz * s, dx * s + dz * c, w / 2, d / 2)
  }
  // The shed walls reach the hull, unlike the small props under the tracks.
  if (prop.practiceShed)
    return footprint(car.heading).touches(dx, dz, shedWalls.width / 2, shedWalls.depth / 2)
  if (Math.abs(dx) > 4 || Math.abs(dz) > 4) return false
  const c = Math.cos(car.heading)
  const s = Math.sin(car.heading)
  const along = dx * s - dz * c
  const lateral = dx * c + dz * s
  const across = lateral - (lateral < 0 ? -trackOffset : trackOffset)

  // Test the two axes of the nearer track and the two axes of the rotated base.
  const half = prop.kind === "crate" ? 0.605 : coneHalfWidth
  const angle = car.heading + (prop.angle ?? 0)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const absCos = Math.abs(cos)
  const absSin = Math.abs(sin)
  const reach = half * (absCos + absSin)
  return (
    Math.abs(across) <= trackHalfWidth + reach &&
    Math.abs(along) <= trackHalfLength + reach &&
    Math.abs(across * cos + along * sin) <=
      half + trackHalfWidth * absCos + trackHalfLength * absSin &&
    Math.abs(across * sin - along * cos) <=
      half + trackHalfWidth * absSin + trackHalfLength * absCos
  )
}

export function clear(x: number, z: number, heading: number) {
  const body = heading === 0 ? northBody : footprint(heading)
  // The hull must fit one deck as soon as its leading corner reaches the river.
  if (z <= -70.6 && Math.abs(x) < 200) {
    if (z < limits.north || Math.abs(x) > approachWidth / 2) return false
    if (z - body.halfZ >= bridgeSouth) return true
    return bridges.some((bridge) => Math.abs(x - bridge.x) + body.halfX <= bridge.width / 2)
  }
  return (
    cityClear(x, z, Math.max(body.halfX, body.halfZ)) &&
    !body.touches(-x, monumentZ - z, monumentCore.width / 2, monumentCore.length / 2)
  )
}

// Stop at contact, not one step short where the next frame could accelerate again.
function limitTravel(travel: number, allowed: (amount: number) => boolean) {
  if (!travel || allowed(travel)) return travel
  let blocked = travel
  let free = 0
  const tolerance = 1e-6
  while (Math.abs(blocked - free) > tolerance) {
    const mid = (blocked + free) / 2
    if (allowed(mid)) free = mid
    else blocked = mid
  }
  return Math.abs(free) < tolerance ? 0 : free
}

// Integrate the ramp at its average speed, then coast at the target for the remaining time.
function integrate(value: number, target: number, rate: number, dt: number) {
  const duration = Math.abs(target - value) / rate
  const next = duration <= dt ? target : value + Math.sign(target - value) * rate * dt
  const ramp = Math.min(duration, dt)
  return { next, travel: ((value + next) * ramp) / 2 + next * (dt - ramp) }
}

// The velocity at the contact point includes rotation about the vehicle center.
export function contactHeading(car: Simulation, point: Position) {
  if (car.slideHeading !== undefined) return car.slideHeading
  const vx = car.speed * Math.sin(car.heading) - car.turnRate * (point.z - car.z)
  const vz = -car.speed * Math.cos(car.heading) + car.turnRate * (point.x - car.x)
  return vx || vz ? Math.atan2(vx, -vz) : car.heading
}

export class Simulation {
  x = 0
  z = startZ
  heading = startHeading
  azimuth = 0.8
  speed = 0
  turnRate = 0
  slideHeading: number | undefined
  pushNormal: Position | undefined = undefined
  left = 0
  right = 0
  props = createProps()
  brokenRails = new Map<Rail, number>()
  brokenLamps = new Map<number, number>()
  flagFallAngle: number | undefined
  crushedFlowers = new Map<number, { heading: number; pressed: boolean }>()
  readonly changedFlowers = new Set<number>()

  get ground() {
    return vehicleGround(
      this.x,
      this.z,
      this.heading,
      trackHalfLength,
      trackOffset + trackHalfWidth,
    )
  }

  reset() {
    Object.assign(this, new Simulation())
  }

  breakFlagpole(angle = Math.atan2(-this.x, flagZ - this.z)) {
    this.flagFallAngle ??= angle
  }

  breakLamp(index: number) {
    const lamp = lamps[index]
    if (!lamp || this.brokenLamps.has(index)) return false
    this.brokenLamps.set(index, Math.atan2(lamp.x - this.x, lamp.z - this.z))
    return true
  }

  private bendFlower(index: number, heading: number, pressed: boolean) {
    this.crushedFlowers.set(index, { heading, pressed })
    this.changedFlowers.add(index)
  }

  collideWithScenery() {
    const body = footprint(this.heading)
    if (body.touchesCircle(-this.x, flagZ - this.z, flagPoleRadius)) this.breakFlagpole()
    lamps.forEach((lamp, index) => {
      if (body.touchesCircle(lamp.x - this.x, lamp.z - this.z, lampBaseRadius))
        this.breakLamp(index)
    })
    collideWithRails(this, body)
    for (const { x, plants } of plazaBeds) {
      if (!body.touches(x - this.x, gardenZ - this.z, gardenBed.width / 2, gardenBed.length / 2))
        continue
      const c = Math.cos(this.heading)
      const s = Math.sin(this.heading)
      for (const flower of plants) {
        const dx = flower.x - this.x
        const dz = flower.z - this.z
        if (!body.touchesCircle(dx, dz, flower.radius)) continue
        const previous = this.crushedFlowers.get(flower.index)
        if (previous?.pressed) continue
        const lateral = dx * c + dz * s
        const pressed =
          Math.abs(Math.abs(lateral) - trackOffset) <= trackHalfWidth + flower.radius / 2 &&
          Math.abs(dx * s - dz * c) <= trackHalfLength + flower.radius
        if (previous && !pressed) continue
        this.bendFlower(flower.index, contactHeading(this, flower), pressed)
      }
    }
  }

  flattenFlowers(point: Position) {
    for (const flower of flowers) {
      const dx = flower.x - point.x
      const dz = flower.z - point.z
      if (dx * dx + dz * dz < 1.8 ** 2 && !this.crushedFlowers.get(flower.index)?.pressed)
        this.bendFlower(flower.index, Math.atan2(dx, -dz), true)
    }
  }

  breakProp(index: number, point?: Position) {
    const prop = this.props[index]
    if (!prop) return false
    if (isBus(prop.kind)) prop.dent = busDent(prop, point ?? this, 0.64)
    else if (prop.crushed) return false
    prop.crushed = true
    return true
  }

  step(
    input: Drive,
    seconds: number,
    crush: (index: number) => void,
    speedScale = 1,
    barriers: readonly Barrier[] = [],
  ) {
    this.slideHeading = undefined
    // Keep even a slow frame from stepping over the edge of a prop.
    if (seconds <= 0) return
    const steps = Math.ceil(seconds * stepsPerSecond)
    const dt = seconds / steps
    const target = input.brake ? 0 : input.forward * (input.forward < 0 ? 6 : maxSpeed) * speedScale
    const rate = input.brake ? brakeRate : target ? 4.7 : 3.7
    for (let i = 0; i < steps; i++) {
      let remaining = dt
      if (target * this.speed < 0) {
        const braking = Math.min(dt, Math.abs(this.speed) / brakeRate)
        this.advance(input.turn, 0, brakeRate, braking, crush, barriers)
        remaining -= braking
      }
      if (remaining > 0) this.advance(input.turn, target, rate, remaining, crush, barriers)
    }
  }

  stepOverhead(
    input: Drive,
    seconds: number,
    crush: (index: number) => void,
    speedScale = 1,
    barriers: readonly Barrier[] = [],
  ) {
    if (seconds <= 0) return
    this.slideHeading = undefined
    const length = Math.hypot(input.turn, input.forward)
    this.turnRate = 0
    if (input.brake || !length || speedScale <= 0) {
      this.speed = 0
      return
    }

    const heading = Math.atan2(input.turn, input.forward)
    const speed = maxSpeed * speedScale * Math.min(length, 1)
    const steps = Math.ceil(seconds * stepsPerSecond * speedScale)
    const stride = (speed * seconds) / steps
    const dx = input.turn / length
    const dz = -input.forward / length
    for (let i = 0; i < steps; i++) {
      const load = this.pushNormal
      const resistance = load ? 1 - 0.55 * Math.max(0, dx * load.x + dz * load.z) : 1
      const stepX = dx * stride * resistance
      const stepZ = dz * stride * resistance
      // Keep strafing in the old pose until there is room to face the new direction.
      const before = this.heading
      const turned = heading !== this.heading && clear(this.x, this.z, heading)
      if (turned) this.heading = heading

      // Keep sliding along walls and bridge edges.
      const x = limitTravel(stepX, (d) => passable(this, this.x + d, this.z, barriers))
      const z = limitTravel(stepZ, (d) => passable(this, this.x + x, this.z + d, barriers))
      this.speed = speed * resistance * Math.hypot(x === stepX ? dx : 0, z === stepZ ? dz : 0)
      if (!x && !z && !turned) return
      this.x += x
      this.z += z
      this.slideHeading = x || z ? Math.atan2(x, -z) : undefined
      const stop = this.pushBuses(crush)
      if (stop) {
        this.x -= x
        this.z -= z
        this.heading = before
        this.speed = 0
        return
      }
      this.updateContacts(Math.hypot(x, z), 0, crush)
    }
  }

  private advance(
    turn: number,
    target: number,
    rate: number,
    dt: number,
    crush: (index: number) => void,
    barriers: readonly Barrier[],
  ) {
    const motion = integrate(this.speed, target, rate, dt)
    const meanSpeed = Math.abs(motion.travel / dt)
    // Follow travel, not throttle: the hull can still be coasting or braking in reverse.
    const hullTurn = motion.travel < 0 ? -turn : turn
    const steering = integrate(this.turnRate, hullTurn * (1.14 - meanSpeed * 0.046), 4.2, dt)
    // Limit the turn separately so a blocked pivot still permits backing away.
    const rotation = limitTravel(steering.travel, (angle) =>
      clear(this.x, this.z, this.heading + angle),
    )
    this.turnRate = rotation === steering.travel ? steering.next : 0
    const direction = this.heading + rotation / 2
    this.heading += rotation
    const dx = Math.sin(direction)
    const dz = -Math.cos(direction)
    const distance = limitTravel(motion.travel, (d) =>
      passable(this, this.x + d * dx, this.z + d * dz, barriers),
    )
    this.speed = distance === motion.travel ? motion.next : 0
    if (!distance && !rotation) return
    this.x += distance * dx
    this.z += distance * dz
    const stop = this.pushBuses(crush)
    if (stop) {
      // A full substep of rollback would leave a gap, causing the tank to
      // accelerate into the same trapped coach and replay its impact.
      this.x -= distance * dx
      this.z -= distance * dz
      this.heading -= rotation
      const fraction = limitTravel(
        1,
        (f) =>
          !contact(
            {
              x: this.x + distance * dx * f,
              z: this.z + distance * dz * f,
              heading: this.heading + rotation * f,
            },
            stop,
          ),
      )
      this.x += distance * dx * fraction
      this.z += distance * dz * fraction
      this.heading += rotation * fraction
      this.turnRate = this.speed = 0
      if (fraction) this.updateContacts(distance * fraction, rotation * fraction, crush)
      return
    }
    this.updateContacts(distance, rotation, crush)
  }

  private nearby?: Position & { props: Prop[]; count: number; indices: number[] }

  // Keep one extra contact radius around the hull so we can reuse the list
  // across substeps. Buses can move, so always check their current positions.
  private contactCandidates() {
    const cached = this.nearby
    const { props, x, z } = this
    if (
      cached?.props === props &&
      cached.count === props.length &&
      Math.abs(x - cached.x) <= contactReach &&
      Math.abs(z - cached.z) <= contactReach
    )
      return cached.indices

    const indices: number[] = []
    props.forEach((prop, i) => {
      if (
        isBus(prop.kind) ||
        (Math.abs(prop.x - x) <= 2 * contactReach && Math.abs(prop.z - z) <= 2 * contactReach)
      )
        indices.push(i)
    })
    this.nearby = { props, count: props.length, x, z, indices }
    return indices
  }

  private pushBuses(crush: (index: number) => void, restoring = false) {
    this.pushNormal = undefined
    for (const i of this.contactCandidates()) {
      const prop = this.props[i]
      if (!isBus(prop.kind)) continue
      if (!contact(this, prop)) {
        if (prop.pushing) prop.pushing = false
        continue
      }
      const result = pushBus(this, prop, restoring)
      if (result === "impact" || result === "pinned") crush(i)
      if (result === "blocked" || result === "pinned") return prop
      if (result) {
        const half = campSize[prop.kind][0] / 2
        this.props.forEach((other, j) => {
          if (
            !other.crushed &&
            !isBus(other.kind) &&
            busTouches(prop.x, prop.z, prop.angle ?? 0, half, other) &&
            this.breakProp(j)
          )
            crush(j)
        })
      }
    }
  }

  private updateContacts(distance: number, rotation: number, crush: (index: number) => void) {
    this.collideWithScenery()
    this.left += distance + rotation * trackOffset
    this.right += distance - rotation * trackOffset
    this.collideWithProps(crush, false)
  }

  collideWithProps(crush: (index: number) => void, restoring = true) {
    if (restoring) this.pushBuses(crush, true)
    for (const index of this.contactCandidates()) {
      const prop = this.props[index]
      if (!prop.crushed && !isBus(prop.kind) && contact(this, prop) && this.breakProp(index))
        crush(index)
    }
  }
}
