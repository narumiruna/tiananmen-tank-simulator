import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { controls } from "../src/input"
import { preferences } from "../src/preferences"
import { Engine } from "../src/sound"

const defaults = structuredClone(preferences)
afterEach(() => {
  vi.unstubAllGlobals()
  Object.assign(preferences.survival, defaults.survival)
  Object.assign(preferences.overhead, defaults.overhead)
  Object.assign(preferences.free, defaults.free)
})

function setup(percent: number) {
  preferences.free.mouseSensitivity = percent
  const pause = new EventTarget()
  vi.stubGlobal("window", Object.assign(new EventTarget(), { clearTimeout() {} }))
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      exitPointerLock: () => Object.assign(document, { pointerLockElement: null }),
      querySelector: (id: string) =>
        id === "#pause"
          ? pause
          : Object.assign(new EventTarget(), { dataset: {}, showModal() {}, close() {} }),
      querySelectorAll: () => [],
    }),
  )
  const canvas = Object.assign(new EventTarget(), {
    requestPointerLock() {},
    focus() {},
    setPointerCapture() {},
    toggleAttribute() {},
  }) as HTMLCanvasElement
  const car = new Simulation()
  const input = controls(canvas, car, new Engine(), () => {})
  return { canvas, car, view: input.view, input, pause }
}

function mouseButton(button: number, buttons: number) {
  return { pointerType: "mouse", pointerId: 1, button, buttons } as PointerEvent
}

test("only a fresh locked press fires, once for a quick click and repeatedly for a hold", () => {
  const { canvas, input } = setup(100)
  canvas.onpointerdown?.(mouseButton(0, 1))
  canvas.onpointermove?.(mouseButton(-1, 1))
  expect(input.takeShot()).toBe(false)
  Object.assign(document, { pointerLockElement: canvas })
  canvas.onpointermove?.(mouseButton(-1, 1))
  canvas.onpointerup?.(mouseButton(0, 0))
  expect(input.takeShot()).toBe(false)

  canvas.onpointerdown?.(mouseButton(0, 1))
  canvas.onpointerup?.(mouseButton(0, 0))
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(false)

  canvas.onpointerdown?.(mouseButton(0, 1))
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(true)
  canvas.onpointerup?.(mouseButton(0, 0))
  expect(input.takeShot()).toBe(false)
})

test.each(["free", "survival"] as const)("%s click-only fire needs a new locked press", (mode) => {
  const { canvas, input, view } = setup(100)
  view.survival = mode === "survival"
  preferences[mode].holdToFire = false
  canvas.onpointerdown?.(mouseButton(0, 1))
  Object.assign(document, { pointerLockElement: canvas })
  canvas.onpointerup?.(mouseButton(0, 0))
  expect(input.takeShot()).toBe(false)

  canvas.onpointerdown?.(mouseButton(0, 1))
  expect(input.takeShot()).toBe(true)
  canvas.onpointermove?.(mouseButton(-1, 1))
  expect(input.takeShot()).toBe(false)
  canvas.onpointerup?.(mouseButton(0, 0))
  canvas.onpointerdown?.(mouseButton(0, 1))
  canvas.onpointerup?.(mouseButton(0, 0))
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(false)
  canvas.onpointerdown?.(mouseButton(0, 1))
  canvas.onpointercancel?.(mouseButton(-1, 0))
  expect(input.takeShot()).toBe(false)

  preferences[mode].holdToFire = true
  canvas.onpointerdown?.(mouseButton(0, 1))
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(true)
})

test("releasing left stops fire even if right stays down, and releasing right does not", () => {
  const { canvas, input } = setup(100)
  Object.assign(document, { pointerLockElement: canvas })
  canvas.onpointerdown?.(mouseButton(0, 1))
  expect(input.takeShot()).toBe(true)
  canvas.onpointermove?.(mouseButton(2, 3))
  expect(input.takeShot()).toBe(true)
  canvas.onpointermove?.(mouseButton(0, 2))
  expect(input.takeShot()).toBe(false)
  canvas.onpointermove?.(mouseButton(0, 3))
  expect(input.takeShot()).toBe(true)
  canvas.onpointermove?.(mouseButton(2, 1))
  expect(input.takeShot()).toBe(true)
  canvas.onpointerup?.(mouseButton(0, 0))
  expect(input.takeShot()).toBe(false)
})

const interruptions: Record<string, (game: ReturnType<typeof setup>) => void> = {
  cancel: ({ canvas }) => canvas.onpointercancel?.(mouseButton(-1, 0)),
  "capture loss": ({ canvas }) => canvas.onlostpointercapture?.(mouseButton(-1, 0)),
  blur: () => window.dispatchEvent(new Event("blur")),
  unlock() {
    document.exitPointerLock()
    document.dispatchEvent(new Event("pointerlockchange"))
  },
  "hidden tab"() {
    Object.assign(document, { hidden: true })
    document.dispatchEvent(new Event("visibilitychange"))
    Object.assign(document, { hidden: false })
  },
  pause: ({ pause }) => pause.dispatchEvent(new Event("click")),
  upgrade({ input, canvas }) {
    input.suspend()
    input.resume()
    Object.assign(document, { pointerLockElement: canvas })
    document.dispatchEvent(new Event("pointerlockchange"))
  },
}

test.each(Object.entries(interruptions))(
  "%s discards pending and held mouse fire",
  (_, interrupt) => {
    const game = setup(100)
    Object.assign(document, { pointerLockElement: game.canvas })
    game.canvas.onpointerdown?.(mouseButton(0, 1))
    interrupt(game)
    game.canvas.onpointermove?.(mouseButton(-1, 1))
    expect(game.input.takeShot()).toBe(false)
  },
)

test.each([25, 100, 200])("mouse rotation scales at %i percent sensitivity", (percent) => {
  const { canvas, car, view } = setup(percent)
  const scale = percent / 100
  const mouse = { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 }
  const initial = car.azimuth
  canvas.onpointermove?.(mouse as PointerEvent)
  canvas.onpointermove?.({ ...mouse, clientX: 20 } as PointerEvent)
  expect(car.azimuth - initial).toBeCloseTo(20 * 0.006 * scale, 6)

  const orbit = view.orbit
  canvas.onpointerdown?.({ ...mouse, button: 2 } as PointerEvent)
  canvas.onpointermove?.({ ...mouse, clientX: 3, clientY: 4 } as PointerEvent)
  expect(view.orbit).toBe(orbit)
  canvas.onpointermove?.({ ...mouse, clientX: 6, clientY: 4 } as PointerEvent)
  expect(view.orbit - orbit).toBeCloseTo(-6 * 0.006 * scale, 6)
  canvas.onpointermove?.({ ...mouse, movementX: 10, movementY: 8 } as PointerEvent)
  expect(view.orbit - orbit).toBeCloseTo(-16 * 0.006 * scale, 6)
  expect(view.height).toBeCloseTo(12 * 0.004 * scale, 6)

  canvas.onpointerup?.({ ...mouse, button: 2 } as PointerEvent)
  canvas.onpointerdown?.({ ...mouse, button: 0 } as PointerEvent)
  const angle = car.azimuth
  const height = view.height
  const drag = { ...mouse, buttons: 1, movementX: 20, movementY: -10 } as PointerEvent
  canvas.onpointermove?.(drag)
  expect(car.azimuth - angle).toBeCloseTo(20 * 0.0026 * scale, 6)
  expect(view.height - height).toBeCloseTo(-10 * 0.0017 * scale, 6)
  Object.assign(document, { pointerLockElement: canvas })
  canvas.onmousemove?.(drag)
  expect(car.azimuth - angle).toBeCloseTo(40 * 0.0026 * scale, 6)
  expect(view.height - height).toBeCloseTo(-20 * 0.0017 * scale, 6)
})

test("reused controls read the live aim and sensitivity for the run, not the edited mode", () => {
  const { canvas, car, input, view } = setup(80)
  preferences.survival.mouseSensitivity = 120
  preferences.survival.autoAim = true
  preferences.overhead.autoAim = false
  function turn() {
    canvas.onpointermove?.({ pointerType: "mouse", clientX: 0 } as PointerEvent)
    const angle = car.azimuth
    canvas.onpointermove?.({ pointerType: "mouse", clientX: 100 } as PointerEvent)
    return car.azimuth - angle
  }
  expect(view.assisted).toBe(false)
  expect(turn()).toBeCloseTo(80 * 0.006)
  view.survival = true
  expect(view.assisted).toBe(true)
  expect(turn()).toBeCloseTo(120 * 0.006)

  input.suspend()
  preferences.survival.mouseSensitivity = 75
  preferences.survival.autoAim = false
  preferences.overhead.autoAim = true
  input.resume()
  expect(view.assisted).toBe(false)
  expect(turn()).toBeCloseTo(75 * 0.006)
  view.overhead = true
  expect(view.assisted).toBe(true)

  input.reset()
  expect(view.assisted).toBe(false)
  expect(turn()).toBeCloseTo(80 * 0.006)
})

test.each(["free", "survival"] as const)("%s inverts mouse aim Y, not orbit", (mode) => {
  const { canvas, car, view } = setup(100)
  view.survival = mode === "survival"
  preferences[mode].invertMouseY = true
  preferences[mode].mouseSensitivity = 150
  const mouse = { pointerType: "mouse", pointerId: 1, clientX: 0, clientY: 0 }
  canvas.onpointerdown?.({ ...mouse, button: 2 } as PointerEvent)
  canvas.onpointermove?.({ ...mouse, clientY: 10 } as PointerEvent)
  expect(view.height).toBeCloseTo(15 * 0.004, 6)
  canvas.onpointerup?.({ ...mouse, button: 2 } as PointerEvent)

  canvas.onpointerdown?.(mouseButton(0, 1))
  const angle = car.azimuth
  const height = view.height
  const drag = { ...mouse, buttons: 1, movementX: 20, movementY: 10 } as PointerEvent
  canvas.onpointermove?.(drag)
  expect(view.height - height).toBeCloseTo(-15 * 0.0017, 6)
  Object.assign(document, { pointerLockElement: canvas })
  canvas.onmousemove?.(drag)
  expect(view.height - height).toBeCloseTo(-30 * 0.0017, 6)
  expect(car.azimuth - angle).toBeCloseTo(60 * 0.0026, 6)
})

test("mouse settings leave keyboard, touch, wheel and overhead coordinates unchanged", () => {
  const { canvas, car, view, input } = setup(200)
  preferences.free.invertMouseY = true
  preferences.free.holdToFire = false
  vi.stubGlobal("HTMLSelectElement", class {})
  vi.stubGlobal("HTMLButtonElement", class {})
  window.dispatchEvent(Object.assign(new Event("keydown"), { code: "ArrowRight" }))
  expect(car.azimuth).toBeCloseTo((370 / 60) * 0.0026, 6)
  window.dispatchEvent(Object.assign(new Event("keydown"), { code: "ArrowDown" }))
  expect(view.height).toBeCloseTo((230 / 60) * 0.0017, 6)
  window.dispatchEvent(Object.assign(new Event("keydown"), { code: "Enter", key: "Enter" }))
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(false)
  const angle = car.azimuth
  const height = view.height
  const touch = { pointerType: "touch", pointerId: 1, clientX: 0, clientY: 0 }
  canvas.onpointerdown?.(touch as PointerEvent)
  canvas.onpointermove?.({ ...touch, clientX: 10, clientY: 10 } as PointerEvent)
  expect(view.height - height).toBeCloseTo(10 * 2.4 * 0.0017, 6)
  expect(car.azimuth - angle).toBeCloseTo(10 * 2.4 * 0.0026, 6)
  canvas.onpointerdown?.({ ...touch, pointerId: 2 } as PointerEvent)
  const orbit = view.orbit
  canvas.onpointermove?.({ ...touch, clientX: 20 } as PointerEvent)
  expect(view.orbit - orbit).toBeCloseTo(-10 * 0.5 * 0.006, 6)
  canvas.onwheel?.({ deltaY: 100 } as WheelEvent)
  expect(view.zoom).toBeCloseTo(Math.exp(0.1), 6)
  view.overhead = true
  canvas.onpointermove?.({ pointerType: "mouse", clientX: 55, clientY: 77 } as PointerEvent)
  expect(view.cursor).toEqual({ x: 55, y: 77 })
})
