import { type DrivePose, validPose } from "../drive-save"
import { isAbility, isBoss, isKind } from "./enemies"
import { rules, statKeys, threshold, value } from "./rules"
import type { Run } from "./run"
import { maxShots, shotLifetime } from "./shots"

type State = ReturnType<Run["checkpoint"]>
type Checkpoint = { pose: DrivePose; run: State }
type StorageAccess = () => Pick<Storage, "getItem" | "setItem" | "removeItem">

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function number(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
}

function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return number(value, min, max) && Number.isSafeInteger(value)
}

function point(value: unknown) {
  return record(value) && number(value.x, -1000, 1000) && number(value.z, -1000, 1000)
}

function deadline(value: unknown) {
  return value === null || number(value)
}

function progress(value_: unknown): value_ is State["progress"] {
  if (!record(value_) || !record(value_.ranks) || !integer(value_.level, 1)) return false
  const { ranks, level, choices, supplies } = value_
  if (
    Object.keys(ranks).length !== statKeys.length ||
    !statKeys.every((key) => integer(ranks[key], 0, rules.maxRank))
  )
    return false
  if (
    !number(value_.armor, Number.MIN_VALUE, value("armor", ranks.armor as number)) ||
    !integer(value_.ammo, 0, value("capacity", ranks.capacity as number)) ||
    !number(value_.xp, 0, threshold(level)) ||
    !integer(value_.points, 0, level - 1) ||
    !number(value_.cooldown) ||
    !number(value_.partialAmmo, 0, 1) ||
    !number(value_.supplyTime)
  )
    return false
  return (
    Array.isArray(choices) &&
    choices.length <= rules.choices &&
    (!choices.length || value_.points > 0) &&
    new Set(choices).size === choices.length &&
    choices.every((key) => statKeys.includes(key) && (ranks[key] as number) < rules.maxRank) &&
    Array.isArray(supplies) &&
    supplies.length <= rules.maxSupplies &&
    supplies.every(
      (box) => record(box) && point(box) && (box.kind === "repair" || box.kind === "ammo"),
    )
  )
}

function enemy(value: unknown): value is State["sources"][number] {
  return (
    record(value) &&
    point(value) &&
    isKind(value.kind) &&
    (value.boss === null || isBoss(value.boss)) &&
    typeof value.major === "boolean" &&
    number(value.heading, -Math.PI, Math.PI) &&
    number(value.maxHp, 1) &&
    number(value.hp, 0, value.maxHp) &&
    number(value.speed) &&
    number(value.interval, Number.MIN_VALUE) &&
    number(value.range) &&
    number(value.damage) &&
    number(value.xp) &&
    Array.isArray(value.abilities) &&
    value.abilities.length <= 4 &&
    value.abilities.every(isAbility) &&
    integer(value.abilityIndex) &&
    number(value.abilityAt) &&
    number(value.attackAt) &&
    number(value.crushAt)
  )
}

function validSources(sources: unknown[], living: number) {
  let bosses = 0
  for (const [index, source] of sources.entries()) {
    if (!enemy(source)) return false
    if (index < living) {
      if (source.hp === 0) return false
      if (source.boss) bosses++
    } else if (source.hp !== 0) return false
  }
  return bosses <= 1 && living - bosses <= rules.maxEnemies
}

function isRun(value: unknown): value is State {
  if (!record(value)) return false
  const { time, wave, cleared, kills, spawned, due, arrivalUntil, sources, effects, living } = value
  return (
    number(time) &&
    integer(wave, 1, 1_000_000) &&
    integer(cleared, wave - 1, wave) &&
    integer(kills) &&
    integer(spawned, 0, 18 + 6 * (wave - 1)) &&
    deadline(due) &&
    number(arrivalUntil) &&
    integer(living, 0, rules.maxEnemies + 1) &&
    Array.isArray(sources) &&
    sources.length >= living &&
    sources.length <= living + 1024 &&
    validSources(sources, living) &&
    Array.isArray(effects) &&
    effects.length <= 1024 &&
    effects.every(
      (effect) =>
        record(effect) &&
        point(effect) &&
        point(effect.origin) &&
        (isAbility(effect.kind) || effect.kind === "spit") &&
        integer(effect.source, 0, sources.length - 1) &&
        number(effect.radius, Number.MIN_VALUE) &&
        number(effect.start, 0, time) &&
        number(effect.active, effect.start) &&
        number(effect.end, effect.active) &&
        deadline(effect.next),
    ) &&
    (value.shots === undefined ||
      (Array.isArray(value.shots) &&
        value.shots.length <= maxShots &&
        value.shots.every(
          (shot) =>
            record(shot) &&
            point(shot) &&
            number(shot.angle, -Math.PI, Math.PI) &&
            number(shot.age, 0, shotLifetime),
        ))) &&
    progress(value.progress)
  )
}

export function createSurvivalSave(key: string, storage: StorageAccess) {
  let previous: string | null = null
  return {
    load(): Checkpoint | undefined {
      try {
        const raw = storage().getItem(key)
        if (raw === null || raw.length > 1_000_000) return
        const value: unknown = JSON.parse(raw)
        if (!record(value) || !validPose(value.pose) || !isRun(value.run)) return
        previous = raw
        const { x, z, heading } = value.pose
        return { pose: { x, z, heading }, run: value.run }
      } catch {
        // Invalid saves and unavailable local storage must not block play.
      }
    },
    write({ x, z, heading }: DrivePose, run: Run) {
      const raw = JSON.stringify({ pose: { x, z, heading }, run: run.checkpoint() })
      if (raw === previous) return
      try {
        storage().setItem(key, raw)
        previous = raw
      } catch {
        // Leave the last good checkpoint in place if browser storage is full.
      }
    },
    clear() {
      try {
        storage().removeItem(key)
        previous = null
      } catch {
        // The best score and results remain available in memory.
      }
    },
  }
}
