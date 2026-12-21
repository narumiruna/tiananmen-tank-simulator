import {
  type BookPoint,
  bookCooldown,
  flightTime,
  maxFlightTime,
  minFlightTime,
  releaseTime,
} from "../book"
import { cityBounds } from "../city"
import { type DrivePose, savedPose, validPose } from "../drive-save"
import { clear } from "../game"
import { legacySaveKey, readSave } from "../save-key"
import { migrateGround, migratePoint } from "../save-migration"
import { isAbility, isBoss, isKind, isMajor, majorAbilities } from "./enemies"
import {
  overheadRules,
  parseTuning,
  rankLimit,
  rules,
  sameTuning,
  statKeys,
  type Tuning,
  threshold,
  value,
  waveTotal,
} from "./rules"
import type { Run } from "./run"
import { maxShots, shotLifetime, shotSpeed } from "./shots"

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

type Bounds = typeof cityBounds
const legacyBounds = { west: -1000, east: 1000, north: -1000, south: 1000 }

function point(value: unknown, bounds: Bounds, reach = 0) {
  // A projectile or warning can cross the playable edge. v1 used a fixed
  // envelope for everything, including airborne objects.
  const margin = bounds === legacyBounds ? 0 : reach
  return (
    record(value) &&
    number(value.x, bounds.west - margin, bounds.east + margin) &&
    number(value.z, bounds.north - margin, bounds.south + margin)
  )
}

function vector(value: unknown): value is BookPoint {
  return (
    record(value) &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.z) &&
    number(value.y, -1000, 1000)
  )
}

function validBook(value: unknown, bounds: Bounds) {
  if (!record(value) || !number(value.cooldown, Number.MIN_VALUE, bookCooldown)) return false
  const { target, origin, normal, duration } = value
  if (
    duration !== undefined &&
    (bounds === legacyBounds ||
      origin === undefined ||
      !number(duration, minFlightTime, maxFlightTime))
  )
    return false
  const age = bookCooldown - value.cooldown + 1e-9
  if (target === undefined)
    return age >= releaseTime + minFlightTime && origin === undefined && normal === undefined
  // The aim ray can hit scenery beyond the last driveable street.
  if (!vector(target) || !point(target, bounds, 500)) return false
  if (
    normal !== undefined &&
    (!vector(normal) || Math.abs(Math.hypot(normal.x, normal.y, normal.z) - 1) > 1e-5)
  )
    return false
  if (age < releaseTime) return origin === undefined
  return (
    vector(origin) &&
    point(origin, bounds, 4) &&
    age < releaseTime + (duration ?? flightTime(origin, target))
  )
}

function deadline(value: unknown) {
  return value === null || number(value)
}

function progress(value_: unknown, tuning: Tuning, bounds: Bounds): value_ is State["progress"] {
  if (!record(value_) || !record(value_.ranks) || !integer(value_.level, 1)) return false
  const { ranks, level, choices, supplies } = value_
  if (
    Object.keys(ranks).length !== statKeys.length ||
    !statKeys.every((key) => integer(ranks[key], 0, rankLimit(key, tuning)))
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
    choices.length <= statKeys.length &&
    (!choices.length || value_.points > 0) &&
    new Set(choices).size === choices.length &&
    choices.every(
      (key) => statKeys.includes(key) && (ranks[key] as number) < rankLimit(key, tuning),
    ) &&
    Array.isArray(supplies) &&
    supplies.length <= tuning.maxSupplies &&
    supplies.every(
      (box) => record(box) && point(box, bounds) && (box.kind === "repair" || box.kind === "ammo"),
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

function enemy(value: unknown, bounds: Bounds): value is State["sources"][number] {
  return (
    record(value) &&
    point(value, bounds) &&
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

function validSources(sources: unknown[], living: number, maxEnemies: number, bounds: Bounds) {
  let bosses = 0
  for (const [index, source] of sources.entries()) {
    if (!enemy(source, bounds)) return false
    if (index < living) {
      if (source.hp === 0) return false
      if (source.boss) bosses++
    } else if (source.hp !== 0) return false
  }
  return bosses <= 1 && living - bosses <= maxEnemies
}

function isRun(value: unknown, tuning: Tuning, bounds: Bounds): value is State {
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
    validSources(sources, living, tuning.maxEnemies, bounds) &&
    Array.isArray(effects) &&
    effects.length <= 1024 &&
    effects.every(
      (effect) =>
        record(effect) &&
        point(effect, bounds, 32) &&
        point(effect.origin, bounds) &&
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
    (value.book === undefined || validBook(value.book, bounds)) &&
    (value.shots === undefined ||
      (Array.isArray(value.shots) &&
        value.shots.length <= maxShots &&
        value.shots.every(
          (shot) =>
            record(shot) &&
            point(shot, bounds, shotSpeed * shotLifetime) &&
            // Auto-aim can turn through ±π before it reaches the target bearing.
            Number.isFinite(shot.angle) &&
            number(shot.age, 0, shotLifetime),
        ))) &&
    progress(value.progress, tuning, bounds)
  )
}

function migrate({ pose, run }: Checkpoint) {
  if (!migrateGround(pose, pose.heading)) return false
  const positioned = new Set<number>()
  for (const effect of run.effects) {
    migratePoint(effect.origin)
    // A leap or teleport will set the enemy's position to its landing point.
    if (effect.kind === "leap" || effect.kind === "vanish") {
      if (!migrateGround(effect)) return false
    } else migratePoint(effect)

    // The map projection is nonlinear. Match Run.attack's interpolation on
    // the new path instead of projecting the old intermediate position.
    const { kind, origin, source, start, active, end } = effect
    if (kind !== "leap" && kind !== "dash") continue
    if (source >= run.living || run.time >= end) continue
    const from = kind === "leap" ? start : active
    const to = kind === "leap" ? active : end
    const t = Math.min(1, Math.max(0, (run.time - from) / (to - from)))
    const x = origin.x + (effect.x - origin.x) * t
    const z = origin.z + (effect.z - origin.z) * t
    // A blocked dash keeps its last standing position; a leap can cross obstacles.
    if (kind === "dash" && !clear(x, z, 0)) continue
    run.sources[source].x = x
    run.sources[source].z = z
    positioned.add(source)
  }
  for (const [i, source] of run.sources.entries()) {
    if (positioned.has(i)) continue
    if (i >= run.living) migratePoint(source)
    else if (!migrateGround(source)) return false
  }
  for (const box of run.progress.supplies) if (!migrateGround(box)) return false
  for (const shot of run.shots ?? []) migratePoint(shot)
  if (run.book?.target) {
    const { origin, target } = run.book
    const duration = origin && flightTime(origin, target)
    migratePoint(target)
    if (origin) {
      migratePoint(origin)
      if (duration !== flightTime(origin, target)) run.book.duration = duration
    }
  }
  return true
}

// Atomically retire a v2 checkpoint without deleting the original v1 run.
const ended = '{"ended":true}'

export function createSurvivalSave(
  key: string,
  storage: StorageAccess,
  settings?: Tuning | "overhead",
) {
  const developerSettings = typeof settings === "object" ? settings : undefined
  const defaults = settings === "overhead" ? overheadRules : rules
  const oldKey = legacySaveKey(key)
  let previous: string | null = null
  let pendingLegacy: string | null = null
  let replacing = false
  let unavailable = false
  let failed = false

  function persist(checkpoint: Checkpoint) {
    if (unavailable || failed) return
    const raw = JSON.stringify({ ...checkpoint, tuning: developerSettings })
    if (raw === previous) return
    try {
      storage().setItem(key, raw)
      previous = raw
      pendingLegacy = null
      replacing = false
    } catch {
      // Leave the last good checkpoint in place and retry on the next save.
    }
  }

  return {
    get needsConfirmation() {
      return replacing
    },
    get loadFailed() {
      return failed
    },
    load(): Checkpoint | undefined {
      previous = pendingLegacy = null
      replacing = failed = false
      unavailable = true
      try {
        const saved = readSave(key, storage())
        unavailable = false
        if (!saved || saved.raw === ended || saved.raw.length > 1_000_000) return
        const value: unknown = JSON.parse(saved.raw)
        if (!record(value)) return
        const pose = savedPose(value.pose, saved.legacy)
        if (!pose) return
        const tuning = developerSettings ? parseTuning(value.tuning) : defaults
        const bounds = saved.legacy ? legacyBounds : cityBounds
        if (
          !tuning ||
          (!developerSettings && "tuning" in value) ||
          !isRun(value.run, tuning, bounds)
        )
          return
        if (developerSettings && !sameTuning(tuning, developerSettings)) {
          replacing = true
          return
        }
        const { x, z, heading } = pose
        const checkpoint = { pose: { x, z, heading }, run: value.run }
        if (saved.legacy) {
          failed = true
          if (
            !migrate(checkpoint) ||
            !validPose(checkpoint.pose) ||
            !isRun(checkpoint.run, tuning, cityBounds)
          )
            return
          failed = false
          pendingLegacy = saved.raw
          persist(checkpoint)
        } else previous = saved.raw
        return checkpoint
      } catch {
        // Invalid saves and unavailable local storage must not block play.
      }
    },
    write({ x, z, heading }: DrivePose, run: Run) {
      persist({ pose: { x, z, heading }, run: run.checkpoint() })
    },
    clear() {
      // Only clear a checkpoint this run loaded or saved. Leaving results can
      // call clear again after another tab has already saved a new run.
      if (previous === null && pendingLegacy === null) return
      try {
        const slot = storage()
        if (slot.getItem(key) === previous) {
          const old = oldKey ? slot.getItem(oldKey) : null
          if (old === null) slot.removeItem(key)
          else if (pendingLegacy === null || pendingLegacy === old) slot.setItem(key, ended)
        }
        previous = pendingLegacy = null
      } catch {
        // The best score and results remain available in memory.
      }
    },
  }
}
