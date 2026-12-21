import { MathUtils, Vector3 } from "three"

export const bookDamage = 500
export const bookRadius = 15
export const bookCooldown = 10
export const releaseTime = 0.5
export const minFlightTime = 0.45
export const maxFlightTime = 1.5

export type BookPoint = { x: number; y: number; z: number }
export type BookSave = {
  cooldown: number
  target?: BookPoint
  normal?: BookPoint
  origin?: BookPoint
  // Only needed when map migration changed the distance after release.
  duration?: number
}

export function flightTime(from: BookPoint, to: BookPoint) {
  return MathUtils.clamp(
    Math.hypot(to.x - from.x, to.z - from.z) / 35,
    minFlightTime,
    maxFlightTime,
  )
}

function snapshot(point?: Vector3) {
  if (point) return { x: point.x, y: point.y, z: point.z }
}

// The target is fixed on click. Only the hand follows the tank until release.
export class BookThrow {
  cooldown = 0
  private target?: Vector3
  private normal?: Vector3
  private origin?: Vector3
  private savedDuration?: number

  get age() {
    return bookCooldown - this.cooldown
  }

  start(target: Vector3, normal?: Vector3) {
    if (this.cooldown) return
    this.cooldown = bookCooldown
    this.target = target.clone()
    this.normal = normal?.clone()
  }

  advance(dt: number, release: () => Vector3) {
    if (!this.cooldown || !dt) return
    this.cooldown -= dt
    if (this.cooldown < 1e-9) this.cooldown = 0
    if (!this.target || this.age + 1e-9 < releaseTime) return
    this.origin ??= release().clone()
    const duration = this.savedDuration ?? flightTime(this.origin, this.target)
    if (this.age + 1e-9 < releaseTime + duration) return
    const hit = { point: this.target, normal: this.normal }
    this.target = this.origin = this.normal = undefined
    this.savedDuration = undefined
    return hit
  }

  flight(point: Vector3) {
    const { origin, target } = this
    if (!origin || !target) return
    const duration = this.savedDuration ?? flightTime(origin, target)
    const progress = Math.max(0, (this.age - releaseTime) / duration)
    const distance = Math.hypot(target.x - origin.x, target.z - origin.z)
    const height = MathUtils.clamp(distance * 0.2, 2, 10)
    point.lerpVectors(origin, target, progress)
    point.y += 4 * height * progress * (1 - progress)
    return { progress, origin, target, height }
  }

  checkpoint(): BookSave | undefined {
    if (!this.cooldown) return
    return {
      cooldown: this.cooldown,
      target: snapshot(this.target),
      normal: snapshot(this.normal),
      origin: snapshot(this.origin),
      duration: this.savedDuration,
    }
  }

  restore(saved?: BookSave) {
    this.cooldown = saved?.cooldown ?? 0
    this.savedDuration = saved?.duration
    this.target = saved?.target && new Vector3().copy(saved.target)
    this.origin = saved?.origin && new Vector3().copy(saved.origin)
    this.normal = saved?.normal && new Vector3().copy(saved.normal)
  }
}
