import * as T from "three"
import { afterEach, expect, test, vi } from "vitest"
import { createPulse, feedbackDuration, feedbackFrame, pulseCooldown } from "../src/pulse"

afterEach(() => {
  vi.unstubAllGlobals()
})

test("the hit feedback outlasts the input cooldown without keeping the flash on", () => {
  expect(feedbackDuration).toBeGreaterThan(pulseCooldown)
  const frame = feedbackFrame(pulseCooldown, false)
  expect(frame.dustAlpha).toBeGreaterThan(0)
  expect(frame.ringSize).toBeGreaterThan(feedbackFrame(0, false).ringSize)
  expect(frame.glowAlpha).toBe(0)
  expect(Math.abs(frame.kick)).toBe(0)
  expect(frame.sparks).toBe(0)
  expect(frame.hitAlpha).toBe(0)
  const expired = feedbackFrame(feedbackDuration, false)
  expect(expired.dustAlpha).toBe(0)
  expect(expired.ringAlpha).toBe(0)
})

test("reduced motion keeps a static small ring and skips the moving dust", () => {
  const first = feedbackFrame(0, true)
  const middle = feedbackFrame(0.25, true)
  expect(middle.ringSize).toBe(first.ringSize)
  expect(middle.dustAlpha).toBe(0)
  expect(first.hitAlpha).toBeLessThan(feedbackFrame(0, false).hitAlpha)
  expect(first.kick).toBe(0)
  expect(middle.sparks).toBe(0)
})

test("a second shot preserves the first surface effect until it fades, and reset clears both", () => {
  const dataset: { burst?: string } = {}
  vi.stubGlobal("document", { querySelector: () => ({ dataset }) })
  const scene = new T.Scene()
  const pulse = createPulse(scene)
  const origin = new T.Object3D()
  const wall = {
    point: new T.Vector3(9, 3, 0),
    normal: new T.Vector3(-1, 0, 0),
    distance: 9,
  }
  function rings() {
    const result: T.Mesh[] = []
    scene.traverseVisible((child) => {
      if (child instanceof T.Mesh && child.geometry instanceof T.RingGeometry) result.push(child)
    })
    return result
  }
  pulse.start(0, origin, wall)
  expect(pulse.update(0, false)).toBeGreaterThan(0)
  expect(dataset.burst).toBe("hit")
  const [ring] = rings()
  expect(ring.getWorldPosition(new T.Vector3()).distanceTo(wall.point)).toBeLessThan(0.05)
  expect(ring.getWorldDirection(new T.Vector3()).dot(wall.normal)).toBeCloseTo(1)
  expect(pulse.ready(pulseCooldown)).toBe(true)
  pulse.start(pulseCooldown, origin)
  pulse.update(pulseCooldown, false)
  expect(dataset.burst).toBe("miss")
  expect(rings()).toHaveLength(1)
  pulse.update(feedbackDuration, false)
  expect(rings()).toHaveLength(0)
  pulse.start(2, origin, wall)
  expect(pulse.update(2, true)).toBe(0)
  expect(rings()).toHaveLength(1)
  pulse.reset()
  expect(dataset.burst).toBeUndefined()
  expect(pulse.ready(0)).toBe(true)
  expect(rings()).toHaveLength(0)
})
