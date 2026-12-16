import type { Position } from "../game"
import { isAmmoField, rules, type Stat, statKeys, type Tuning, threshold, value } from "./rules"

export type Supply = Position & { kind: "repair" | "ammo" }

// Include tangent passes despite rounding in world coordinates and projection.
const pickupRadius = 3 + 1e-12
// Allow for rounding error when a boundary falls exactly on a frame.
const epsilon = 1e-9

function inReach(box: Supply, to: Position, from?: Position) {
  if (Math.hypot(box.x - to.x, box.z - to.z) <= pickupRadius) return true
  // Only sweep for a box that entered and left range between samples.
  if (!from) return false
  const dx = to.x - from.x
  const dz = to.z - from.z
  const lengthSq = dx * dx + dz * dz
  if (!lengthSq) return false
  const x = box.x - from.x
  const z = box.z - from.z
  if (Math.hypot(x, z) <= pickupRadius) return false
  const t = (x * dx + z * dz) / lengthSq
  return t > 0 && t < 1 && Math.hypot(x - t * dx, z - t * dz) <= pickupRadius
}

export class Progress {
  ranks: Record<Stat, number> = {
    damage: 0,
    rate: 0,
    radius: 0,
    capacity: 0,
    refill: 0,
    armor: 0,
    regen: 0,
    speed: 0,
    crush: 0,
  }
  readonly tuning: Tuning
  armor: number
  ammo: number
  level = 1
  xp = 0
  points = 0
  choices: Stat[] = []
  supplies: Supply[] = []

  readonly ammoLimited: boolean
  private random: () => number
  private cooldown = 0
  private partialAmmo = 0
  private supplyTime = 0
  private previous?: Position

  constructor(random: () => number, ammoLimited = false, tuning = rules) {
    this.random = random
    this.ammoLimited = ammoLimited
    this.tuning = tuning
    this.armor = this.stat("armor")
    this.ammo = this.stat("capacity")
  }

  // Split a long simulation step at the next automatic shot instead of losing
  // the unused part of a frame to the cooldown clamp.
  get shotBoundary() {
    return this.cooldown > epsilon ? this.cooldown : 1 / this.stat("rate")
  }

  checkpoint() {
    return {
      ranks: { ...this.ranks },
      armor: this.armor,
      ammo: this.ammo,
      level: this.level,
      xp: this.xp,
      points: this.points,
      choices: [...this.choices],
      supplies: this.supplies.map((box) => ({ ...box })),
      cooldown: this.cooldown,
      partialAmmo: this.partialAmmo,
      supplyTime: this.supplyTime,
    }
  }

  restore(state: ReturnType<Progress["checkpoint"]>) {
    // The pickup sweep begins at the restored vehicle, never at its old spawn.
    this.ranks = { ...state.ranks }
    this.armor = state.armor
    this.ammo = state.ammo
    this.level = state.level
    this.xp = state.xp
    this.points = state.points
    this.draw(state.choices)
    this.supplies = state.supplies
      .filter((box) => this.ammoLimited || box.kind === "repair")
      .map(({ x, z, kind }) => ({ x, z, kind }))
    this.cooldown = state.cooldown
    this.partialAmmo = state.partialAmmo
    this.supplyTime = state.supplyTime
    this.previous = undefined
  }

  stat(key: Stat, rank = this.ranks[key]) {
    return value(key, rank, this.tuning)
  }

  get target() {
    return threshold(this.level, this.tuning)
  }

  earn(xp: number) {
    // Keep fractional XP exact across multiple level-ups.
    let hundredths = Math.round((this.xp + xp * this.tuning.xpMultiplier) * 100)
    const before = this.level
    while (hundredths >= this.target * 100) {
      // A flat XP curve can grant many levels in one wave.
      const levels = this.tuning.xpStep ? 1 : Math.floor(hundredths / (this.target * 100))
      hundredths -= this.target * 100 * levels
      this.level += levels
      this.points += levels * this.tuning.pointsPerLevel
    }
    this.xp = hundredths / 100
    if (this.level > before && this.armor > 0) this.draw()
  }

  choose(key: Stat | null) {
    if (key === null) {
      this.choices = []
      return
    }
    if (!this.choices.includes(key)) return
    this.ranks[key]++
    this.points--
    this.draw()
  }

  private draw(saved?: Stat[]) {
    this.choices = []
    if (!this.points) return
    const available = statKeys.filter(
      (key) => this.ranks[key] < this.tuning.maxRank && (this.ammoLimited || !isAmmoField(key)),
    )
    // Reserve valid saved offers before replacing any that no longer apply.
    const pool = available.filter((key) => !saved?.includes(key))
    const count = saved?.length ?? this.tuning.choices
    for (let i = 0; i < count; i++) {
      const key = saved?.[i]
      if (key && available.includes(key)) this.choices.push(key)
      else if (pool.length) {
        const index = Math.floor(this.random() * pool.length)
        this.choices.push(pool.splice(index, 1)[0])
      }
    }
  }

  private get inactive() {
    return this.armor <= 0 || this.choices.length > 0
  }

  fire() {
    if (this.inactive || this.cooldown > epsilon) return false
    if (this.ammoLimited) {
      if (this.ammo <= 0) return false
      this.ammo--
    }
    this.cooldown = 1 / this.stat("rate")
    return true
  }

  update(dt: number, player: Position, spawn: () => Position | undefined) {
    if (this.inactive) return
    this.cooldown = Math.max(0, this.cooldown - dt)
    const maxArmor = this.stat("armor")
    const capacity = this.stat("capacity")
    this.armor += dt * this.stat("regen")
    if (this.armor + epsilon >= maxArmor) this.armor = maxArmor
    if (this.ammoLimited && this.ammo < capacity) {
      this.partialAmmo += dt * this.stat("refill")
      const rounds = Math.floor(this.partialAmmo + epsilon)
      this.partialAmmo = Math.max(0, this.partialAmmo - rounds)
      this.ammo = Math.min(capacity, this.ammo + rounds)
    }

    const from = dt > 0 ? this.previous : undefined
    this.previous = { x: player.x, z: player.z }
    const existing = this.supplies.length
    this.spawnSupplies(dt, spawn)
    for (let i = this.supplies.length - 1; i >= 0; i--) {
      const box = this.supplies[i]
      if (!inReach(box, player, i < existing ? from : undefined)) continue
      if (box.kind === "repair") {
        if (this.armor >= maxArmor) continue
        this.armor = Math.min(maxArmor, this.armor + this.tuning.repair)
      } else {
        if (!this.ammoLimited || this.ammo >= capacity) continue
        this.ammo = Math.min(capacity, this.ammo + this.tuning.ammoBox)
      }
      this.supplies.splice(i, 1)
    }
    // Neither time at capacity nor a partial round can be banked for later.
    if (this.ammoLimited && this.ammo === capacity) this.partialAmmo = 0
  }

  private spawnSupplies(dt: number, spawn: () => Position | undefined) {
    const { maxSupplies, supplyEvery, repairChance } = this.tuning
    if (this.supplies.length >= maxSupplies) return
    this.supplyTime += dt
    while (this.supplyTime + epsilon >= supplyEvery) {
      const pos = spawn()
      if (!pos) {
        // Retry one pending box when a reachable location becomes available.
        this.supplyTime = supplyEvery
        return
      }
      const kind = this.ammoLimited && this.random() >= repairChance / 100 ? "ammo" : "repair"
      this.supplies.push({ x: pos.x, z: pos.z, kind })
      this.supplyTime = Math.max(0, this.supplyTime - supplyEvery)
      if (this.supplies.length === maxSupplies) this.supplyTime = 0
    }
  }
}
