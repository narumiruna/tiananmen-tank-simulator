import { expect, test } from "vitest"
import { feedbackDuration, feedbackFrame, pulseCooldown } from "../src/pulse"

test("the hit feedback outlasts the input cooldown without keeping the flash on", () => {
  expect(feedbackDuration).toBeGreaterThan(pulseCooldown)
  const frame = feedbackFrame(pulseCooldown, false)
  expect(frame.dustAlpha).toBeGreaterThan(0)
  expect(frame.ringSize).toBeGreaterThan(feedbackFrame(0, false).ringSize)
  expect(frame.glowAlpha).toBe(0)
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
})
