import { Vector3 } from "three"
import { describe, expect, it, vi } from "vitest"
import { chaseAngle } from "../src/camera"
import { cityBounds } from "../src/city"
import { driveSaveKey, gameSaveKey } from "../src/drive-save"
import { clear, flagZ, monumentZ, Simulation } from "../src/game"
import { createSurvivalSave } from "../src/survival/checkpoint"
import { warning } from "../src/survival/encounters"
import { enemyAt, leader } from "../src/survival/enemies"
import { rules, statKeys } from "../src/survival/rules"
import { Run } from "../src/survival/run"
import { shotLifetime, shotSpeed } from "../src/survival/shots"

const key = gameSaveKey("/game/", "survival")
const neverVisible = () => false
const unlimitedStats = ["damage", "rate", "radius", "armor", "regen", "speed", "crush"] as const

function fixture() {
  const records = new Map<string, string>()
  const access = () => ({
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, raw: string) => records.set(key, raw),
    removeItem: (key: string) => records.delete(key),
  })
  const store = createSurvivalSave(key, access)
  const car = Object.assign(new Simulation(), { x: -5, z: 10, heading: -0.4 })
  const run = new Run(() => 0.25)
  run.step(1, car, neverVisible)
  return { records, access, store, car, run }
}

function majorFixture(wave: number) {
  const setup = fixture()
  const { car, run } = setup
  run.wave = wave
  run.cleared = wave - 1
  const random = () => 0.25
  const { kind, boss } = leader(wave, random)
  const source = enemyAt({ x: 20, z: 20 }, car, wave, run.time, random, kind, boss)
  if (!source.encounter) throw new Error("Missing encounter")
  run.enemies = [source, run.enemies[0]]
  return { ...setup, source, encounter: source.encounter }
}

describe("survival checkpoints", () => {
  it("preserves the vehicle, run timers, progression, offers and supply state", () => {
    const { access, store, car, run } = fixture()
    run.progress.armor = 73.5
    run.progress.ammo = 4
    run.progress.earn(80)
    run.progress.supplies.push({ x: -10, z: 20, kind: "repair" })
    store.write(car, run)

    const save = createSurvivalSave(key, access).load()
    expect(save?.pose).toEqual({ x: -5, z: 10, heading: -0.4 })
    expect(save?.run).toEqual(run.checkpoint())
    if (!save) throw new Error("Missing checkpoint")
    const restored = new Run(() => 0.25)
    restored.restore(save.run)
    expect(restored.checkpoint()).toEqual(run.checkpoint())
    expect(restored.progress.choices).not.toBe(run.progress.choices)
    // An open upgrade stays open, and background wall-clock time does not advance the run.
    restored.step(600, car, neverVisible)
    expect(restored.time).toBe(run.time)
    expect(restored.progress.points).toBe(1)
  })

  it.each([false, true])(
    "resumes windup, flight and spent throws without reapplying a blast (overhead: %s)",
    (overhead) => {
      const { store, car, records } = fixture()
      const fresh = () => new Run(() => 0, false, overhead ? "overhead" : undefined)
      const original = fresh()
      const target = new Vector3(35, 0, 0)
      const normal = new Vector3(0, 1, 0)
      const hand = () => new Vector3(0, 3, 0)
      function resume(run: Run) {
        store.write(car, run)
        const state = store.load()?.run
        if (!state) throw new Error("Missing throw checkpoint")
        const next = fresh()
        next.restore(state)
        expect(next.book.checkpoint()).toEqual(run.book.checkpoint())
        return next
      }
      original.book.start(target, normal)
      original.book.advance(0.25, hand)
      const windup = resume(original)
      windup.book.advance(0.5, hand)
      const flying = resume(windup)
      const state = flying.checkpoint()
      const moved = vi.fn(() => new Vector3(30, 0, 0))
      expect(flying.book.advance(0.75, moved)).toEqual({ point: target, normal })
      expect(moved).not.toHaveBeenCalled()
      const spent = resume(flying)
      expect(spent.book.advance(2, hand)).toBeUndefined()
      expect(spent.book.cooldown).toBeCloseTo(6.5)

      for (const book of [
        { ...state.book, cooldown: 11 },
        { ...state.book, origin: undefined },
        { ...state.book, target: { x: 5, y: null, z: 1 } },
        { ...state.book, normal: { x: 0, y: 0, z: 0 } },
        { ...state.book, cooldown: 8 },
        { ...state.book, duration: null },
        { ...state.book, duration: 0.44 },
        { ...state.book, duration: 1.51 },
        { ...state.book, duration: 0.5, cooldown: 9 },
        { ...state.book, duration: 1, origin: undefined, cooldown: 10 },
        { cooldown: 7, duration: 1 },
      ]) {
        records.set(key, JSON.stringify({ pose: car, run: { ...state, book } }))
        expect(store.load()).toBeUndefined()
      }
      records.set(key, JSON.stringify({ pose: car, run: { ...state, book: undefined } }))
      const old = store.load()
      if (!old) throw new Error("Old save was rejected")
      spent.restore(old.run)
      expect(spent.book.cooldown).toBe(0)
    },
  )

  it.each([
    [-1258, -35],
    [1754, -41],
  ])("resumes a city encounter at (%i, %i)", (x, z) => {
    const { car, records, access } = fixture()
    const slot = gameSaveKey("/game/", "overhead")
    const store = createSurvivalSave(slot, access, "overhead")
    const run = new Run(() => 0.25, false, "overhead")
    Object.assign(car, { x, z })
    run.step(0.7, car, neverVisible)
    run.progress.supplies.push({ x: x - 8, z, kind: "repair" })
    const source = run.enemies[0]
    run.effects.push({
      source,
      kind: "spit",
      origin: { x: source.x, z: source.z },
      x,
      z,
      radius: 3,
      start: 0.5,
      active: 1.25,
      end: 1.6,
      next: 1.25,
    })
    run.book.start(new Vector3(x + 20, 1, z), new Vector3(0, 1, 0))
    run.book.advance(0.65, () => new Vector3(x, 3, z))
    expect(run.shots.length).toBeGreaterThan(0)
    store.write(car, run)
    expect(store.load()).toEqual({ pose: { x, z, heading: car.heading }, run: run.checkpoint() })
    const state = run.checkpoint()
    for (const invalid of [
      { x: cityBounds.east + 1 },
      { x: cityBounds.west - 1 },
      { z: cityBounds.north - 1 },
      { z: cityBounds.south + 1 },
    ]) {
      const sources = [{ ...source, ...invalid }, ...state.sources.slice(1)]
      records.set(slot, JSON.stringify({ pose: car, run: { ...state, sources } }))
      expect(store.load()).toBeUndefined()
    }
  })

  it("isolates overhead saves and validates shots in flight", () => {
    const { store, car, run, records, access } = fixture()
    store.write(car, run)
    const slot = gameSaveKey("/game/", "overhead")
    const overhead = createSurvivalSave(slot, access, "overhead")
    const original = new Run(() => 0.25, false, "overhead")
    original.step(0.7, car, neverVisible)
    overhead.write(car, original)
    const state = overhead.load()?.run
    if (!state) throw new Error("Missing overhead save")
    const resumed = new Run(() => 0.25, false, "overhead")
    resumed.restore(state)
    resumed.step(0.2, car, neverVisible)
    original.step(0.2, car, neverVisible)
    expect(resumed.shots.length).toBeGreaterThan(0)
    expect(resumed.checkpoint()).toEqual(original.checkpoint())
    expect(state.shots).not.toEqual(resumed.shots)
    const shot = { x: 0, z: 0, angle: 0, age: 0 }
    for (const shots of [
      [{ ...shot, age: -1 }],
      [{ ...shot, age: 2 }],
      [{ ...shot, x: cityBounds.east + shotSpeed * shotLifetime + 1 }],
      [{ ...shot, x: cityBounds.west - shotSpeed * shotLifetime - 1 }],
      [{ ...shot, angle: null }],
      [{ ...shot, angle: "0" }],
      Array(500).fill(shot),
    ]) {
      records.set(slot, JSON.stringify({ pose: car, run: { ...state, shots } }))
      expect(overhead.load()).toBeUndefined()
    }
    overhead.clear()
    expect(store.load()?.run).toEqual(run.checkpoint())
  })

  it.each([-1, 1])("resumes overhead shots tracking across south (direction %i)", (sign) => {
    const { access, car } = fixture()
    const slot = gameSaveKey("/game/", "overhead")
    const original = new Run(() => 0.25, false, "overhead")
    original.wave = 9
    original.cleared = 8
    car.azimuth = chaseAngle(sign * 0.99 * Math.PI, -sign * 0.9 * Math.PI, 1 / 30, 1 / 3)
    original.step(1 / 30, car, neverVisible)
    expect(sign * original.shots[0].angle).toBeCloseTo((77 / 75) * Math.PI, 12)
    createSurvivalSave(slot, access, "overhead").write(car, original)

    const saved = createSurvivalSave(slot, access, "overhead").load()
    expect(saved?.run.wave).toBe(9)
    if (!saved) throw new Error("Missing overhead checkpoint")
    const resumed = new Run(() => 0.25, false, "overhead")
    resumed.restore(saved.run)
    resumed.step(0.1, car, neverVisible)
    original.step(0.1, car, neverVisible)
    expect(resumed.checkpoint()).toEqual(original.checkpoint())
  })

  it("applies the larger quota only to overhead saves and resumes old boss fights", () => {
    const { access, car, records, store } = fixture()
    const slot = gameSaveKey("/game/", "overhead")
    const overhead = createSurvivalSave(slot, access, "overhead")
    const run = new Run(() => 0.25, false, "overhead")
    run.restore({ ...run.checkpoint(), time: 24, spawned: 66, due: 30 })
    run.step(6, car, neverVisible)
    overhead.write(car, run)
    expect(overhead.load()?.run).toMatchObject({ spawned: 72, due: null })
    store.write(car, run)
    expect(store.load()).toBeUndefined()

    const state = run.checkpoint()
    records.set(slot, JSON.stringify({ pose: car, run: { ...state, spawned: 73 } }))
    expect(overhead.load()).toBeUndefined()

    // A boss already present under either old quota must not trigger more spawns.
    for (const spawned of [18, 36]) {
      records.set(slot, JSON.stringify({ pose: car, run: { ...state, spawned } }))
      const old = overhead.load()
      if (!old) throw new Error("Missing old overhead save")
      run.restore(old.run)
      run.step(1, car, neverVisible)
      expect(run.checkpoint().spawned).toBe(spawned)
      expect(run.boss).toBeDefined()
    }
  })

  it.each([false, true])("expands a legacy upgrade menu (overhead: %s)", (overhead) => {
    const { access, car } = fixture()
    const mode = overhead ? "overhead" : undefined
    const slot = overhead ? gameSaveKey("/game/", "overhead") : key
    const store = createSurvivalSave(slot, access, mode)
    const original = new Run(() => 0, false, mode)
    original.progress.earn(330)
    original.progress.choices = ["regen", "speed", "armor"]
    store.write(car, original)

    const random = vi.fn(() => 0.99)
    function resume() {
      const saved = store.load()
      if (!saved) throw new Error("Missing upgrade checkpoint")
      const resumed = new Run(random, true, mode)
      resumed.restore(saved.run)
      return resumed
    }
    const resumed = resume()
    expect(resumed.progress).toMatchObject({
      level: 4,
      points: 3,
      choices: overhead ? unlimitedStats : statKeys,
    })
    resumed.progress.choose("damage")
    store.write(car, resumed)
    const next = resume()
    expect(next.checkpoint()).toEqual(resumed.checkpoint())
    next.progress.choose("damage")
    next.progress.choose(null)
    store.write(car, next)
    const deferred = resume()
    expect(deferred.progress).toMatchObject({ points: 1, ranks: { damage: 2 }, choices: [] })
    deferred.progress.earn(deferred.progress.target)
    expect(deferred.progress.points).toBe(2)
    expect(deferred.progress.choices).toEqual(overhead ? unlimitedStats : statKeys)
    expect(random).not.toHaveBeenCalled()
  })

  it("keeps an old maxed run closed until the next level and allows upgrades past rank five", () => {
    const { store, car, run } = fixture()
    const { progress } = run
    for (const stat of unlimitedStats) progress.ranks[stat] = 5
    progress.level = 38
    progress.points = 2
    store.write(car, run)
    const saved = store.load()
    if (!saved) throw new Error("Missing old maxed run")
    const resumed = new Run()
    resumed.restore(saved.run)
    expect(resumed.checkpoint()).toEqual(run.checkpoint())
    resumed.progress.earn(resumed.progress.target)
    expect(resumed.progress.choices).toEqual(unlimitedStats.filter((key) => key !== "speed"))
    resumed.progress.choose("speed")
    resumed.progress.choose("damage")
    expect(resumed.progress).toMatchObject({ points: 2, ranks: { speed: 5, damage: 6 } })
    store.write(car, resumed)
    expect(store.load()?.run).toEqual(resumed.checkpoint())
  })

  it("rejects ranks above their limits and invalid upgrade lists", () => {
    const { store, run, car, records } = fixture()
    const state = run.checkpoint()
    const ranks = { ...state.progress.ranks, speed: 5, damage: 15 }
    const progress = { ...state.progress, ranks, level: 22, points: 1, choices: ["armor"] }
    for (const change of [
      { ranks: { ...ranks, speed: 6 } },
      { ranks: { ...ranks, damage: 16 } },
      { choices: ["speed"] },
      { choices: ["damage"] },
      { choices: ["armor", "armor"] },
      { choices: ["unknown"] },
      { points: 0 },
    ]) {
      const invalid = { ...state, progress: { ...progress, ...change } }
      records.set(key, JSON.stringify({ pose: car, run: invalid }))
      expect(store.load()).toBeUndefined()
    }
    records.set(key, JSON.stringify({ pose: car, run: { ...state, progress } }))
    expect(store.load()?.run.progress).toEqual(progress)
  })

  it("switches limits across saves without losing progress or banking ammo", () => {
    const { store, car } = fixture()
    const limited = new Run(() => 0, true)
    limited.wave = 4
    limited.cleared = 3
    const p = limited.progress
    p.ammo = 0
    p.ranks.capacity = 2
    p.update(2, car, () => undefined)
    p.armor = 71
    p.earn(80)
    p.choices = ["capacity", "damage", "refill"]
    const repair = { x: -10, z: 20, kind: "repair" } as const
    p.supplies.push(repair, { x: 5, z: 15, kind: "ammo" })
    store.write(car, limited)

    const saved = store.load()
    if (!saved) throw new Error("Missing limited checkpoint")
    const unlimited = new Run(() => 0)
    unlimited.restore(saved.run)
    expect(unlimited).toMatchObject({ wave: 4, cleared: 3 })
    expect(unlimited.progress).toMatchObject({
      armor: 71,
      points: 1,
      ranks: { capacity: 2 },
      supplies: [repair],
      choices: unlimitedStats,
    })
    unlimited.progress.choose(null)
    expect(unlimited.progress.fire()).toBe(true)
    unlimited.progress.update(8, car, () => undefined)
    store.write(car, unlimited)

    const next = store.load()
    if (!next) throw new Error("Missing unlimited checkpoint")
    expect(next.run.progress).toMatchObject({ ammo: 0, partialAmmo: 0.5, choices: [], points: 1 })
    const resumed = new Run(() => 0.99, true)
    resumed.restore(next.run)
    expect(resumed.progress.choices).toEqual([])
    expect(resumed.progress.fire()).toBe(false)
    resumed.progress.update(2, car, () => undefined)
    expect(resumed.progress.ammo).toBe(1)
    expect(resumed.progress.supplies).toEqual([repair])
    resumed.progress.update(3, car, () => ({ x: 5, z: 15 }))
    expect(resumed.progress.supplies.map((box) => box.kind)).toEqual(["repair", "ammo"])
  })

  it("loads a checkpoint saved on the frame a supply appears at 10 FPS", () => {
    const { access, store, car } = fixture()
    const run = new Run(() => 0.25)
    // Isolate the supply deadline from enemy damage to the parked vehicle.
    run.restore({ ...run.checkpoint(), due: rules.supplyEvery + 1 })
    for (let i = 0; i < rules.supplyEvery * 10; i++) run.step(0.1, car, neverVisible)
    expect(run.progress.supplies).toHaveLength(1)

    store.write(car, run)
    const save = createSurvivalSave(key, access).load()
    expect(save?.run.progress.supplyTime).toBe(0)
    expect(save?.run.progress.supplies).toEqual(run.progress.supplies)
  })

  it("resumes a boss encounter after a summon fills the last regular slot", () => {
    const { access, store, car, run } = fixture()
    const boss = enemyAt({ x: 20, z: 20 }, car, 1, run.time, () => 0.25, "walker", "king")
    run.enemies = Array.from({ length: rules.maxEnemies - 1 }, () => ({ ...run.enemies[0] }))
    run.enemies.push(boss)
    run.step(4.2, car, neverVisible)
    expect(run.enemies).toHaveLength(rules.maxEnemies + 1)
    expect(run.effects[0].kind).toBe("summon")

    store.write(car, run)
    const save = createSurvivalSave(key, access).load()
    if (!save) throw new Error("Missing checkpoint at the enemy limit")
    const restored = new Run()
    restored.restore(save.run)
    expect(restored.checkpoint()).toEqual(run.checkpoint())
    expect(restored.effects[0].source).toBe(restored.boss)
  })

  it.each([
    [5, 1],
    [10, 1],
    [15, 1],
    [20, 1],
    [25, 1],
    [30, 1],
    [35, 1],
    [40, 1],
    [45, 1],
    [45, 2],
    [50, 1],
    [50, 2],
    [55, 1],
    [55, 2],
    [55, 3],
    [55, 4],
    [60, 1],
  ])("resumes wave %i phase %i without rerolling a major", (wave, phase) => {
    const { car, store, run, source, encounter } = majorFixture(wave)
    expect(encounter.enhanced).toBe(wave >= 60)
    encounter.phase = phase
    if (phase > 1) encounter.revives = 0
    expect(encounter.revives).toBe(wave === 50 && phase === 1 ? 1 : 0)
    if (wave === 35) encounter.hiddenUntil = run.time + 2
    if (phase > 1) encounter.transitionUntil = run.time + 1
    source.hp -= 123
    source.abilityIndex = 1
    run.enemies[1].buffUntil = run.time + 4
    for (const kind of source.abilities) {
      run.effects.push({
        kind,
        source,
        x: car.x,
        z: car.z,
        origin: { x: source.x, z: source.z },
        radius: 5,
        start: run.time,
        active: run.time + 1,
        end: run.time + 3,
        next: run.time + 2,
      })
    }
    store.write(car, run)
    const saved = store.load()
    if (!saved) throw new Error("Missing major save")
    const restored = new Run(() => 0.99)
    restored.restore(saved.run)
    expect(restored.boss).toEqual(source)
    expect(restored.enemies[1].buffUntil).toBe(run.time + 4)
    expect(restored.effects).toEqual(run.effects)
    for (const effect of restored.effects) expect(effect.source).toBe(restored.boss)
  })

  it("isolates mutable encounter state at checkpoint and restore", () => {
    const { run, encounter } = majorFixture(50)
    const snapshot = run.checkpoint()
    expect(snapshot.sources[0].encounter).not.toBe(encounter)
    run.restore(snapshot)
    expect(run.boss?.encounter).not.toBe(snapshot.sources[0].encounter)
  })

  it("keeps separate enhanced encounters in the survival and overhead slots", () => {
    const { car, access, run, store } = majorFixture(60)
    const overhead = createSurvivalSave(gameSaveKey("/game/", "overhead"), access, "overhead")
    const random = () => 0.9
    const other = new Run(random, false, "overhead")
    other.wave = 60
    other.cleared = 59
    const { kind, boss } = leader(other.wave, random)
    other.enemies.push(enemyAt({ x: 5, z: 6 }, car, other.wave, other.time, random, kind, boss))
    expect(other.boss?.boss).not.toBe(run.boss?.boss)
    store.write(car, run)
    overhead.write(car, other)
    const saved = overhead.load()
    if (!saved) throw new Error("Missing overhead encounter")
    const restored = new Run(() => 0, false, "overhead")
    restored.restore(saved.run)
    expect(restored.boss).toEqual(other.boss)
    expect(store.load()?.run).toEqual(run.checkpoint())
    run.enemies.push(...other.enemies)
    store.write(car, run)
    expect(store.load()).toBeUndefined()
  })

  it.each(["behemoth", "mother", "plague", "abomination", "mutant"] as const)(
    "keeps a legacy %s fight without encounter state",
    (boss) => {
      const { car, store, run } = fixture()
      const source = enemyAt({ x: 20, z: 20 }, car, 5, run.time, () => 0.25, "brute", boss)
      run.enemies = [source]
      store.write(car, run)
      const saved = store.load()
      if (!saved) throw new Error("Missing legacy save")
      const restored = new Run()
      restored.restore(saved.run)
      expect(restored.boss).toEqual(source)
      expect(restored.boss?.encounter).toBeUndefined()
    },
  )

  it("keeps lingering attacks from a defeated major alongside the next boss", () => {
    const { car, store, run, records } = majorFixture(60)
    const { source: dead, encounter } = majorFixture(55)
    dead.hp = 0
    encounter.phase = 4
    run.effects.push({
      kind: "sunfall",
      source: dead,
      x: 0,
      z: 0,
      origin: { x: dead.x, z: dead.z },
      radius: 4,
      start: run.time,
      active: run.time,
      end: run.time + 3,
      next: Infinity,
    })
    store.write(car, run)
    const saved = store.load()
    if (!saved) throw new Error("Missing lingering attack")
    const restored = new Run()
    restored.restore(saved.run)
    expect(restored.effects[0].source).toEqual(dead)
    expect(restored.enemies).not.toContain(restored.effects[0].source)
    expect(restored.boss).toEqual(run.boss)
    for (const change of [
      { kind: "phaseChange" },
      { kind: "sonic", radius: 1e12 },
      { kind: "leap", active: run.time },
    ]) {
      const effects = [{ ...saved.run.effects[0], ...change }]
      records.set(key, JSON.stringify({ pose: car, run: { ...saved.run, effects } }))
      expect(store.load()).toBeUndefined()
    }
    encounter.phase = 5
    store.write(car, run)
    expect(store.load()).toBeUndefined()
  })

  it("rejects invalid encounters, ability lists and buff timers", () => {
    const { records, car, store, run, source } = majorFixture(50)
    const state = run.checkpoint()
    const regular = run.enemies[1]
    const { encounter, abilities } = source
    for (const change of [
      { encounter: undefined },
      { encounter: null },
      { encounter: [] },
      { encounter: { ...encounter, extra: true } },
      { encounter: { ...encounter, enhanced: 1 } },
      { encounter: { ...encounter, hiddenUntil: -1 } },
      { encounter: { ...encounter, transitionUntil: Infinity } },
      { encounter: { ...encounter, phase: 0 } },
      { encounter: { ...encounter, phase: 1.5 } },
      { encounter: { ...encounter, phase: 2 } },
      { encounter: { ...encounter, revives: 0 } },
      { encounter: { ...encounter, revives: 2 } },
      { major: false },
      { abilities: [] },
      { abilities: [...abilities].reverse() },
      { abilities: [...abilities, "dash"] },
      { ...regular, encounter },
      { ...regular, encounter: undefined, buffUntil: -1 },
      { ...regular, encounter: undefined, buffUntil: "2" },
      { buffUntil: 1 },
    ]) {
      const sources = [{ ...source, ...change }, regular]
      records.set(key, JSON.stringify({ pose: car, run: { ...state, sources } }))
      expect(store.load(), JSON.stringify(change)).toBeUndefined()
    }
  })

  it.each([
    [5, 2, 0],
    [45, 3, 0],
    [50, 3, 0],
    [55, 5, 0],
    [55, 1, 1],
  ])("rejects wave %i phase %i with %i revives", (wave, phase, revives) => {
    const { car, store, run, encounter } = majorFixture(wave)
    Object.assign(encounter, { phase, revives })
    store.write(car, run)
    expect(store.load()).toBeUndefined()
  })

  it("rejects extra regular enemies and multiple living bosses", () => {
    const { store, car, run } = fixture()
    run.enemies = Array.from({ length: rules.maxEnemies + 1 }, () => ({ ...run.enemies[0] }))
    store.write(car, run)
    expect(store.load()).toBeUndefined()

    run.enemies[0].boss = "king"
    run.enemies[1].boss = "king"
    store.write(car, run)
    expect(store.load()).toBeUndefined()
  })

  it("reconnects effect references and keeps inactive timers inactive", () => {
    const { store, car, run } = fixture()
    const source = run.enemies[0]
    const detached = enemyAt({ x: 20, z: 20 }, car, 4, run.time, () => 0.25, "exploder", "mega")
    detached.hp = 0
    const common = {
      kind: "blast",
      x: 0,
      z: 0,
      origin: { x: 20, z: 20 },
      radius: 4,
      start: run.time,
      active: run.time,
      end: run.time + 3,
      next: Infinity,
    } as const
    run.effects.push({ ...common, source }, { ...common, source: detached })
    run.restore({ ...run.checkpoint(), due: null })

    store.write(car, run)
    const save = store.load()
    if (!save) throw new Error("Missing checkpoint")
    const restored = new Run()
    restored.restore(save.run)
    expect(restored.effects[0].source).toBe(restored.enemies[0])
    expect(restored.effects[1].source.hp).toBe(0)
    expect(restored.effects[0].next).toBe(Infinity)
    expect(restored.checkpoint().due).toBeNull()
  })

  it("resumes on the flag platform and restores the contact under the vehicle", () => {
    const { store, car, run } = fixture()
    Object.assign(car, { x: 0, z: flagZ, heading: 0 })
    store.write(car, run)
    const pose = store.load()?.pose
    expect(pose).toEqual({ x: 0, z: flagZ, heading: 0 })
    const restored = Object.assign(new Simulation(), pose)
    restored.collideWithScenery()
    expect(restored.flagFallAngle).toBeDefined()
  })

  it("discards malformed, impossible, or completed checkpoints", () => {
    const { records, store, car, run } = fixture()
    records.set(key, "{not JSON")
    expect(store.load()).toBeUndefined()
    for (const pose of [
      { x: 999, z: 10, heading: 0 },
      { x: 0, z: monumentZ, heading: 0 },
    ]) {
      records.set(key, JSON.stringify({ pose, run: run.checkpoint() }))
      expect(store.load()).toBeUndefined()
    }
    run.progress.armor = 0
    store.write(car, run)
    expect(store.load()).toBeUndefined()
  })

  it("clears only this run, leaving other modes and preview slots intact", () => {
    const { store, records, car, run } = fixture()
    const drive = driveSaveKey("/game/")
    const preview = gameSaveKey("/game/pr-44/", "survival")
    records.set(drive, "free drive")
    records.set(preview, "preview run")
    store.write(car, run)
    store.clear()
    expect(store.load()).toBeUndefined()
    expect(records.get(drive)).toBe("free drive")
    expect(records.get(preview)).toBe("preview run")
  })

  it("leaving old results cannot clear a save made after game over", () => {
    const { access, store, records, car, run } = fixture()
    store.write(car, run)
    store.clear()
    expect(records.has(key)).toBe(false)

    const other = createSurvivalSave(key, access)
    other.write(car, run)
    store.clear()
    expect(other.load()?.run).toEqual(run.checkpoint())
  })

  it("game over cannot clear a different checkpoint saved since this tab resumed", () => {
    const { access, store, records, car, run } = fixture()
    store.write(car, run)
    const resumed = createSurvivalSave(key, access)
    expect(resumed.load()?.run.time).toBe(run.time)
    run.step(0.5, car, neverVisible)
    store.write(car, run)
    const latest = records.get(key)
    resumed.clear()
    expect(records.get(key)).toBe(latest)
  })

  it.each(["getItem", "removeItem"] as const)("retries cleanup after %s fails", (method) => {
    const { access, records, car, run } = fixture()
    const storage = access()
    const store = createSurvivalSave(key, () => storage)
    store.write(car, run)
    vi.spyOn(storage, method).mockImplementationOnce(() => {
      throw new Error("Storage unavailable")
    })
    store.clear()
    expect(records.has(key)).toBe(true)
    store.clear()
    expect(records.has(key)).toBe(false)
    store.write(car, run)
    expect(records.has(key)).toBe(true)
    store.clear()
    expect(records.has(key)).toBe(false)
  })

  it("ignores the old developer offer count and preserves speed ranks above five", () => {
    const { records, access, car } = fixture()
    const slot = gameSaveKey("/game/", "developer")
    const tuning = { ...rules, maxRank: 8, armor: 210 }
    const run = new Run(() => 0, true, tuning)
    run.progress.level = 10
    run.progress.points = 1
    run.progress.ranks.speed = 8
    run.progress.choices = ["regen"]
    const legacy = { pose: car, run: run.checkpoint(), tuning: { ...tuning, choices: 1 } }
    records.set(slot, JSON.stringify(legacy))
    const store = createSurvivalSave(slot, access, tuning)
    const saved = store.load()
    if (!saved) throw new Error("Missing legacy developer save")
    expect(store.needsConfirmation).toBe(false)
    const resumed = new Run(() => 0, true, tuning)
    resumed.restore(saved.run)
    expect(resumed.progress).toMatchObject({ points: 1, ranks: { speed: 8 }, armor: 210 })
    expect(resumed.progress.choices).toEqual(statKeys.filter((key) => key !== "speed"))
    store.write(car, resumed)
    expect(JSON.parse(records.get(slot) ?? "").tuning).toEqual(tuning)
    resumed.progress.ranks.speed = 9
    store.write(car, resumed)
    expect(store.load()).toBeUndefined()
  })

  it("checks a developer save against its own settings before comparing with the next run", () => {
    const { records, car, access, store: normal, run: ordinary } = fixture()
    normal.write(car, ordinary)
    const original = records.get(key)
    expect(JSON.parse(original ?? "")).not.toHaveProperty("tuning")
    const slot = gameSaveKey("/game/", "developer")
    const tuning = {
      ...rules,
      waveBase: 24,
      batch: 20,
      armor: 250,
      capacity: 15,
      pointsPerLevel: 2,
    }
    const run = new Run(() => 0.25, true, tuning)
    run.step(1, car, neverVisible)
    run.progress.earn(190)
    const store = createSurvivalSave(slot, access, tuning)
    store.write(car, run)
    const state = store.load()
    expect(state?.run).toMatchObject({
      spawned: 20,
      progress: { level: 3, points: 4, armor: 250, ammo: 15 },
    })
    expect(state?.run.progress.choices).toHaveLength(9)
    const raw = records.get(slot) ?? ""
    const reordered = Object.fromEntries(Object.entries(tuning).reverse()) as typeof rules
    const same = createSurvivalSave(slot, access, reordered)
    const resumed = new Run(() => 0.25, false, reordered)
    const saved = same.load()
    if (!saved) throw new Error("Missing developer save")
    resumed.restore(saved.run)
    expect(same.needsConfirmation).toBe(false)
    expect(resumed.progress.choices).toHaveLength(7)
    expect(resumed.progress.points).toBe(4)
    const changed = createSurvivalSave(slot, access, rules)
    expect(changed.load()).toBeUndefined()
    expect(changed.needsConfirmation).toBe(true)
    expect(records.get(slot)).toBe(raw)
    expect(records.get(key)).toBe(original)

    const malformed = JSON.parse(raw)
    for (const invalid of [
      { ...malformed, tuning: { ...tuning, batch: 0 } },
      { ...malformed, tuning: undefined },
      { ...malformed, run: { ...malformed.run, spawned: 25 } },
      {
        ...malformed,
        run: { ...malformed.run, progress: { ...malformed.run.progress, points: 5 } },
      },
    ]) {
      records.set(slot, JSON.stringify(invalid))
      expect(store.load()).toBeUndefined()
    }
    records.set(key, raw)
    expect(normal.load()).toBeUndefined()
  })

  it("keeps the previous test checkpoint until the new settings are written successfully", () => {
    const { records, car, access } = fixture()
    const slot = gameSaveKey("/", "developer")
    const first = createSurvivalSave(slot, access, rules)
    first.write(car, new Run(Math.random, false, rules))
    const old = records.get(slot)
    const next = { ...rules, batch: 2 }
    let full = true
    const store = createSurvivalSave(
      slot,
      () => ({
        ...access(),
        setItem(key: string, raw: string) {
          if (full) throw new Error("Storage full")
          records.set(key, raw)
        },
      }),
      next,
    )
    expect(store.load()).toBeUndefined()
    expect(store.needsConfirmation).toBe(true)
    const replacement = new Run(Math.random, false, next)
    store.write(car, replacement)
    store.clear()
    expect(records.get(slot)).toBe(old)
    full = false
    store.write(car, replacement)
    expect(store.needsConfirmation).toBe(false)
    expect(records.get(slot)).not.toBe(old)
    expect(store.load()?.run).toEqual(replacement.checkpoint())
    store.clear()
    expect(records.has(slot)).toBe(false)
  })

  it("still permits play when storage is not available", () => {
    const { car, run } = fixture()
    const store = createSurvivalSave(key, () => {
      throw new DOMException("Blocked", "SecurityError")
    })
    expect(store.load()).toBeUndefined()
    expect(() => store.write(car, run)).not.toThrow()
    expect(() => store.clear()).not.toThrow()
  })
})

describe("v1 checkpoint migration", () => {
  const oldKey = "tiananmen-tank-simulator.survival.v1:/game"
  const pose = { x: 13, z: -88.75, heading: 0.1 }
  const current = { ...pose, z: -99.25 }

  it("preserves a phase transition, effect identities, timers and a throw over water", () => {
    const { source, encounter, run, records, store, access } = majorFixture(55)
    Object.assign(encounter, { phase: 3, transitionUntil: run.time + 1.2 })
    Object.assign(source, { x: 20, z: 85, hp: source.hp - 50 })
    run.enemies = [source]
    run.progress.earn(80)
    run.progress.supplies.push({ x: -90, z: 33, kind: "repair" })
    const dead = enemyAt({ x: 13, z: -88.75 }, pose, 1, 0, () => 0, "spitter")
    dead.hp = 0
    for (const enemy of [source, dead]) {
      run.effects.push({
        kind: enemy === dead ? "spit" : "sunfall",
        source: enemy,
        x: 7,
        z: -88.75,
        origin: { x: enemy.x, z: enemy.z },
        radius: 7,
        start: run.time,
        active: run.time + 1,
        end: run.time + 3,
        next: Infinity,
      })
    }
    const normal = new Vector3(0.6, 0, 0.8)
    run.book.start(new Vector3(7, 0.3, -88.75), normal)
    run.book.advance(0.6, () => new Vector3(13, 3.4, -88.75))
    const state = run.checkpoint()
    const raw = JSON.stringify({ pose, run: state })
    records.set(oldKey, raw)
    const saved = store.load()
    if (!saved) throw new Error("Missing migrated checkpoint")
    expect(store.loadFailed).toBe(false)
    expect(saved.pose).toEqual(current)
    expect(saved.run).toEqual({
      ...state,
      sources: [
        { ...source, z: 299 },
        { ...dead, z: -99.25 },
      ],
      progress: { ...state.progress, supplies: [{ x: -230.5, z: 255, kind: "repair" }] },
      effects: state.effects.map((effect, i) => ({
        ...effect,
        z: -99.25,
        origin: { ...effect.origin, z: i ? -99.25 : 299 },
      })),
      book: {
        cooldown: state.book?.cooldown,
        normal: { x: 0.6, y: 0, z: 0.8 },
        target: { x: 7, y: 0.3, z: -99.25 },
        origin: { x: 13, y: 3.4, z: -99.25 },
      },
    })
    expect(clear(7, -99.25, 0)).toBe(false)
    const resumed = new Run()
    resumed.restore(saved.run)
    expect(resumed.warning).toBe("phaseChange")
    expect(resumed.effects[0].source).toBe(resumed.boss)
    expect(resumed.effects[1].source.hp).toBe(0)
    expect(resumed.effects[1].next).toBe(Infinity)
    expect(createSurvivalSave(key, access).load()).toEqual(saved)
    expect(records.get(oldKey)).toBe(raw)
  })

  it("keeps the original impact deadline when migration stretches a throw", () => {
    const { records, run, store, access } = fixture()
    run.book.start(new Vector3(20, 0, 44))
    run.book.advance(0.9, () => new Vector3(20, 3, 60))
    const raw = JSON.stringify({ pose, run: run.checkpoint() })
    records.set(oldKey, raw)
    const saved = store.load()
    if (!saved) throw new Error("Lost throw")
    const resumed = new Run()
    resumed.restore(saved.run)
    const flight = resumed.book.flight(new Vector3())
    expect(flight?.origin.z).toBeCloseTo(170.451613)
    expect(flight?.target.z).toBe(44)
    expect(flight?.progress).toBeCloseTo(0.875)
    const release = vi.fn()
    const remaining = 16 / 35 - 0.4
    expect(resumed.book.advance(remaining - 0.001, release)).toBeUndefined()
    store.write(saved.pose, resumed)
    const reloaded = createSurvivalSave(key, access).load()
    if (!reloaded) throw new Error("Lost migrated throw")
    resumed.restore(reloaded.run)
    expect(resumed.book.advance(0.001, release)?.point).toEqual(new Vector3(20, 0, 44))
    expect(resumed.book.advance(1, release)).toBeUndefined()
    expect(release).not.toHaveBeenCalled()
    expect(records.get(oldKey)).toBe(raw)
  })

  it("does not lose an airborne book when the new landmarks shorten its flight", () => {
    const { records, run, store } = fixture()
    run.book.start(new Vector3(51, 0, -1))
    run.book.advance(1.5, () => new Vector3(46, 3, 44))
    const pose = { x: 46, z: 44, heading: 0 }
    records.set(oldKey, JSON.stringify({ pose, run: run.checkpoint() }))
    const saved = store.load()
    if (!saved) throw new Error("Lost throw")
    expect(saved.run.book?.cooldown).toBe(8.5)
    expect(saved.run.book?.target?.x).toBeGreaterThan(51)
    expect(saved.run.book?.origin).toEqual({ x: 46, y: 3, z: 44 })
    const resumed = new Run()
    resumed.restore(saved.run)
    expect(resumed.book.advance(0.1, vi.fn())).toBeUndefined()
    expect(resumed.book.advance(0.2, vi.fn())?.point).toEqual(saved.run.book?.target)
    expect(resumed.book.advance(1, vi.fn())).toBeUndefined()
  })

  it.each([
    ["leap", 40, 28, 60, 1.6, 0.35],
    ["dash", 10, 30, 58, 1.2, 0.9],
  ] as const)(
    "resumes a %s halfway along its mapped path without a jump",
    (kind, wave, from, to, delay, duration) => {
      const { car, records, run, source, store } = majorFixture(wave)
      // The simulated cast has already started its five-second ability cooldown.
      Object.assign(source, { x: 20, z: from, abilityAt: run.time + 5 })
      const effect = warning(
        source,
        { x: 20, z: to },
        kind,
        kind === "leap" ? 8 : 4,
        run.time,
        delay,
        duration,
      )
      run.effects.push(effect)
      run.time = kind === "leap" ? effect.start + delay / 2 : effect.active + duration / 2
      source.z = 44
      records.set(oldKey, JSON.stringify({ pose, run: run.checkpoint() }))
      const saved = store.load()
      if (!saved) throw new Error("Lost boss")
      const resumed = new Run()
      resumed.restore(saved.run)
      const mapped = resumed.effects[0]
      expect(mapped.source).toBe(resumed.boss)
      expect(mapped.origin.z).toBe(from)
      expect(mapped.z).toBeGreaterThan(to)
      expect(mapped.source.z).toBeCloseTo((from + mapped.z) / 2)
      const z = mapped.source.z
      Object.assign(car, saved.pose)
      resumed.step(0, car, neverVisible)
      expect(mapped.source.z).toBe(z)
      resumed.step(0.1, car, neverVisible)
      const travel = kind === "leap" ? delay : duration
      expect(mapped.source.z).toBeCloseTo(z + ((mapped.z - from) * 0.1) / travel)
    },
  )

  it.each(["leap", "dash"] as const)("respects the bridge edge during a %s", (kind) => {
    const leap = kind === "leap"
    const { car, records, run, source, store } = majorFixture(leap ? 40 : 10)
    Object.assign(source, { x: 13, z: -90 })
    const target = { x: 15.5, z: -64 }
    const effect = warning(source, target, kind, leap ? 8 : 4, run.time, leap ? 1.6 : 1.2, 0.9)
    run.effects.push(effect)
    run.time = leap ? effect.start + 1.6 * 0.6 : effect.active + 0.9 * 0.6
    // At 60%, the old path had left the bridge but the mapped path is over water.
    Object.assign(source, { x: 14.5, z: -74.4 })
    records.set(oldKey, JSON.stringify({ pose, run: run.checkpoint() }))
    const saved = store.load()
    if (!saved) throw new Error("Lost boss at bridge")
    const resumed = new Run()
    resumed.restore(saved.run)
    const { origin, source: boss } = resumed.effects[0]
    const z = origin.z + (target.z - origin.z) * 0.6
    expect(clear(14.5, z, 0)).toBe(false)
    expect(boss.z).toBeCloseTo(leap ? z : source.z)
    const before = { x: boss.x, z: boss.z }
    resumed.step(0, Object.assign(car, saved.pose), neverVisible)
    expect(boss).toMatchObject(before)
  })

  it("validates v1 bounds before moving overhead rounds, not their age or angle", () => {
    const { access, records } = fixture()
    const old = "tiananmen-tank-simulator.overhead.v1:/game"
    const slot = gameSaveKey("/game/", "overhead")
    const store = createSurvivalSave(slot, access, "overhead")
    const run = new Run(() => 0, false, "overhead")
    const shot = { x: 7, z: -88.75, angle: -3.6, age: 0.2 }
    run.shots = [{ ...shot, x: 1001 }]
    records.set(old, JSON.stringify({ pose, run: run.checkpoint() }))
    expect(store.load()).toBeUndefined()
    expect(records.has(slot)).toBe(false)
    run.shots = [shot]
    const raw = JSON.stringify({ pose, run: run.checkpoint() })
    records.set(old, raw)
    expect(store.load()?.run.shots).toEqual([{ ...shot, z: -99.25 }])
    store.clear()
    expect(createSurvivalSave(slot, access, "overhead").load()).toBeUndefined()
    expect(records.get(old)).toBe(raw)
  })

  it("asks before replacing developer settings and leaves the original test run intact", () => {
    const { records, access } = fixture()
    const old = "tiananmen-tank-simulator.developer.v1:/game"
    const slot = gameSaveKey("/game/", "developer")
    const tuning = { ...rules, armor: 250 }
    const run = new Run(() => 0, false, tuning)
    const raw = JSON.stringify({ pose, run: run.checkpoint(), tuning })
    records.set(old, raw)
    const changed = createSurvivalSave(slot, access, rules)
    expect(changed.load()).toBeUndefined()
    expect(changed.needsConfirmation).toBe(true)
    expect(records.has(slot)).toBe(false)
    const same = createSurvivalSave(slot, access, tuning)
    expect(same.load()).toEqual({ pose: current, run: run.checkpoint() })
    expect(same.needsConfirmation).toBe(false)
    expect(JSON.parse(records.get(slot) ?? "").tuning).toEqual(tuning)
    expect(records.get(old)).toBe(raw)
  })

  it("retries a migration write with the latest game state after storage becomes available", () => {
    const { records, access, run } = fixture()
    const raw = JSON.stringify({ pose, run: run.checkpoint() })
    records.set(oldKey, raw)
    const cache = access()
    vi.spyOn(cache, "setItem").mockImplementationOnce(() => {
      throw new Error("Full")
    })
    const store = createSurvivalSave(key, () => cache)
    const saved = store.load()
    if (!saved) throw new Error("Missing in-memory migration")
    expect(records.has(key)).toBe(false)
    const resumed = new Run()
    resumed.restore(saved.run)
    resumed.progress.armor = 55
    store.write(saved.pose, resumed)
    expect(createSurvivalSave(key, access).load()).toEqual({
      pose: current,
      run: resumed.checkpoint(),
    })
    expect(records.get(oldKey)).toBe(raw)
  })

  it("signals a failed conversion without saving a fresh run over the old progress", () => {
    const { records, store, run, car } = fixture()
    // This position passed the original numerical check but is far off the new map.
    run.progress.supplies.push({ x: 0, z: -900, kind: "repair" })
    const raw = JSON.stringify({ pose, run: run.checkpoint() })
    records.set(oldKey, raw)
    expect(store.load()).toBeUndefined()
    expect(store.loadFailed).toBe(true)
    store.write(car, new Run())
    store.clear()
    expect(records).toEqual(new Map([[oldKey, raw]]))
    records.set(oldKey, "{broken")
    expect(store.load()).toBeUndefined()
    expect(store.loadFailed).toBe(false)
  })

  it.each([false, true])(
    "does not revive the old game after results (initial quota error: %s)",
    (full) => {
      const { records, access, run } = fixture()
      const raw = JSON.stringify({ pose, run: run.checkpoint() })
      records.set(oldKey, raw)
      const cache = access()
      if (full)
        vi.spyOn(cache, "setItem").mockImplementationOnce(() => {
          throw new Error("Full")
        })
      const store = createSurvivalSave(key, () => cache)
      expect(store.load()?.pose).toEqual(current)
      expect(records.has(key)).toBe(!full)
      store.clear()
      const next = createSurvivalSave(key, access)
      expect(next.load()).toBeUndefined()
      next.write(pose, run)
      store.clear()
      expect(next.load()?.pose).toEqual(pose)
      next.clear()
      expect(createSurvivalSave(key, access).load()).toBeUndefined()
      expect(records.get(oldKey)).toBe(raw)
    },
  )
})
