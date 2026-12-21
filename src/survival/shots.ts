import type { Position, Simulation } from "../game"
import { clearShot } from "../occlusion"
import { flagPoleRadius, flagZ } from "../terrain"
import type { Enemy } from "./enemies"
import { size } from "./figures"
import { overheadRules, value } from "./rules"

export type Shot = Position & { angle: number; age: number }

export const shotSpeed = 48
export const shotLifetime = 1
export const maxShots =
  1 + Math.ceil(shotLifetime * value("rate", overheadRules.maxRank, overheadRules))

// Check the short path inside the vehicle too: a walker can be closer than
// the end of the model. Only the part outside the turret is drawn.
export function advanceShots(shots: Shot[], enemies: Enemy[], dt: number, car: Simulation) {
  const impacts: Position[] = []
  for (let i = shots.length - 1; i >= 0; i--) {
    const shot = shots[i]
    const travel = Math.min(dt, shotLifetime - shot.age) * shotSpeed
    const steps = Math.ceil(travel / 0.5)
    const stride = travel / Math.max(1, steps)
    const dx = Math.sin(shot.angle)
    const dz = -Math.cos(shot.angle)
    shot.age += dt
    for (let j = 0; j < steps; j++) {
      // The pole is thinner than a step. Test the closest point on this segment.
      if (car.flagFallAngle === undefined) {
        const along = (flagZ - shot.z) * dz - shot.x * dx
        const d = Math.max(0, Math.min(stride, along))
        if ((shot.x + dx * d) ** 2 + (shot.z + dz * d - flagZ) ** 2 <= flagPoleRadius ** 2) {
          car.breakFlagpole(Math.atan2(dx, dz))
          shot.age = shotLifetime
          break
        }
      }
      const x = shot.x + dx * stride
      const z = shot.z + dz * stride
      if (!clearShot(shot, x, z)) {
        shot.age = shotLifetime
        break
      }
      shot.x = x
      shot.z = z
      const target = enemies.find(
        (enemy) =>
          (enemy.x - x) ** 2 + (enemy.z - z) ** 2 <= size(enemy) ** 2 &&
          clearShot(shot, enemy.x, enemy.z),
      )
      if (target) {
        impacts.push({ x: target.x, z: target.z })
        shot.age = shotLifetime
        break
      }
    }
    if (shot.age >= shotLifetime) shots.splice(i, 1)
  }
  return impacts
}
