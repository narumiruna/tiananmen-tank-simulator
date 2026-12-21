function field(initial: number, min: number, max: number, step = 1) {
  return { initial, min, max, step }
}

export const statKeys = [
  "damage",
  "rate",
  "radius",
  "capacity",
  "refill",
  "armor",
  "regen",
  "speed",
  "crush",
] as const
export type Stat = (typeof statKeys)[number]

const growth = {
  xpMultiplier: field(1, 0.01, 10, 0.01),
  xpBase: field(80, 1, 999),
  xpStep: field(30, 0, 100),
  pointsPerLevel: field(1, 1, 10),
  maxRank: field(15, 1, 15),
}

const supplies = {
  supplyEvery: field(15, 0.1, 120, 0.1),
  maxSupplies: field(4, 1, 12),
  repair: field(25, 1, 999),
  ammoBox: field(3, 1, 99),
  repairChance: field(50, 0, 100),
}

const waves = {
  waveBase: field(39, 1, 200),
  waveStep: field(9, 0, 50),
  batch: field(3, 1, 30),
  batchDelay: field(3, 0.1, 60, 0.1),
  minDelay: field(1.2, 0.1, 60, 0.1),
  maxEnemies: field(60, 1, 100),
  intermission: field(3, 0, 60, 0.1),
  majorEvery: field(5, 1, 100),
}

export const growthFields = Object.keys(growth) as (keyof typeof growth)[]
export const supplyFields = Object.keys(supplies) as (keyof typeof supplies)[]
export const waveFields = Object.keys(waves) as (keyof typeof waves)[]

export const limits = {
  damage: field(100, 1, 999),
  damageStep: field(20, 0, 998),
  // Leave time for the pending hit even with 100 ms simulation frames.
  rate: field(1, 0.01, 4, 0.01),
  rateStep: field(0.16, 0, 3.99, 0.01),
  radius: field(5, 0.01, 50, 0.01),
  radiusStep: field(0.5, 0, 49.99, 0.01),
  capacity: field(10, 1, 99),
  capacityStep: field(1, 0, 98),
  refill: field(0.25, 0, 10, 0.01),
  refillStep: field(0.04, 0, 10, 0.01),
  armor: field(100, 1, 999),
  armorStep: field(20, 0, 998),
  regen: field(1, 0, 99, 0.01),
  regenStep: field(0.2, 0, 99, 0.01),
  // At 200% the steering factor in Simulation.advance is still positive.
  speed: field(100, 1, 200),
  speedStep: field(5, 0, 199),
  crush: field(80, 1, 999),
  crushStep: field(16, 0, 998),
  ...growth,
  ...supplies,
  ...waves,
}

export type Field = keyof typeof limits
export type Tuning = Readonly<Record<Field, number>>
export const tuningFields = Object.keys(limits) as Field[]
export const rules = Object.freeze(
  Object.fromEntries(tuningFields.map((key) => [key, limits[key].initial])),
) as Tuning

export const overheadRules: Tuning = Object.freeze({
  ...rules,
  damage: 40,
  damageStep: 8,
  rate: 8,
  rateStep: 1,
  radius: 1.5,
  radiusStep: 0.25,
  waveBase: 72,
  waveStep: 18,
  batch: 6,
})

export function isAmmoField(key: Field) {
  return (
    key === "capacity" ||
    key === "capacityStep" ||
    key === "refill" ||
    key === "refillStep" ||
    key === "ammoBox" ||
    key === "repairChance"
  )
}

export function rankLimit(stat: Stat, tuning: Tuning = rules) {
  // Only the built-in modes limit speed separately. Developer drafts and saves
  // use their configured maxRank for every stat, including speed.
  if (stat === "speed" && (tuning === rules || tuning === overheadRules)) return 5
  return tuning.maxRank
}

export function value(stat: Stat, rank: number, tuning = rules) {
  return Math.round((tuning[stat] + tuning[`${stat}Step`] * rank) * 100) / 100
}

export function threshold(level: number, tuning = rules) {
  // Keep early pickups and developer curves intact. Later waves pay more XP
  // per enemy as well as spawning more enemies, especially in overhead mode.
  const late = tuning === rules ? 3 : tuning === overheadRules ? 7 : 0
  return tuning.xpBase + tuning.xpStep * (level - 1) + late * Math.max(0, level - 6) ** 2
}

export function waveTotal(wave: number, tuning = rules) {
  return tuning.waveBase + tuning.waveStep * (wave - 1)
}

export function batchInterval(wave: number, living: number, tuning = rules) {
  const delay = Math.max(tuning.minDelay, tuning.batchDelay * (1 - 0.03 * (wave - 1)))
  return delay * (living >= 48 ? 1.5 : 1)
}

type Problem = { field: Field; reason: "range" | "cap" | "interval" }

export function problem(tuning: Tuning): Problem | undefined {
  for (const field of tuningFields) {
    const n = tuning[field]
    const { min, max, step } = limits[field]
    const scale = 1 / step
    if (!Number.isFinite(n) || n < min || n > max || Math.round(n * scale) / scale !== n) {
      return { field, reason: "range" }
    }
  }
  for (const field of statKeys) {
    if (value(field, rankLimit(field, tuning), tuning) > limits[field].max)
      return { field, reason: "cap" }
  }
  if (tuning.minDelay > tuning.batchDelay) return { field: "minDelay", reason: "interval" }
}

export function parseTuning(raw: unknown): Tuning | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return
  // Old developer settings and checkpoints included the random offer count.
  const tuning = { ...raw } as Tuning & { choices?: unknown }
  delete tuning.choices
  if (Object.keys(tuning).length === tuningFields.length && !problem(tuning))
    return Object.freeze(tuning)
}

export function sameTuning(a: Tuning, b: Tuning) {
  return tuningFields.every((key) => a[key] === b[key])
}
