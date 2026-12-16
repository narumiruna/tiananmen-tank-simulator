import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { controls } from "../src/input"
import { Engine } from "../src/sound"

afterEach(() => {
  vi.unstubAllGlobals()
})

test.each([1, 2])("orbit survives releasing finger %i first and adding a replacement", (lift) => {
  vi.stubGlobal("window", new EventTarget())
  vi.stubGlobal("document", {
    addEventListener() {},
    querySelector: () => new EventTarget(),
    querySelectorAll: () => [],
  })
  const canvas = Object.assign(new EventTarget(), {
    setPointerCapture() {},
    toggleAttribute() {},
  }) as HTMLCanvasElement
  const car = new Simulation()
  const { view } = controls(canvas, car, new Engine(), () => {})
  const point = (pointerId: number, clientX = 0) =>
    ({ pointerId, clientX, clientY: 10, pointerType: "touch" }) as PointerEvent
  const remaining = 3 - lift
  canvas.onpointerdown?.(point(1))
  canvas.onpointerdown?.(point(2))
  const initial = view.orbit
  canvas.onpointermove?.(point(remaining, 30))
  expect(view.orbit).not.toBe(initial)
  canvas.onlostpointercapture?.(point(lift))
  const orbit = view.orbit
  const angle = car.azimuth
  for (const x of [31, 44, 100]) canvas.onpointermove?.(point(remaining, x))
  expect(view.aiming).toBe(false)
  expect(view.orbit).toBe(orbit)
  expect(car.azimuth).toBe(angle)

  canvas.onpointerdown?.(point(3))
  canvas.onpointermove?.(point(remaining, 101))
  expect(view.orbit - orbit).toBeCloseTo(-0.003)
  canvas.onlostpointercapture?.(point(3))
  canvas.onlostpointercapture?.(point(remaining))
  canvas.onpointerdown?.(point(1))
  canvas.onpointermove?.(point(1, 1))
  expect(view.aiming).toBe(true)
})
