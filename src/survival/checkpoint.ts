import { type BookPoint, bookCooldown, flightTime, releaseTime } from "../book"
import { type DrivePose, validPose } from "../drive-save"
import { isAbility, isBoss, isKind, isMajor, majorAbilities } from "./enemies"
import {
  overheadRules,
  parseTuning,
  rules,
  sameTuning,
  statKeys,
  type Tuning,
  threshold,
  value,
  waveTotal,
} from "./rules"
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

function vector(value: unknown): value is BookPoint {
  return record(value) && point(value) && number(value.y, -1000, 1000)
}

function validBook(value: unknown) {
  if (!record(value) || !number(value.cooldown, Number.MIN_VALUE, bookCooldown)) return false
  const { target, origin, normal } = value
  const age = bookCooldown - value.cooldown + 1e-9
  if (target === undefined)
    return age >= releaseTime + 0.45 && origin === undefined && normal === undefined
  if (!vector(target)) return false
  if (
    normal !== undefined &&
    (!vector(normal) || Math.abs(Math.hypot(normal.x, normal.y, normal.z) - 1) > 1e-5)
  )
    return false
  if (age < releaseTime) return origin === undefined
  return vector(origin) && age < releaseTime + flightTime(origin, target)
}

function deadline(value: unknown) {
  return value === null || number(value)
}

function progress(value_: unknown, tuning: Tuning): value_ is State["progress"] {
  if (!record(value_) || !record(value_.ranks) || !integer(value_.level, 1)) return false
  const { ranks, level, choices, supplies } = value_
  if (
    Object.keys(ranks).length !== statKeys.length ||
    !statKeys.every((key) => integer(ranks[key], 0, tuning.maxRank))
  )
    return false
  if (
    !number(value_.armor, Number.MIN_VALUE, value("armor", ranks.armor as number, tuning)) ||
    !integer(value_.ammo, 0, value("capacity", ranks.capacity as number, tuning)) ||
    !number(value_.xp, 0, threshold(level, tuning)) ||
    !integer(value_.points, 0, (level - 1) * tuning.pointsPerLevel) ||
    !number(value_.cooldown) ||
    !number(value_.partialAmmo, 0, 1) ||
    !number(value_.supplyTime)
  )
    return false
  return (
    Array.isArray(choices) &&
    choices.length <= tuning.choices &&
    (!choices.length || value_.points > 0) &&
    new Set(choices).size === choices.length &&
    choices.every((key) => statKeys.includes(key) && (ranks[key] as number) < tuning.maxRank) &&
    Array.isArray(supplies) &&
    supplies.length <= tuning.maxSupplies &&
    supplies.every(
      (box) => record(box) && point(box) && (box.kind === "repair" || box.kind === "ammo"),
    )
  )
}

function validEncounter({ boss, major, abilities, encounter, buffUntil }: Record<string, unknown>) {
  if (!Array.isArray(abilities)) return false
  if (buffUntil !== undefined && (boss !== null || !number(buffUntil))) return false
  if (!isMajor(boss)) {
    return encounter === undefined && abilities.length <= 4 && abilities.every(isAbility)
  }
  if (major !== true || !record(encounter) || Object.keys(encounter).length !== 5) return false
  const { enhanced, phase, revives, hiddenUntil, transitionUntil } = encounter
  const phases = boss === "redSun" ? 4 : boss === "duality" || boss === "emperor" ? 2 : 1
  const expected = majorAbilities[boss]
  return (
    typeof enhanced === "boolean" &&
    integer(phase, 1, phases) &&
    revives === (boss === "emperor" && phase === 1 ? 1 : 0) &&
    number(hiddenUntil) &&
    number(transitionUntil) &&
    abilities.length === expected.length &&
    expected.every((ability, index) => abilities[index] === ability)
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
    validEncounter(value) &&
    integer(value.abilityIndex) &&
    number(value.abilityAt) &&
    number(value.attackAt) &&
    number(value.crushAt)
  )
}

function validSources(sources: unknown[], living: number, maxEnemies: number) {
  let bosses = 0
  for (const [index, source] of sources.entries()) {
    if (!enemy(source)) return false
    if (index < living) {
      if (source.hp === 0) return false
      if (source.boss) bosses++
    } else if (source.hp !== 0) return false
  }
  return bosses <= 1 && living - bosses <= maxEnemies
}

function isRun(value: unknown, tuning: Tuning): value is State {
  if (!record(value)) return false
  const { time, wave, cleared, kills, spawned, due, arrivalUntil, sources, effects, living } = value
  return (
    number(time) &&
    integer(wave, 1, 1_000_000) &&
    integer(cleared, wave - 1, wave) &&
    integer(kills) &&
    integer(spawned, 0, waveTotal(wave, tuning)) &&
    deadline(due) &&
    number(arrivalUntil) &&
    integer(living, 0, tuning.maxEnemies + 1) &&
    Array.isArray(sources) &&
    sources.length >= living &&
    sources.length <= living + 1024 &&
    validSources(sources, living, tuning.maxEnemies) &&
    Array.isArray(effects) &&
    effects.length <= 1024 &&
    effects.every(
      (effect) =>
        record(effect) &&
        point(effect) &&
        point(effect.origin) &&
        (isAbility(effect.kind) || effect.kind === "spit") &&
        integer(effect.source, 0, sources.length - 1) &&
        number(effect.radius, Number.MIN_VALUE, 30) &&
        number(effect.start, 0, time) &&
        number(effect.active, effect.start) &&
        (effect.kind !== "leap" || effect.active > effect.start) &&
        number(effect.end, effect.active) &&
        effect.end > effect.active &&
        deadline(effect.next),
    ) &&
    (value.book === undefined || validBook(value.book)) &&
    (value.shots === undefined ||
      (Array.isArray(value.shots) &&
        value.shots.length <= maxShots &&
        value.shots.every(
          (shot) =>
            record(shot) &&
            point(shot) &&
            // Auto-aim can turn through ±π before it reaches the target bearing.
            Number.isFinite(shot.angle) &&
            number(shot.age, 0, shotLifetime),
        ))) &&
    progress(value.progress, tuning)
  )
}

export function createSurvivalSave(
  key: string,
  storage: StorageAccess,
  settings?: Tuning | "overhead",
) {
  const developerSettings = typeof settings === "object" ? settings : undefined
  const defaults = settings === "overhead" ? overheadRules : rules
  let previous: string | null = null
  let replacing = false
  return {
    get needsConfirmation() {
      return replacing
    },
    load(): Checkpoint | undefined {
      previous = null
      replacing = false
      try {
        const raw = storage().getItem(key)
        if (raw === null || raw.length > 1_000_000) return
        const value: unknown = JSON.parse(raw)
        if (!record(value) || !validPose(value.pose)) return
        const tuning = developerSettings ? parseTuning(value.tuning) : defaults
        if (!tuning || (!developerSettings && "tuning" in value) || !isRun(value.run, tuning))
          return
        if (developerSettings && !sameTuning(tuning, developerSettings)) {
          replacing = true
          return
        }
        previous = raw
        const { x, z, heading } = value.pose
        return { pose: { x, z, heading }, run: value.run }
      } catch {
        // Invalid saves and unavailable local storage must not block play.
      }
    },
    write({ x, z, heading }: DrivePose, run: Run) {
      const raw = JSON.stringify({
        pose: { x, z, heading },
        run: run.checkpoint(),
        tuning: developerSettings,
      })
      if (raw === previous) return
      try {
        storage().setItem(key, raw)
        previous = raw
        replacing = false
      } catch {
        // Leave the last good checkpoint in place if browser storage is full.
      }
    },
    clear() {
      // Only clear a checkpoint this run loaded or saved. Leaving results can
      // call clear again after another tab has already saved a new run.
      if (previous === null) return
      try {
        const slot = storage()
        if (slot.getItem(key) === previous) slot.removeItem(key)
        previous = null
      } catch {
        // The best score and results remain available in memory.
      }
    },
  }
}
