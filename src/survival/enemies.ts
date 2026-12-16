import type { Position } from "../game"
import { rules } from "./rules"

const species = {
  walker: {
    wave: 1,
    hp: 80,
    damage: 8,
    xp: 10,
    speed: 2.5,
    interval: 1.8,
    range: 3.4,
    boss: "king",
  },
  runner: {
    wave: 2,
    hp: 50,
    damage: 6,
    xp: 12,
    speed: 5.8,
    interval: 1.25,
    range: 3.3,
    boss: "alpha",
  },
  brute: { wave: 3, hp: 240, damage: 18, xp: 24, speed: 2, interval: 2.4, range: 4, boss: "titan" },
  exploder: {
    wave: 4,
    hp: 65,
    damage: 22,
    xp: 16,
    speed: 3.6,
    interval: 1,
    range: 4.5,
    boss: "mega",
  },
  spitter: {
    wave: 6,
    hp: 90,
    damage: 9,
    xp: 18,
    speed: 2.8,
    interval: 3.5,
    range: 25,
    boss: "toxic",
  },
} as const

export type Kind = keyof typeof species
export type Ability = "summon" | "dash" | "quake" | "blast" | "acid"
const kinds = Object.keys(species) as Kind[]
const majors = ["behemoth", "mother", "plague", "abomination"] as const
export type Boss = (typeof species)[Kind]["boss"] | (typeof majors)[number] | "mutant"

const abilities: Record<Exclude<Boss, "mutant">, Ability[]> = {
  king: ["summon"],
  alpha: ["dash"],
  titan: ["quake"],
  mega: ["blast"],
  toxic: ["acid"],
  behemoth: ["dash", "quake"],
  mother: ["summon"],
  plague: ["acid"],
  abomination: ["quake", "summon", "acid", "dash"],
}

export type Enemy = Position & {
  kind: Kind
  boss: Boss | null
  major: boolean
  heading: number
  maxHp: number
  hp: number
  speed: number
  interval: number
  range: number
  damage: number
  xp: number
  abilities: Ability[]
  abilityIndex: number
  abilityAt: number
  attackAt: number
  crushAt: number
}

export function isKind(value: unknown): value is Kind {
  return typeof value === "string" && Object.hasOwn(species, value)
}

export function isBoss(value: unknown): value is Boss {
  return typeof value === "string" && (value === "mutant" || Object.hasOwn(abilities, value))
}

export function isAbility(value: unknown): value is Ability {
  return (
    value === "summon" ||
    value === "dash" ||
    value === "quake" ||
    value === "blast" ||
    value === "acid"
  )
}

function mutation(random: () => number) {
  const deck: Ability[] = ["dash", "acid", "summon", "quake"]
  const draws: Ability[] = []
  while (draws.length < 3) draws.push(deck.splice(Math.floor(random() * deck.length), 1)[0])
  return draws
}

// Open with each unlocked kind (newest first), then weight the pool toward
// a different kind each wave. Summons draw from the pool without advancing it.
export function ordinary(wave: number, random: () => number, slot?: number) {
  const pool = kinds.filter((kind) => species[kind].wave <= wave)
  if (slot !== undefined && slot < pool.length) return pool[pool.length - 1 - slot]
  pool.push(pool[(wave - 1) % pool.length])
  return pool[Math.floor(random() * pool.length)]
}

export function leader(
  wave: number,
  random: () => number,
  majorEvery = rules.majorEvery,
): { kind: Kind; boss: Boss } {
  if (wave % majorEvery === 0) {
    const boss = majors.at(wave / majorEvery - 1) ?? "mutant"
    if (boss === "mutant") return { kind: kinds[Math.floor(random() * kinds.length)], boss }
    const kind = boss === "mother" ? "walker" : boss === "plague" ? "spitter" : "brute"
    return { kind, boss }
  }
  const pool = kinds.filter((kind) => species[kind].wave <= wave)
  const kind = pool[Math.floor(random() * pool.length)]
  return { kind, boss: species[kind].boss }
}

export function enemyAt(
  point: Position,
  player: Position,
  wave: number,
  time: number,
  random: () => number,
  kind: Kind,
  boss: Boss | null = null,
  majorEvery = rules.majorEvery,
): Enemy {
  const base = species[kind]
  const major = !!boss && wave % majorEvery === 0
  const n = wave - 1
  const hp = Math.round((major ? 1600 : boss ? 650 : base.hp) * (1 + 0.12 * n))
  return {
    x: point.x,
    z: point.z,
    heading: Math.atan2(player.x - point.x, point.z - player.z),
    kind,
    boss,
    major,
    hp,
    maxHp: hp,
    damage: Math.round((major ? 36 : boss ? 24 : base.damage) * (1 + 0.06 * n)),
    xp: Math.round((major ? 250 : boss ? 100 : base.xp) * (1 + 0.08 * n)),
    speed: boss ? base.speed + 1.5 : base.speed,
    interval: boss ? 2.5 : base.interval,
    range: boss && kind !== "spitter" ? 4.8 : base.range,
    abilities: boss === "mutant" ? mutation(random) : boss ? abilities[boss] : [],
    abilityAt: time + 3,
    abilityIndex: 0,
    attackAt: time,
    crushAt: time,
  }
}
