import type { Position } from "../game"
import { monumentCore, monumentZ } from "../terrain"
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
export function advanceShots(shots: Shot[], enemies: Enemy[], dt: number) {
  const impacts: Position[] = []
  for (let i = shots.length - 1; i >= 0; i--) {
    const shot = shots[i]
    const travel = Math.min(dt, shotLifetime - shot.age) * shotSpeed
    const steps = Math.ceil(travel / 0.5)
    const dx = Math.sin(shot.angle)
    const dz = -Math.cos(shot.angle)
    shot.age += dt
    for (let j = 0; j < steps; j++) {
      shot.x += (dx * travel) / steps
      shot.z += (dz * travel) / steps
      if (
        Math.abs(shot.x) <= monumentCore.width / 2 &&
        Math.abs(shot.z - monumentZ) <= monumentCore.length / 2
      ) {
        shot.age = shotLifetime
        break
      }
      const target = enemies.find(
        (enemy) => (enemy.x - shot.x) ** 2 + (enemy.z - shot.z) ** 2 <= size(enemy) ** 2,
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
