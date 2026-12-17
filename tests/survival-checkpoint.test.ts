import { Vector3 } from "three"
import { describe, expect, it, vi } from "vitest"
import { driveSaveKey, gameSaveKey } from "../src/drive-save"
import { flagZ, monumentZ, Simulation } from "../src/game"
import { createSurvivalSave } from "../src/survival/checkpoint"
import { enemyAt } from "../src/survival/enemies"
import { rules } from "../src/survival/rules"
import { Run } from "../src/survival/run"

const key = gameSaveKey("/game/", "survival")
const neverVisible = () => false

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
    for (const shots of [[{ x: 0, z: 0, angle: 0, age: -1 }], Array(500).fill(state.shots?.[0])]) {
      records.set(slot, JSON.stringify({ pose: car, run: { ...state, shots } }))
      expect(overhead.load()).toBeUndefined()
    }
    overhead.clear()
    expect(store.load()?.run).toEqual(run.checkpoint())
  })

  it("applies the larger quota only to overhead saves and resumes old boss fights", () => {
    const { access, car, records, store } = fixture()
    const slot = gameSaveKey("/game/", "overhead")
    const overhead = createSurvivalSave(slot, access, "overhead")
    const run = new Run(() => 0.25, false, "overhead")
    run.restore({ ...run.checkpoint(), time: 24, spawned: 30, due: 30 })
    run.step(6, car, neverVisible)
    overhead.write(car, run)
    expect(overhead.load()?.run).toMatchObject({ spawned: 36, due: null })
    store.write(car, run)
    expect(store.load()).toBeUndefined()

    const state = run.checkpoint()
    records.set(slot, JSON.stringify({ pose: car, run: { ...state, spawned: 37 } }))
    expect(overhead.load()).toBeUndefined()

    // A boss already present under the old quota must not trigger a second wave of spawns.
    records.set(slot, JSON.stringify({ pose: car, run: { ...state, spawned: 18 } }))
    const old = overhead.load()
    if (!old) throw new Error("Missing old overhead save")
    run.restore(old.run)
    run.step(1, car, neverVisible)
    expect(run.checkpoint().spawned).toBe(18)
    expect(run.boss).toBeDefined()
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
      choices: ["rate", "damage", "radius"],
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
      choices: 9,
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
