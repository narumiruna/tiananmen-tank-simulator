import { afterEach, expect, test, vi } from "vitest"
import { createOverheadView } from "../src/camera"
import { maxSpeed, Simulation } from "../src/game"
import { controls } from "../src/input"
import { preferences } from "../src/preferences"
import { Engine } from "../src/sound"

const defaults = { ...preferences.free }
afterEach(() => {
  vi.unstubAllGlobals()
  Object.assign(preferences.free, defaults)
})

function sticks() {
  function stick() {
    const button = {
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 100 }),
      setPointerCapture: vi.fn(),
      style: { setProperty: vi.fn() },
      classList: { toggle: vi.fn() },
    } as unknown as HTMLButtonElement
    function point(pointerId: number, x = 0, y = 0) {
      return {
        pointerId,
        pointerType: "touch",
        button: 0,
        clientX: 60 + x,
        clientY: 70 + y,
      } as PointerEvent
    }
    return {
      press: (id: number, x: number, y: number) => button.onpointerdown?.(point(id, x, y)),
      move: (id: number, x: number, y: number) => button.onpointermove?.(point(id, x, y)),
      lift: (id: number) => button.onpointerup?.(point(id)),
      cancel: (id: number) => button.onpointercancel?.(point(id)),
      lost: (id: number) => button.onlostpointercapture?.(point(id)),
      button,
    }
  }
  const left = stick()
  const right = stick()
  const fire = stick()
  vi.stubGlobal("HTMLSelectElement", class {})
  vi.stubGlobal("HTMLButtonElement", class {})
  vi.stubGlobal("window", Object.assign(new EventTarget(), { clearTimeout() {} }))
  vi.stubGlobal("document", {
    addEventListener() {},
    querySelector: (id: string) => {
      if (id === "#fire") return fire.button
      if (id === "#driveStick") return left.button
      if (id === "#aimStick") return right.button
      return Object.assign(new EventTarget(), { dataset: {} })
    },
  })
  const canvas = Object.assign(new EventTarget(), {
    toggleAttribute() {},
    focus() {},
  }) as HTMLCanvasElement
  const car = new Simulation()
  const input = controls(canvas, car, new Engine(), () => {})
  return { left, right, fire, input, car, drive: (dt = 1 / 60) => input.drive(dt) }
}

test.each([
  [0, -40, 1, 0],
  [0, 40, -1, 0],
  [-40, 0, 0, -1],
  [40, 0, 0, 1],
])("stick (%i,%i) stays held until the last finger lifts", (x, y, forward, turn) => {
  for (const first of [1, 2]) {
    const { left, drive } = sticks()
    left.press(1, x, y)
    left.press(2, x, y)
    left.lift(first)
    expect(drive()).toMatchObject({ forward, turn })
    expect(left.button.classList.toggle).toHaveBeenLastCalledWith("active", true)
    left.lost(3 - first)
    expect(drive()).toMatchObject({ forward: 0, turn: 0 })
    expect(left.button.classList.toggle).toHaveBeenLastCalledWith("active", false)
  }
})

test("sliding reverses both axes and centering or releasing brakes until stopped", () => {
  const { left, drive, car } = sticks()
  left.press(1, -26, -26)
  expect(drive().forward).toBeGreaterThan(0)
  expect(drive().turn).toBeLessThan(0)
  left.move(1, 26, 26)
  expect(drive().forward).toBeLessThan(0)
  expect(drive().turn).toBeGreaterThan(0)
  left.move(1, 0, -40)
  car.speed = maxSpeed
  expect(drive().brake).toBe(false)
  left.move(1, 0, 0)
  expect(drive().brake).toBe(true)
  left.lift(1)
  const { x, z } = car
  for (let i = 0; i < 73; i++) car.step(drive(), 1 / 60, () => {})
  expect(car.speed).toBe(0)
  expect(Math.hypot(car.x - x, car.z - z)).toBeCloseTo(7.2)
  expect(drive().brake).toBe(false)
})

test("keyboard throttle takes over from a released stick without auto-braking", () => {
  const { left, drive, car } = sticks()
  left.press(1, 0, -40)
  car.step(drive(), 0.5, () => {})
  left.cancel(1)
  expect(drive().brake).toBe(true)
  window.dispatchEvent(Object.assign(new Event("keydown"), { code: "KeyW" }))
  expect(drive()).toMatchObject({ forward: 1, brake: false })
  window.dispatchEvent(Object.assign(new Event("keyup"), { code: "KeyW" }))
  expect(drive()).toMatchObject({ forward: 0, brake: false })
})

test("touch fire still repeats until the last finger leaves with mouse hold disabled", () => {
  preferences.free.holdToFire = false
  const { left, fire, input, drive } = sticks()
  left.press(1, 0, -40)
  fire.press(2, 0, 0)
  fire.lift(2)
  fire.lost(2)
  fire.button.onclick?.({ detail: 1 } as PointerEvent)
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(false)
  fire.press(3, 0, 0)
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(true)
  fire.press(4, 0, 0)
  fire.lift(3)
  expect(input.takeShot()).toBe(true)
  fire.cancel(4)
  expect(input.takeShot()).toBe(false)
  expect(drive().forward).toBe(1)
  fire.button.onclick?.({ detail: 0 } as PointerEvent)
  expect(input.takeShot()).toBe(true)
  expect(input.takeShot()).toBe(false)
})

test("capture loss, blur and upgrades stop held fire and discard stale shots", () => {
  const { fire, input } = sticks()
  fire.press(1, 0, 0)
  fire.lost(1)
  expect(input.takeShot()).toBe(false)
  fire.press(2, 0, 0)
  window.dispatchEvent(new Event("blur"))
  expect(input.takeShot()).toBe(false)
  fire.press(3, 0, 0)
  input.suspend()
  fire.press(4, 0, 0)
  input.resume()
  expect(input.takeShot()).toBe(false)
})

test("sticks ignore center drift and pass control to the remaining finger", () => {
  const { left, right, input, drive } = sticks()
  left.press(1, 1, 2)
  right.press(2, -2, 1)
  left.press(3, 0, -40)
  expect(drive()).toMatchObject({ forward: 0, turn: 0 })
  expect(input.view.aiming).toBe(false)
  expect(input.aimingWithStick).toBe(false)
  left.move(3, 20, 0)
  left.cancel(1)
  expect(drive().turn).toBeGreaterThan(0)
  expect(drive().turn).toBeLessThan(1)
  left.move(3, 200, -200)
  expect(drive().turn).toBeCloseTo(Math.SQRT1_2)
  expect(drive().forward).toBeCloseTo(Math.SQRT1_2)
})

test("capture loss after blur cannot change a fresh press or restore stale aim", () => {
  const { left, right, input, drive } = sticks()
  left.press(1, 0, -40)
  right.press(2, 40, 0)
  drive()
  window.dispatchEvent(new Event("blur"))
  expect(drive().forward).toBe(0)
  left.press(3, 0, -40)
  left.lost(1)
  right.move(2, 35, 10)
  expect(drive().forward).toBe(1)
  expect(input.view.aiming).toBe(false)
  expect(input.aimingWithStick).toBe(false)
  left.lift(3)
  expect(drive().forward).toBe(0)
})

test("upgrades clear both sticks and ignore presses until play resumes", () => {
  const { left, right, input, drive } = sticks()
  left.press(1, 0, -40)
  right.press(2, 40, 0)
  drive()
  input.suspend()
  left.press(3, 0, 40)
  right.press(4, -40, 0)
  input.resume()
  left.move(1, 0, -40)
  right.move(2, 40, 0)
  expect(drive()).toMatchObject({ forward: 0, turn: 0 })
  expect(input.view.aiming).toBe(false)
  expect(input.aimingWithStick).toBe(false)
  expect(right.button.classList.toggle).toHaveBeenLastCalledWith("active", false)
})

test("keyboard and stick share an axis without doubling speed or cancelling each other", () => {
  const { left, drive } = sticks()
  const key = (type: string) =>
    window.dispatchEvent(Object.assign(new Event(type), { code: "KeyW" }))
  key("keydown")
  left.press(1, 0, -40)
  expect(drive().forward).toBe(1)
  key("keyup")
  expect(drive().forward).toBe(1)
  key("keydown")
  left.cancel(1)
  expect(drive().forward).toBe(1)
  key("keyup")
  expect(drive().forward).toBe(0)
})

test.each([30, 120])(
  "right stick controls yaw and elevation by rate at %i fps, not fire",
  (fps) => {
    const { right, left, input, drive, car } = sticks()
    preferences.free.invertMouseY = true
    const initial = car.heading + input.view.orbit
    left.press(1, 0, -40)
    right.press(2, 37, 0)
    for (let i = 0; i < fps; i++) drive(1 / fps)
    expect(car.azimuth - initial).toBeCloseTo(1.625)
    const azimuth = car.azimuth
    right.move(2, 15, -15)
    drive(0.1)
    expect(car.azimuth - azimuth).toBeGreaterThan(0)
    expect(car.azimuth - azimuth).toBeLessThan(0.08)
    expect(input.view.height).toBeLessThan(0)
    const held = { azimuth: car.azimuth, height: input.view.height }
    right.lift(2)
    car.heading += 0.4
    expect(drive(0.1).forward).toBe(1)
    expect(car.azimuth).toBe(held.azimuth)
    expect(input.view.height).toBe(held.height)
    expect(input.view.aiming).toBe(true)
    expect(input.takeShot()).toBe(false)
  },
)

test.each([45, 60, 90] as const)(
  "overhead sticks keep screen aim at %i° after release and resize",
  (angle) => {
    const { left, right, input, drive, car } = sticks()
    const { follow, resize } = createOverheadView(angle)
    input.view.overhead = true
    left.press(1, -21, 0)
    right.press(2, 25, -25)
    car.stepOverhead(drive(), 0.1, vi.fn())
    expect(car.speed).toBeCloseTo((maxSpeed * (21 / 37 - 0.12)) / 0.88)
    expect(car.heading).toBeCloseTo(-Math.PI / 2)
    for (const aspect of [0.6, 1.6]) {
      resize(aspect)
      follow(car, 1, input.view.cursor)
      expect(car.azimuth).toBeCloseTo(Math.atan(Math.sin((angle * Math.PI) / 180)))
      right.move(2, 0, 0)
      right.lift(2)
    }
    expect(input.view.aiming).toBe(false)
  },
)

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
