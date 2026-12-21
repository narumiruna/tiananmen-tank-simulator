import * as T from "three"
import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { defaults, preferences } from "../src/preferences"
import {
  contactDelay,
  createPulse,
  feedbackDuration,
  feedbackFrame,
  pulseCooldown,
} from "../src/pulse"
import type { Surface } from "../src/surfaces"
import { enemyAt } from "../src/survival/enemies"
import { rules } from "../src/survival/rules"
import { Run } from "../src/survival/run"

afterEach(() => {
  vi.unstubAllGlobals()
  preferences.shared.effectQuality = defaults.shared.effectQuality
  preferences.survival.screenShake = defaults.survival.screenShake
})

const wall: Surface = {
  object: new T.Mesh(),
  point: new T.Vector3(9, 3, 0),
  normal: new T.Vector3(-1, 0, 0),
  distance: 9,
  kind: "masonry",
  index: -1,
}

function fixture() {
  const dataset: { burst?: string } = {}
  const marker: { contact?: string; kills?: string } = {}
  vi.stubGlobal("document", {
    querySelector: (selector: string) => ({ dataset: selector === "#game" ? marker : dataset }),
  })
  const scene = new T.Scene()
  const onContact = vi.fn()
  const pulse = createPulse(scene, onContact)
  const origin = new T.Object3D()
  function rings() {
    const result: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>[] = []
    scene.traverseVisible((child) => {
      if (child instanceof T.Mesh && child.geometry instanceof T.RingGeometry) result.push(child)
    })
    return result
  }
  return { scene, pulse, origin, dataset, marker, rings, onContact }
}

test("the flash leads the impact, then smoke outlasts the input cooldown", () => {
  const launch = feedbackFrame(0, false)
  expect(launch.glowAlpha).toBe(1)
  expect(launch.hitAlpha).toBe(0)
  expect(launch.ringAlpha).toBe(0)
  expect(launch.sparks).toBe(0)
  const impact = feedbackFrame(contactDelay, false)
  expect(impact.glowAlpha).toBeLessThan(launch.glowAlpha)
  expect(impact.hitAlpha).toBe(1)
  expect(feedbackDuration).toBeGreaterThan(pulseCooldown)
  const frame = feedbackFrame(pulseCooldown, false)
  expect(frame.dustAlpha).toBeGreaterThan(0)
  expect(frame.ringSize).toBeGreaterThan(impact.ringSize)
  expect(frame.glowAlpha).toBe(0)
  expect(Math.abs(frame.kick)).toBe(0)
  expect(frame.sparks).toBe(0)
  expect(frame.hitAlpha).toBe(0)
  const expired = feedbackFrame(feedbackDuration, false)
  expect(expired.dustAlpha).toBe(0)
  expect(expired.ringAlpha).toBe(0)
})

test("reduced motion keeps a static ring without sparks, moving dust or camera motion", () => {
  const first = feedbackFrame(contactDelay, true)
  const middle = feedbackFrame(0.25, true)
  expect(middle.ringSize).toBe(first.ringSize)
  expect(middle.dustAlpha).toBe(0)
  expect(first.hitAlpha).toBeLessThan(feedbackFrame(contactDelay, false).hitAlpha)
  expect(first.kick).toBe(0)
  expect(middle.sparks).toBe(0)
})

test("contact, hit marker and prop callback occur together once on game time", () => {
  const { pulse, origin, dataset, rings, onContact } = fixture()
  pulse.start(0, origin, wall)
  expect(pulse.update(0, false)).toBeGreaterThan(0)
  pulse.update(0.1, false)
  pulse.update(0.1, false)
  expect(dataset.burst).toBe("pending")
  expect(rings()).toHaveLength(0)
  expect(onContact).not.toHaveBeenCalled()
  pulse.update(contactDelay, false)
  expect(dataset.burst).toBe("hit")
  expect(onContact).toHaveBeenCalledWith(wall)
  const [ring] = rings()
  expect(ring.getWorldPosition(new T.Vector3()).distanceTo(wall.point)).toBeLessThan(0.05)
  expect(ring.getWorldDirection(new T.Vector3()).dot(wall.normal)).toBeCloseTo(1)
  pulse.start(pulseCooldown, origin)
  pulse.update(pulseCooldown, false)
  expect(dataset.burst).toBe("miss")
  expect(rings()).toHaveLength(1)
  pulse.update(feedbackDuration, false)
  expect(rings()).toHaveLength(0)
  expect(onContact).toHaveBeenCalledTimes(1)
})

test("survival can disable recoil and never marks scenery as enemy damage", () => {
  const { pulse, origin, dataset, rings, onContact } = fixture()
  preferences.survival.screenShake = false
  pulse.start(0, origin, wall)
  expect(pulse.update(0, false, "survival")).toBe(0)
  expect(pulse.update(0, false, "free")).toBeGreaterThan(0)
  expect(pulse.update(0, true, "free")).toBe(0)
  expect(pulse.update(contactDelay, false, "survival")).toBe(0)
  expect(dataset.burst).toBe("contact")
  expect(rings()).toHaveLength(1)
  expect(onContact).toHaveBeenCalledWith(wall)
})

test("confirm only new enemy damage, not a phase change as a kill or a book as a shell", () => {
  const { pulse, origin, marker, dataset, onContact } = fixture()
  const car = new Simulation()
  const run = new Run()
  const point = { x: 0, z: car.z - 10 }
  const boss = enemyAt(point, car, 55, 0, () => 0, "brute", "redSun")
  boss.hp = 1
  run.enemies.push(boss)
  pulse.start(0, origin, { ...wall, kind: "enemy" })
  pulse.update(contactDelay, true, "survival")
  expect(onContact).toHaveBeenCalledWith(expect.objectContaining({ kind: "enemy" }))
  expect(marker.contact).toBeUndefined()
  run.step(0, car, () => true, point)
  expect(boss.encounter?.phase).toBe(2)
  expect(pulse.confirm(contactDelay, run.hits)).toBe("hit")
  expect(dataset.burst).toBe("hit")
  const before = run.hits.at(-1)
  run.step(0, car, () => true)
  expect(pulse.confirm(contactDelay, run.hits, before)).toBeUndefined()
  const walker = enemyAt(point, car, 1, 0, () => 0, "walker")
  run.enemies.push(walker)
  run.step(0, car, () => true, undefined, point)
  expect(run.kills).toBe(1)
  expect(pulse.confirm(contactDelay, run.hits, before)).toBeUndefined()
  pulse.update(0.5, true, "survival")
  expect(marker.contact).toBeUndefined()
})

test("a multi lasts through automatic hits, clears on game time and never replays", () => {
  const { pulse, marker } = fixture()
  const car = new Simulation()
  const point = { x: 0, z: car.z - 10 }
  const enemy = enemyAt(point, car, 1, 0, () => 0, "walker")
  const hit = { ...point, enemy, amount: 80, time: 0 }
  const kill = { ...hit, blastHeading: 0 }
  const hits = [kill]
  expect(pulse.confirm(0, hits)).toBe("kill")
  expect(marker).toEqual({ contact: "kill", kills: "1" })
  hits.push({ ...kill }, { ...kill }, { ...kill })
  expect(pulse.confirm(0.1, hits, kill)).toBe("multi")
  expect(marker).toEqual({ contact: "multi", kills: "3" })
  const latest = hits.at(-1)
  expect(pulse.confirm(0.2, [...hits, hit], latest)).toBe("hit")
  pulse.update(0.4, true, "overhead")
  expect(marker.contact).toBe("multi")
  pulse.update(0.7, true, "overhead")
  expect(marker.contact).toBeUndefined()
  expect(pulse.confirm(0.7, hits, latest)).toBeUndefined()
  expect(pulse.confirm(0.7, [{ ...hit, crushed: true }])).toBe("crush")
  expect(marker).toEqual({ contact: "crush", kills: "0" })
  pulse.update(1.1, true, "overhead")
  expect(pulse.confirm(1.1, [{ ...hit, crushed: true, crushHeading: 0 }])).toBe("crush")
  expect(marker).toEqual({ contact: "crush", kills: "1" })
  pulse.reset()
  expect(marker).toEqual({})
})

test.each([10, 60, 144])("%i FPS: manual fire preserves all impacts and rings", (fps) => {
  for (const rate of [3.4, 4]) {
    const { pulse, origin, onContact, rings } = fixture()
    const run = new Run(() => 0, false, rate === 4 ? { ...rules, rate, rateStep: 0 } : undefined)
    run.progress.ranks.rate = 15
    expect(run.progress.stat("rate")).toBe(rate)
    const car = new Simulation()
    const target = enemyAt(wall.point, car, 1, 0, () => 0, "walker")
    Object.assign(target, { hp: 2000, speed: 0 })
    run.enemies.push(target)
    let impact: T.Vector3 | undefined
    onContact.mockImplementation((hit: Surface) => {
      impact = hit.point
    })
    const fired: number[] = []
    let peak = 0
    for (let i = 0; i < 4 * fps; i++) {
      const time = i / fps
      if (time < 2.5 && run.progress.fire()) {
        fired.push(time)
        pulse.start(time, origin, wall)
      }
      pulse.update(time, false, "survival")
      run.step(1 / fps, car, () => true, impact)
      impact = undefined
      const impacts = fired.filter((start) => time - start >= contactDelay - 1e-9)
      const active = impacts.filter((start) => time - start < feedbackDuration - 1e-9)
      expect(onContact).toHaveBeenCalledTimes(impacts.length)
      expect(rings()).toHaveLength(active.length)
      expect(target.hp).toBe(2000 - impacts.length * run.progress.stat("damage"))
      peak = Math.max(peak, active.length)
    }
    expect(peak).toBeGreaterThanOrEqual(4)
  }
})

test("a short frame between shots does not recycle a still-visible burst", () => {
  const { pulse, origin, rings, onContact } = fixture()
  // With a 100 ms first frame, the fifth cooldown can finish at t=1.15.
  for (let i = 0; i < 5; i++) {
    pulse.start(i / 4, origin, wall)
    pulse.update(i / 4 + contactDelay, false, "survival")
  }
  pulse.start(1.16, origin, wall)
  pulse.update(1.16, false, "survival")
  expect(rings()).toHaveLength(5)
  pulse.update(1.16 + contactDelay, false, "survival")
  expect(onContact).toHaveBeenCalledTimes(6)
  expect(rings()).toHaveLength(5)
})

test("quality changes smoke and sparks on an active hit without replaying it", () => {
  const { scene, pulse, origin, rings, onContact } = fixture()
  pulse.start(0, origin, wall)
  function particles(reduced = false) {
    // The flash and flare have faded, leaving only smoke sprites and sparks.
    pulse.update(0.55, reduced)
    let smoke = 0
    let sparks = 0
    scene.traverseVisible((object) => {
      if (object instanceof T.Sprite) smoke++
      if (object instanceof T.InstancedMesh) sparks += object.count
    })
    return { smoke, sparks }
  }
  expect(particles()).toEqual({ smoke: 16, sparks: 32 })
  preferences.shared.effectQuality = "low"
  expect(particles()).toEqual({ smoke: 8, sparks: 16 })
  preferences.shared.effectQuality = "high"
  expect(particles()).toEqual({ smoke: 24, sparks: 48 })
  expect(particles(true)).toEqual({ smoke: 0, sparks: 0 })
  expect(rings()).toHaveLength(1)
  expect(onContact).toHaveBeenCalledTimes(1)
})

test("reset cancels pending contact and clears lingering effects from earlier shots", () => {
  const { pulse, origin, dataset, rings, onContact } = fixture()
  pulse.start(0, origin, wall)
  expect(pulse.update(contactDelay, true)).toBe(0)
  pulse.start(pulseCooldown, origin, wall)
  pulse.update(pulseCooldown + 0.05, true)
  expect(rings()).toHaveLength(1)
  pulse.reset()
  expect(pulse.ready(0)).toBe(true)
  pulse.update(1, false)
  expect(onContact).toHaveBeenCalledTimes(1)
  expect(dataset.burst).toBeUndefined()
  expect(rings()).toHaveLength(0)
})

test.each([10, 13])("the 650 ms boundary is accepted after %i equal frames", (frames) => {
  const { pulse, origin } = fixture()
  for (const start of [0, 1.3, 1234.567]) {
    pulse.start(start, origin)
    let now = start
    for (let i = 0; i < frames; i++) now += 650 / frames / 1000
    expect(pulse.ready(now - 0.000001)).toBe(false)
    expect(pulse.ready(now)).toBe(true)
  }
})

test("reused effect slots show the current material even in reduced motion", () => {
  const { pulse, origin, rings } = fixture()
  const colors = new Set<number>()
  const kinds = ["wood", "plastic", "masonry", "pavement", "foliage"] as const
  kinds.forEach((kind, i) => {
    pulse.start(i, origin, { ...wall, kind })
    pulse.update(i + 0.3, true)
    expect(rings()).toHaveLength(1)
    colors.add(rings()[0].material.color.getHex())
  })
  expect(colors.size).toBe(kinds.length)
})
