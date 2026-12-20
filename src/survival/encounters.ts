import { clear, type Position, type Simulation } from "../game"
import type { Ability, Enemy } from "./enemies"
import { distance } from "./paths"
import type { Effect } from "./run"

export const coneHalfAngle = Math.PI / 4
const epsilon = 1e-9

export function effectRadius(e: Effect, now: number) {
  if (e.kind !== "domain") return e.radius
  const progress = Math.max(0, Math.min(1, (now - e.active) / (e.end - e.active)))
  return e.radius * (0.25 + 0.75 * progress)
}

export function inEffect(e: Effect, point: Position, now: number) {
  if (e.kind !== "sonic" && e.kind !== "tongue") return distance(e, point) <= effectRadius(e, now)
  const dx = e.x - e.origin.x
  const dz = e.z - e.origin.z
  const x = point.x - e.origin.x
  const z = point.z - e.origin.z
  const dot = dx * x + dz * z
  if (e.kind === "sonic") {
    const d = Math.hypot(x, z)
    return d <= e.radius && dot + epsilon >= d * Math.hypot(dx, dz) * Math.cos(coneHalfAngle)
  }
  const along = Math.max(0, Math.min(1, dot / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - along * dx, z - along * dz) <= e.radius
}

export function attackDamage(enemy: Enemy, time: number) {
  const boosted =
    (enemy.buffUntil ?? 0) > time || (enemy.boss === "duality" && enemy.encounter?.phase === 1)
  return boosted ? Math.round(enemy.damage * 1.5) : enemy.damage
}

export function hasNextPhase(enemy: Enemy) {
  const state = enemy.encounter
  return !!state && (state.revives > 0 || (enemy.boss === "redSun" && state.phase < 4))
}

export function nextPhase(enemy: Enemy, time: number) {
  const state = enemy.encounter
  if (!state || !hasNextPhase(enemy)) return false
  if (state.revives) state.revives--
  state.phase++
  state.transitionUntil = time + 1.6
  enemy.hp = enemy.maxHp
  enemy.abilityIndex = 0
  enemy.abilityAt = state.transitionUntil
  enemy.attackAt = state.transitionUntil + enemy.interval
  return true
}

export function warning(
  source: Enemy,
  target: Position,
  kind: Effect["kind"],
  radius: number,
  start: number,
  delay: number,
  duration = 0.35,
): Effect {
  const active = start + delay
  return {
    kind,
    source,
    radius,
    start,
    active,
    end: active + duration,
    next: active,
    origin: { x: source.x, z: source.z },
    x: target.x,
    z: target.z,
  }
}

function offset(center: Position, angle: number, length: number) {
  return { x: center.x + Math.sin(angle) * length, z: center.z + Math.cos(angle) * length }
}

// Flank a straight, drivable lane. If the tank is in a narrow passage, never
// wall off that passage: defer the barriers and use the warned zone instead.
function roadblocks(car: Simulation) {
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI - car.heading + (i * Math.PI) / 4
    let open = true
    for (let n = 1; n <= 20; n++) {
      const p = offset(car, angle, n)
      if (!clear(p.x, p.z, Math.PI - angle)) {
        open = false
        break
      }
    }
    if (!open) continue
    const center = offset(car, angle, 12)
    const sides = [-7, 7].map((d) => offset(center, angle + Math.PI / 2, d))
    if (sides.every((p) => clear(p.x, p.z, 0))) return sides
  }
  return []
}

export function castMajor(
  enemy: Enemy,
  car: Simulation,
  time: number,
  straight: boolean,
  effects: Effect[],
  teleport: () => Position | undefined,
) {
  const state = enemy.encounter
  if (!state || time + epsilon < enemy.abilityAt) return
  const gap = distance(enemy, car)
  const angle = Math.atan2(car.x - enemy.x, car.z - enemy.z)
  const add = (kind: Ability, target: Position, radius: number, delay = 1.3, duration?: number) => {
    effects.push(warning(enemy, target, kind, radius, time, delay, duration))
  }
  const decoys = (kind: "illusion" | "clones") => {
    for (let i = 0; i < 3; i++) {
      const point = offset(enemy, angle + (i * Math.PI * 2) / 3, 9)
      if (clear(point.x, point.z, 0)) add(kind, point, 3, 1.3, 4)
    }
  }
  const cast = (kind: Ability) => {
    switch (kind) {
      case "heal":
        add(kind, enemy, 18, 1, 4)
        break
      case "sacrifice":
      case "rally":
        add(kind, enemy, 22)
        break
      case "dash":
        if (!straight || gap > 30 || state.phase === 2) return false
        enemy.heading = Math.atan2(car.x - enemy.x, enemy.z - car.z)
        add(kind, car, 4, 1.2, enemy.boss === "duality" ? 0.55 : 0.9)
        break
      case "quake":
      case "croak":
      case "shockwave": {
        const radius = kind === "shockwave" ? 20 : 13
        if (gap > radius + 3) return false
        add(kind, enemy, radius, 1.6)
        break
      }
      case "oil":
        add(kind, car, 7, 1.4, 5)
        break
      case "sonic":
        if (gap > 30) return false
        add(kind, offset(enemy, angle, 30), 30)
        break
      case "illusion":
      case "clones":
        decoys(kind)
        break
      case "spotlight":
      case "airstrike":
        for (const d of [-12, 0, 12])
          add(kind, offset(car, angle + Math.PI / 2, d), 5, 1.6, kind === "spotlight" ? 4 : 0.5)
        break
      case "barricade": {
        const sides = roadblocks(car)
        if (!sides.length) return false
        for (const side of sides) add(kind, side, 3, 1.5, 7)
        break
      }
      case "lockdown":
        add(kind, car, 9, 1.7, 5)
        break
      case "summon":
        add(kind, enemy, 5, 1.2)
        break
      case "wreck":
        add(kind, car, 10, 2.5)
        break
      case "vanish": {
        const point = teleport()
        if (!point) return false
        add(kind, point, 4, 1.5)
        state.hiddenUntil = time + 1.5
        break
      }
      case "leap":
        if (gap > 35 || !clear(car.x, car.z, 0)) return false
        add(kind, car, 8, 1.6)
        break
      case "tongue":
        if (!straight || gap > 28) return false
        add(kind, offset(enemy, angle, 28), 2.5)
        break
      case "switchForm":
        add(kind, enemy, 8, 1.3, 1)
        decoys("clones")
        break
      case "domain":
        add(kind, enemy, 24, 1.5, 7)
        break
      case "barrage":
        for (let i = 0; i < 12; i++)
          add(
            kind,
            offset(enemy, angle + (i * Math.PI) / 6, Math.max(8, Math.min(gap, 32))),
            2,
            1.5,
          )
        break
      case "frenzy":
        add(kind, enemy, 25)
        break
      case "sunfall":
        add(kind, car, 16, 2.4, 4)
        break
    }
    return true
  }
  if (enemy.boss === "redSun") {
    if (state.phase === 4) enemy.abilities.forEach(cast)
    else cast(enemy.abilities[state.phase - 1])
  } else {
    for (let i = 0; i < enemy.abilities.length; i++) {
      const kind = enemy.abilities[enemy.abilityIndex++ % enemy.abilities.length]
      // Form changes place their own decoys rather than spending another turn.
      if (kind === "clones" && enemy.boss === "duality") continue
      if (cast(kind)) break
    }
  }
  enemy.abilityAt = time + (enemy.boss === "redSun" && state.phase === 4 ? 4 : 5)
}

function pull(car: Simulation, origin: Position) {
  const length = distance(car, origin)
  const travel = Math.min(10, length - 3)
  if (travel <= 0) return
  const dx = (origin.x - car.x) / length
  const dz = (origin.z - car.z) / length
  for (let d = 0; d < travel; d += 0.5) {
    const x = car.x + dx * Math.min(0.5, travel - d)
    const z = car.z + dz * Math.min(0.5, travel - d)
    if (!clear(x, z, car.heading)) break
    car.x = x
    car.z = z
    car.collideWithScenery()
  }
}

// Called only at an effect's next deadline. A null deadline in the save means
// the impact already happened even if the visual is still on screen.
export function resolveMajor(e: Effect, time: number, enemies: Enemy[], car: Simulation) {
  const { kind, source } = e
  const next = e.next
  e.next = Infinity
  switch (kind) {
    case "heal":
    case "rally":
    case "sacrifice":
    case "frenzy":
      if (kind === "sacrifice") source.hp = Math.max(1, source.hp - Math.round(source.maxHp * 0.06))
      for (const target of enemies) {
        if (target.boss || (kind !== "frenzy" && !inEffect(e, target, time))) continue
        if (kind === "heal")
          target.hp = Math.min(target.maxHp, target.hp + Math.ceil(target.maxHp * 0.1))
        else target.buffUntil = time + (kind === "frenzy" ? 8 : 6)
      }
      if (kind === "heal") e.next = next + 1
      return 0
    case "switchForm":
      if (source.encounter) source.encounter.phase = source.encounter.phase === 1 ? 2 : 1
      return 0
    case "vanish":
    case "leap":
      source.x = e.x
      source.z = e.z
      source.attackAt = time + source.interval
      if (kind === "vanish") {
        if (source.encounter) source.encounter.hiddenUntil = 0
        return 0
      }
      break
    case "clones":
    case "illusion":
    case "barricade":
      return 0
    case "tongue":
      if (inEffect(e, car, time)) pull(car, e.origin)
      return 0
    case "oil":
    case "spotlight":
    case "lockdown":
    case "domain":
    case "sunfall":
      e.next = next + 1
      return inEffect(e, car, time) ? Math.round(source.damage / 4) : 0
  }
  return inEffect(e, car, time) ? attackDamage(source, time) : 0
}
