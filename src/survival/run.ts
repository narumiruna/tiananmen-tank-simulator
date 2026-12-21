import { BookThrow, bookDamage, bookRadius } from "../book"
import { campSize, isBus } from "../camp-layout"
import { footprint } from "../footprint"
import { clear, contactHeading, type Position, type Simulation } from "../game"
import {
  attackDamage,
  castMajor,
  hasNextPhase,
  inEffect,
  nextPhase,
  resolveMajor,
  warning,
} from "./encounters"
import { type Ability, type Enemy, enemyAt, leader, ordinary } from "./enemies"
import { distance, Paths } from "./paths"
import { Progress } from "./progress"
import { batchInterval, overheadRules, type Tuning, waveTotal } from "./rules"
import { advanceShots, type Shot } from "./shots"

export type { Ability, Boss, Enemy, Kind } from "./enemies"
export type Hit = Position & {
  enemy: Enemy
  amount: number
  time: number
  crushHeading?: number
  blastHeading?: number
  crushed?: boolean
  book?: boolean
}
export type Effect = Position & {
  kind: Ability | "spit"
  origin: Position
  source: Enemy
  radius: number
  start: number
  active: number
  end: number
  next: number
}

export type Stance = { planted: number; hand: number; swell: number }
export const burstDuration = 0.32

type Visible = (p: Position, radius?: number) => boolean
const epsilon = 1e-9

function copyEnemy(enemy: Enemy): Enemy {
  return {
    ...enemy,
    abilities: [...enemy.abilities],
    encounter: enemy.encounter && { ...enemy.encounter },
  }
}

export class Run {
  readonly overhead: boolean
  readonly developer: boolean
  readonly progress: Progress
  readonly book = new BookThrow()
  enemies: Enemy[] = []
  effects: Effect[] = []
  hits: Hit[] = []
  bursts: (Position & { time: number })[] = []
  readonly stances = new WeakMap<Enemy, Stance>()
  shots: Shot[] = []
  lastShot = -Infinity
  time = 0
  wave = 1
  cleared = 0
  kills = 0
  finalLevelFrom = 1

  private paths = new Paths()
  private random: () => number
  private spawned = 0
  private due = 0
  private arrivalUntil = 0

  constructor(
    random: () => number = Math.random,
    ammoLimited = false,
    settings?: Tuning | "overhead",
  ) {
    this.random = random
    this.overhead = settings === "overhead"
    this.developer = typeof settings === "object"
    this.progress = new Progress(
      random,
      !this.overhead && ammoLimited,
      settings === "overhead" ? overheadRules : settings,
    )
  }

  checkpoint() {
    // Keep source identity across reload, even for an effect whose source is gone.
    const sources = [...this.enemies]
    const indices = new Map(sources.map((enemy, index) => [enemy, index]))
    const effects = this.effects.map(({ source, next, ...effect }) => {
      let index = indices.get(source)
      if (index === undefined) {
        index = sources.length
        indices.set(source, index)
        sources.push(source)
      }
      return {
        ...effect,
        origin: { ...effect.origin },
        source: index,
        next: next === Infinity ? null : next,
      }
    })
    return {
      time: this.time,
      wave: this.wave,
      cleared: this.cleared,
      kills: this.kills,
      spawned: this.spawned,
      due: this.due === Infinity ? null : this.due,
      arrivalUntil: this.arrivalUntil,
      progress: this.progress.checkpoint(),
      book: this.book.checkpoint(),
      shots: this.overhead ? this.shots.map((shot) => ({ ...shot })) : undefined,
      living: this.enemies.length,
      sources: sources.map(copyEnemy),
      effects,
    }
  }

  restore(state: ReturnType<Run["checkpoint"]>) {
    this.time = state.time
    this.wave = state.wave
    this.cleared = state.cleared
    this.kills = state.kills
    this.spawned = state.spawned
    this.due = state.due ?? Infinity
    this.arrivalUntil = state.arrivalUntil
    this.progress.restore(state.progress)
    this.book.restore(state.book)
    this.shots = this.overhead
      ? (state.shots ?? []).map(({ x, z, angle, age }) => ({ x, z, angle, age }))
      : []
    this.lastShot = -Infinity
    this.finalLevelFrom = this.progress.level
    const sources = state.sources.map(copyEnemy)
    this.enemies = sources.slice(0, state.living)
    this.effects = state.effects.map(({ source, next, origin, ...effect }) => ({
      ...effect,
      origin: { ...origin },
      source: sources[source],
      next: next ?? Infinity,
    }))
    // Restored enemies have new identities. Do not replay transient visuals.
    this.paths = new Paths()
    this.hits = []
    this.bursts = []
  }

  get over() {
    return this.progress.armor <= 0
  }

  get boss() {
    return this.enemies.find((enemy) => enemy.boss)
  }

  get intermission() {
    return this.wave === this.cleared ? Math.max(0, this.due - this.time) : 0
  }

  get targets() {
    const boss = this.boss
    return boss?.encounter && this.time < boss.encounter.hiddenUntil
      ? this.enemies.filter((enemy) => enemy !== boss)
      : this.enemies
  }

  get roadblocks() {
    return this.effects.filter((e) => e.kind === "barricade" && this.time >= e.active)
  }

  speedScale(car: Position) {
    const slowed = this.effects.some(
      (e) =>
        (e.kind === "domain" || e.kind === "lockdown" || e.kind === "spotlight") &&
        this.time >= e.active &&
        inEffect(e, car, this.time),
    )
    return (this.progress.stat("speed") / 100) * (slowed ? 0.55 : 1)
  }

  get warning(): "arrival" | "phaseChange" | Ability | null {
    if (this.time + epsilon < (this.boss?.encounter?.transitionUntil ?? 0)) return "phaseChange"
    for (const effect of this.effects) {
      if (effect.kind !== "spit" && this.time + epsilon < effect.active) return effect.kind
    }
    return this.time < this.arrivalUntil ? "arrival" : null
  }

  step(dt: number, car: Simulation, visible: Visible, impact?: Position, blast?: Position) {
    if (this.over || this.progress.choices.length) return
    this.paths.follow(car)
    if (this.time === 0) this.spawnWave(car, visible)
    // A long frame may cross several deadlines. Split at batch boundaries and
    // bound movement, but apply an incoming impact only once.
    do {
      const untilBatch = this.due - this.time
      const delta = Math.min(
        dt,
        0.1,
        this.overhead ? this.progress.shotBoundary : Infinity,
        untilBatch > epsilon ? untilBatch : Infinity,
      )
      this.time += delta
      this.tick(delta, car, visible, impact, blast)
      impact = blast = undefined
      dt -= delta
    } while (dt > epsilon && !this.over && !this.progress.choices.length)
  }

  private place(car: Simulation, visible?: Visible, radius = 3, squad?: Position) {
    const available = (p: Position) => {
      if (visible?.(p, radius)) return false
      for (const prop of car.props) {
        const { kind } = prop
        const bus = isBus(kind)
        if ((prop.crushed && !bus) || prop.kind === "leaflets") continue
        const gap = bus ? campSize[kind][0] / 2 + 0.75 : 3
        if (Math.abs(prop.x - p.x) < gap && distance(prop, p) < gap) return false
      }
      if (this.progress.supplies.some((box) => distance(box, p) < 4)) return false
      return !this.enemies.some((enemy) => distance(enemy, p) < 3)
    }
    if (!visible) return this.paths.spawn(car, 18, 48, this.random, available)
    // Approach in threes. Keep the group together even at street corners, but
    // never trade off-screen placement or a reachable route for formation.
    if (squad) {
      const next = this.paths.spawn(squad, 3, 6, this.random, (p) => {
        const gap = distance(p, car)
        return gap >= 18 && gap <= 30 && available(p)
      })
      if (next) return next
    } else if (radius === 3) {
      const heading = car.slideHeading ?? car.heading
      const dx = Math.sin(heading)
      const dz = -Math.cos(heading)
      const side = Math.floor(this.spawned / 3) % 2 ? 1 : -1
      const flank = this.paths.spawn(car, 18, 30, this.random, (p) => {
        const x = p.x - car.x
        const z = p.z - car.z
        const ahead = (x * dx + z * dz) * Math.sign(car.speed || 1)
        return (z * dx - x * dz) * side > 0 && ahead >= 0 && available(p)
      })
      if (flank) return flank
    }
    return (
      this.paths.spawn(car, 18, 30, this.random, available) ??
      this.paths.spawn(car, 30, 85, this.random, available)
    )
  }

  private spawnWave(car: Simulation, visible: Visible) {
    if (this.time + epsilon < this.due) return
    if (this.cleared === this.wave) {
      this.wave++
      this.spawned = 0
    }
    const { tuning } = this.progress
    const total = waveTotal(this.wave, tuning)
    const opening = this.developer ? tuning.batch : this.overhead ? 12 : 9
    let squad: Position | undefined
    while (this.spawned < total) {
      // Leave the batch due until its last slot is filled. Summons and
      // survivors count against capacity, but never against this quota.
      if (this.enemies.length >= tuning.maxEnemies) return
      if (this.spawned % 3 === 0) squad = undefined
      const point = this.place(car, visible, 3, squad)
      if (!point) return
      squad ??= point
      const kind = ordinary(this.wave, this.random, this.spawned++)
      this.enemies.push(enemyAt(point, car, this.wave, this.time, this.random, kind))
      if (this.spawned >= opening && this.spawned % tuning.batch === 0 && this.spawned < total) {
        this.due = this.time + batchInterval(this.wave, this.enemies.length, tuning)
        return
      }
    }
    const point = this.place(car, visible, this.wave % tuning.majorEvery === 0 ? 7 : 5)
    if (!point) return
    const { kind, boss } = leader(this.wave, this.random, tuning.majorEvery)
    this.enemies.push(
      enemyAt(
        point,
        car,
        this.wave,
        this.time,
        this.random,
        kind,
        boss,
        tuning.majorEvery,
        this.overhead,
      ),
    )
    this.arrivalUntil = this.time + 2.5
    this.due = Infinity
  }

  private tick(dt: number, car: Simulation, visible: Visible, impact?: Position, blast?: Position) {
    this.finalLevelFrom = this.progress.level
    this.hits = this.hits.filter((hit) => this.time - hit.time < 1)
    if (this.bursts.length)
      this.bursts = this.bursts.filter((b) => this.time - b.time < burstDuration)
    // Settle the teleport before either side checks contact. Its visual stays
    // alive, but resolveMajor consumes the deadline so it cannot fire again.
    const arrival = this.effects.find(
      (e) => e.kind === "vanish" && this.time + epsilon >= e.next && this.time + epsilon < e.end,
    )
    if (arrival) resolveMajor(arrival, this.time, this.enemies, car)
    if (this.overhead && this.progress.fire()) {
      this.shots.push({ x: car.x, z: car.z, angle: car.azimuth, age: 0 })
      this.lastShot = this.time - dt
    }
    const impacts = this.overhead ? advanceShots(this.shots, this.targets, dt, car) : []
    if (impact) impacts.push(impact)
    const body = Math.abs(car.speed) > 0.5 ? footprint(car.heading) : undefined
    let xp = 0
    for (const enemy of this.enemies) {
      // Resolve both sides of a contact before deciding who survived.
      const exploded = enemy.hp > 0 && enemy !== arrival?.source && this.attack(enemy, car, dt)
      if (
        enemy.encounter &&
        this.time + epsilon < Math.max(enemy.encounter.hiddenUntil, enemy.encounter.transitionUntil)
      )
        continue
      if (blast && distance(blast, enemy) <= bookRadius) this.hit(enemy, bookDamage, car, "book")
      for (const point of impacts) {
        if (distance(point, enemy) <= this.progress.stat("radius"))
          this.hit(enemy, this.progress.stat("damage"), car, point)
      }
      if (
        body &&
        this.time + epsilon >= enemy.crushAt &&
        body.touches(enemy.x - car.x, enemy.z - car.z, 0.5, 0.5)
      ) {
        this.hit(enemy, this.progress.stat("crush"), car, "tracks")
        enemy.crushAt = this.time + 0.35
      }
      if (enemy.hp <= 0) {
        if (nextPhase(enemy, this.time)) {
          this.effects = this.effects.filter((e) => e.source !== enemy)
          continue
        }
        xp += enemy.xp
        this.kills++
        if (enemy.boss) {
          this.cleared = this.wave
          this.due = this.time + this.progress.tuning.intermission
          this.arrivalUntil = 0
          if (enemy.boss === "mega") this.effect(enemy, enemy, "blast", 14, 1.6)
        }
      } else if (exploded) {
        // Self-destruction is not a player kill or a second damaging effect.
        this.bursts.push({ x: enemy.x, z: enemy.z, time: this.time })
        enemy.hp = 0
      }
    }
    this.enemies = this.enemies.filter((enemy) => enemy.hp > 0)
    this.resolveEffects(car, visible)
    // Fatal damage prevents pickups and regeneration. Settle all XP together
    // so a final level is recorded without ever drawing an upgrade menu.
    this.progress.update(dt, car, () => this.place(car))
    if (xp) this.progress.earn(xp)
    if (!this.over) this.spawnWave(car, visible)
  }

  private hit(enemy: Enemy, amount: number, car: Simulation, source: "tracks" | "book" | Position) {
    if (enemy.hp <= 0) return
    if (enemy.boss === "duality" && enemy.encounter?.phase === 2) amount = Math.ceil(amount / 2)
    enemy.hp = Math.max(0, enemy.hp - amount)
    const hit: Hit = { x: enemy.x, z: enemy.z, enemy, amount, time: this.time }
    // Only this hit can claim the kill, even if other hits share its time.
    const lethal = !enemy.hp && !hasNextPhase(enemy)
    if (source === "tracks") {
      hit.crushed = true
      if (lethal) hit.crushHeading = contactHeading(car, enemy)
    } else if (source === "book") hit.book = true
    else if (lethal) {
      // A direct overhead hit lands at the victim's center. In that case use
      // the line of fire instead of an arbitrary direction from atan2(0, 0).
      const origin = distance(source, enemy) < 0.5 ? car : source
      hit.blastHeading = Math.atan2(enemy.x - origin.x, origin.z - enemy.z)
    }
    this.hits.push(hit)
  }

  private hurt(damage: number) {
    this.progress.armor = Math.max(0, this.progress.armor - damage)
  }

  private attack(enemy: Enemy, car: Simulation, dt: number) {
    const straight = this.paths.straight(enemy, car)
    if (enemy.boss) {
      if (enemy.encounter) {
        if (this.time + epsilon < enemy.encounter.transitionUntil) return false
        castMajor(enemy, car, this.time, straight, this.effects, () => this.place(car))
        const leap = this.effects.find((e) => e.source === enemy && e.kind === "leap")
        if (leap) {
          const t = Math.min(1, (this.time - leap.start) / (leap.active - leap.start))
          enemy.x = leap.origin.x + (leap.x - leap.origin.x) * t
          enemy.z = leap.origin.z + (leap.z - leap.origin.z) * t
          return false
        }
        if (
          this.effects.some((e) => e.source === enemy && e.kind !== "dash" && this.time <= e.active)
        )
          return false
      } else this.special(enemy, car, straight)
      const dash = this.effects.find((e) => e.kind === "dash" && e.source === enemy)
      if (dash) {
        const t = Math.min(1, Math.max(0, (this.time - dash.active) / (dash.end - dash.active)))
        const x = dash.origin.x + (dash.x - dash.origin.x) * t
        const z = dash.origin.z + (dash.z - dash.origin.z) * t
        if (clear(x, z, 0)) {
          enemy.x = x
          enemy.z = z
        }
        if (this.time + epsilon >= dash.next && distance(enemy, car) <= dash.radius) {
          this.hurt(attackDamage(enemy, this.time))
          dash.next = Infinity
          enemy.attackAt = this.time + enemy.interval
        }
        return false
      }
    }
    const gap = straight ? distance(enemy, car) - enemy.range : Infinity
    // Exploders must telegraph on approach: they disappear on the contact tick.
    const swell = enemy.kind === "exploder" ? Math.max(0, 1 - gap / 3) : 0
    let stance = this.stances.get(enemy)
    if (!enemy.boss && !stance && (gap <= 0 || swell > 0)) {
      stance = { planted: 0, hand: -1, swell: 0 }
      this.stances.set(enemy, stance)
    }
    if (gap > 0) {
      if (stance) {
        stance.planted = Math.max(0, stance.planted - dt / 0.18)
        stance.swell = swell
      }
      const speed = enemy.speed * ((enemy.buffUntil ?? 0) > this.time ? 1.5 : 1)
      const target =
        straight && !enemy.boss && gap <= 36 && Math.abs(car.speed) >= 2
          ? this.intercept(enemy, car, speed)
          : car
      this.paths.move(enemy, target, dt * speed, straight)
      return false
    }
    enemy.heading = Math.atan2(car.x - enemy.x, enemy.z - car.z)
    if (stance) stance.planted = 1
    if (this.time + epsilon < enemy.attackAt) return false
    if (stance && enemy.kind === "walker") stance.hand *= -1
    enemy.attackAt = this.time + enemy.interval
    if (enemy.kind === "spitter") this.effect(enemy, car, "spit", 3, 0.75)
    else this.hurt(attackDamage(enemy, this.time))
    return enemy.kind === "exploder" && !enemy.boss
  }

  // On a sustained turn, walkers can cut across the arc instead of following
  // the tracks forever. Runners can also intercept a straight approach.
  private intercept(enemy: Enemy, car: Simulation, speed: number): Position {
    const runner = enemy.kind === "runner"
    if (!runner && (enemy.kind !== "walker" || Math.abs(car.turnRate) < 0.3)) return car
    const heading = car.slideHeading ?? car.heading
    for (let t = 0.5; t <= (runner ? 2 : 4); t += 0.5) {
      const half = (car.turnRate * t) / 2
      const chord = car.speed * t * (half ? Math.sin(half) / half : 1)
      const x = car.x + Math.sin(heading + half) * chord
      const z = car.z - Math.cos(heading + half) * chord
      if ((x - enemy.x) ** 2 + (z - enemy.z) ** 2 > (speed * t + enemy.range) ** 2) continue
      const point = { x, z }
      if (clear(x, z, 0) && this.paths.straight(enemy, point)) return point
    }
    return car
  }

  private special(enemy: Enemy, car: Simulation, straight: boolean) {
    if (this.time + epsilon < enemy.abilityAt) return
    const d = distance(enemy, car)
    for (let i = 0; i < enemy.abilities.length; i++) {
      const kind = enemy.abilities[enemy.abilityIndex++ % enemy.abilities.length]
      if (kind === "summon") this.effect(enemy, enemy, kind, 5, 1.2)
      else if (kind === "quake" && d <= 12) this.effect(enemy, enemy, kind, 12, 1.2)
      else if (kind === "acid" && straight && d <= 32)
        this.effect(enemy, car, kind, enemy.major ? 11 : 6, 1.3, 5)
      else if (kind === "dash" && straight && d <= 30) {
        enemy.heading = Math.atan2(car.x - enemy.x, enemy.z - car.z)
        this.effect(enemy, car, kind, 4, 1, 0.9)
      } else continue
      enemy.abilityAt = this.time + (enemy.boss === "mutant" || enemy.boss === "mother" ? 4 : 6)
      break
    }
  }

  private effect(
    source: Enemy,
    target: Position,
    kind: Effect["kind"],
    radius: number,
    delay: number,
    duration = 0.35,
  ) {
    this.effects.push(warning(source, target, kind, radius, this.time, delay, duration))
  }

  private resolveEffects(car: Simulation, visible: Visible) {
    this.effects = this.effects.filter((effect) => {
      const { source, kind } = effect
      if (this.time + epsilon >= effect.end || (source.encounter && !source.hp)) return false
      // Legacy and mini-boss quakes landing on the lethal tick still count,
      // as do already launched projectiles, pools and death blasts.
      if (
        !source.hp &&
        (kind === "summon" ||
          kind === "dash" ||
          (kind === "quake" && this.time + epsilon < effect.active))
      )
        return false
      if (kind === "dash" || this.time + epsilon < effect.next) return true
      if (kind === "summon") {
        const count = Math.min(
          source.major ? 5 : 3,
          this.progress.tuning.maxEnemies - (this.enemies.length - 1),
        )
        for (let i = 0; i < count; i++) {
          const point = this.place(car, visible)
          if (!point) break
          const kind = source.boss === "marshal" ? "walker" : ordinary(this.wave, this.random)
          this.enemies.push(enemyAt(point, car, this.wave, this.time, this.random, kind))
        }
      } else if (source.encounter) {
        this.hurt(resolveMajor(effect, this.time, this.enemies, car))
        return true
      } else if (distance(effect, car) <= effect.radius) {
        this.hurt(kind === "acid" ? Math.round(source.damage / 3) : attackDamage(source, this.time))
      }
      effect.next = kind === "acid" ? effect.next + 1 : Infinity
      return true
    })
  }
}
