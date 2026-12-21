import { Vector3 } from "three"
import { expect, test, vi } from "vitest"
import { BookThrow, flightTime } from "../src/book"
import { Simulation } from "../src/game"
import { enemyAt } from "../src/survival/enemies"
import { Run } from "../src/survival/run"

const hand = () => new Vector3(0, 4, 0)

test.each([
  [0, 0.45, 2],
  [35, 1, 7],
  [100, 1.5, 10],
])(
  "a throw over %i metres locks the target, then the released hand pose",
  (z, duration, height) => {
    const book = new BookThrow()
    const target = new Vector3(0, 0, z)
    const point = new Vector3()
    const grip = hand()
    const release = vi.fn(() => grip)
    expect(flightTime(grip, target)).toBeCloseTo(duration)
    book.start(target, new Vector3(0, 1, 0))
    target.x = 50
    book.advance(0.499, release)
    expect(release).not.toHaveBeenCalled()
    expect(book.flight(point)).toBeUndefined()
    book.advance(0.001, release)
    expect(book.flight(point)?.progress).toBeCloseTo(0)
    expect(point.distanceTo(grip)).toBeCloseTo(0)
    grip.set(6, 7, 8)
    book.advance(duration / 2, release)
    expect(book.flight(point)?.progress).toBeCloseTo(0.5)
    expect(point.distanceTo(new Vector3(0, 2 + height, z / 2))).toBeCloseTo(0)
    expect(book.advance(duration / 2, release)).toEqual({
      point: new Vector3(0, 0, z),
      normal: new Vector3(0, 1, 0),
    })
    expect(book.flight(point)).toBeUndefined()
    expect(book.advance(1, release)).toBeUndefined()
    expect(release).toHaveBeenCalledOnce()
  },
)

test("a restored flight duration applies only to the throw already in the air", () => {
  const book = new BookThrow()
  const target = new Vector3(0, 0, 35)
  book.restore({ cooldown: 9.25, origin: hand(), target, duration: 0.5 })
  expect(book.flight(new Vector3())?.progress).toBeCloseTo(0.5)
  expect(book.advance(0.25, hand)?.point).toEqual(target)
  expect(book.checkpoint()?.duration).toBeUndefined()
  book.advance(9, hand)
  book.start(target)
  expect(book.advance(1, hand)).toBeUndefined()
  expect(book.flight(new Vector3())?.progress).toBeCloseTo(0.5)
  expect(book.advance(0.5, hand)?.point).toEqual(target)
})

test.each([10, 60, 144])(
  "cooldown expires exactly at 10 seconds at %i FPS without buffering clicks",
  (fps) => {
    const book = new BookThrow()
    const target = new Vector3(5, 0, -10)
    book.start(target)
    const hits = []
    for (let i = 0; i < fps * 10; i++) {
      expect(book.cooldown).toBeGreaterThan(0)
      book.start(new Vector3(12, 0, 0))
      const hit = book.advance(1 / fps, hand)
      if (hit) hits.push(hit.point)
    }
    expect(hits).toEqual([target])
    expect(book.cooldown).toBe(0)
    expect(book.checkpoint()).toBeUndefined()
    book.start(target)
    expect(book.cooldown).toBe(10)
    book.restore()
    expect(book.advance(4, hand)).toBeUndefined()
    expect(book.cooldown).toBe(0)
  },
)

const hidden = () => true

test.each([false, true])(
  "a single blast deals 500 through 15 metres even across multiple steps (overhead: %s)",
  (overhead) => {
    const run = new Run(() => 0, true, overhead ? "overhead" : undefined)
    const car = new Simulation()
    run.progress.ranks.damage = run.progress.ranks.radius = 5
    run.progress.ammo = 0
    const center = { x: -20, z: 0 }
    const enemies = [2, 15, 15.001].map((distance, i) => {
      const enemy = enemyAt(
        { x: center.x + distance, z: 0 },
        car,
        1,
        0,
        () => 0,
        "walker",
        i === 1 ? "king" : null,
      )
      return Object.assign(enemy, { hp: 650, speed: 0 })
    })
    run.enemies = enemies
    run.step(0.33, car, hidden, undefined, center)
    expect(enemies.map((e) => e.hp)).toEqual([150, 150, 650])
    expect(run.hits.map((h) => h.amount)).toEqual([500, 500])
    expect(run.shots.length > 0).toBe(overhead)
    expect(run.progress.ammo).toBe(0)
    expect(run.progress.armor).toBe(100)
  },
)

test("simultaneous cannon and book hits settle each death, boss reward and wave once", () => {
  const run = new Run(() => 0)
  const car = new Simulation()
  const point = { x: 25, z: -30 }
  const boss = enemyAt(point, car, 1, 0, () => 0, "walker", "king")
  const walker = enemyAt(point, car, 1, 0, () => 0, "walker")
  boss.hp = 600
  run.enemies = [boss, walker]
  run.step(0, car, hidden, point, point)
  expect(run.hits.map((h) => h.amount)).toEqual([500, 100, 500])
  expect(run).toMatchObject({ kills: 2, cleared: 1, enemies: [] })
  expect(run.progress).toMatchObject({ level: 2, xp: boss.xp + walker.xp - 80 })
})
