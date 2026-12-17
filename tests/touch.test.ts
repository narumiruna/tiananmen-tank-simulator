import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { controls } from "../src/input"
import { Engine } from "../src/sound"

afterEach(() => {
  vi.unstubAllGlobals()
})

function driveButton(code: string) {
  const button = {
    dataset: { code },
    setPointerCapture() {},
    classList: { add: vi.fn(), remove: vi.fn() },
  } as unknown as HTMLButtonElement
  vi.stubGlobal("window", Object.assign(new EventTarget(), { clearTimeout() {} }))
  vi.stubGlobal("document", {
    addEventListener() {},
    querySelector: () => Object.assign(new EventTarget(), { dataset: {} }),
    querySelectorAll: () => [button],
  })
  const canvas = new EventTarget() as HTMLCanvasElement
  const input = controls(canvas, new Simulation(), new Engine(), () => {})
  return {
    press: (pointerId: number) => button.onpointerdown?.({ pointerId } as PointerEvent),
    lift: (pointerId: number) => button.onlostpointercapture?.({ pointerId } as PointerEvent),
    drive: () => input.drive(1 / 60),
    button,
  }
}

test.each([
  ["KeyW", 1, 0],
  ["KeyS", -1, 0],
  ["KeyA", 0, -1],
  ["KeyD", 0, 1],
] as const)("%s stays held until the last finger lifts", (code, forward, turn) => {
  for (const first of [1, 2]) {
    const { press, lift, drive, button } = driveButton(code)
    press(1)
    press(2)
    lift(first)
    expect(drive()).toMatchObject({ forward, turn })
    expect(button.classList.remove).not.toHaveBeenCalled()
    lift(3 - first)
    expect(drive()).toMatchObject({ forward: 0, turn: 0 })
    expect(button.classList.remove).toHaveBeenCalledWith("active")
  }
})

test("a late capture loss after blur cannot release a fresh press", () => {
  const { press, lift, drive } = driveButton("KeyW")
  press(1)
  press(2)
  window.dispatchEvent(new Event("blur"))
  expect(drive().forward).toBe(0)
  press(3)
  lift(1)
  expect(drive().forward).toBe(1)
  lift(3)
  expect(drive().forward).toBe(0)
})

test("keyboard release does not cancel a touch on the same button", () => {
  const { press, lift, drive } = driveButton("KeyW")
  press(1)
  window.dispatchEvent(Object.assign(new Event("keyup"), { code: "KeyW" }))
  expect(drive().forward).toBe(1)
  lift(1)
  expect(drive().forward).toBe(0)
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
  expect(view.orbiting).toBe(true)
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
  expect(view.orbiting).toBe(false)
})
