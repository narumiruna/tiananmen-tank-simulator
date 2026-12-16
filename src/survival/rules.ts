// The options screen and the simulation share these first-release defaults.
export const rules = {
  goal: "endless",
  difficulty: "normal",
  clear: "boss",
  minorBosses: true,
  majorEvery: 5,
  keepEnemies: true,
  intermission: 6,
  maxEnemies: 60,

  growth: "random",
  choices: 3,
  savePoints: true,
  pauseOnLevel: true,
  xpMultiplier: 1,
  maxRank: 5,

  armorRegen: "continuous",
  supplyFrequency: "medium",
  supplyEvery: 15,
  maxSupplies: 4,
  repair: 25,
  refill: 3,
} as const

// [initial value, increase per rank]
const stats = {
  damage: [100, 20],
  rate: [1, 0.16],
  radius: [5, 0.5],
  capacity: [10, 1],
  refill: [0.25, 0.04],
  armor: [100, 20],
  regen: [1, 0.2],
  speed: [100, 5],
  crush: [80, 16],
} as const

export type Stat = keyof typeof stats
export const statKeys = Object.keys(stats) as Stat[]

export type SurvivalMode = "standard" | "limited" | "overhead"

const overheadStats = {
  ...stats,
  damage: [40, 8],
  rate: [8, 1],
  radius: [1.5, 0.25],
} as const

export function value(stat: Stat, rank: number, mode: SurvivalMode = "standard") {
  const [base, step] = mode === "overhead" ? overheadStats[stat] : stats[stat]
  return Math.round((base + step * rank) * 100) / 100
}

export function threshold(level: number) {
  return 80 + 30 * (level - 1)
}
