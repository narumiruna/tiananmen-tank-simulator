import { afterEach, expect, test, vi } from "vitest"
import { lamps, Simulation } from "../src/game"
import { frameRate, instruments } from "../src/hud"
import { defaults, preferences } from "../src/preferences"
import { enemyAt } from "../src/survival/enemies"
import { Run } from "../src/survival/run"

afterEach(() => {
  vi.unstubAllGlobals()
  preferences.shared.showFps = defaults.shared.showFps
})

test("FPS samples playing frames only and resets across pauses and option changes", () => {
  const label = { hidden: true, textContent: "" }
  vi.stubGlobal("document", { querySelector: (id: string) => (id === "#fps" ? label : null) })
  const fps = frameRate()
  fps(0)
  fps(500)
  expect(label.hidden).toBe(true)
  preferences.shared.showFps = true
  for (let i = 0; i <= 30; i++) fps(1000 + (i * 500) / 30)
  expect(label).toEqual({ hidden: false, textContent: "60 FPS" })

  fps(1510)
  fps()
  expect(label.hidden).toBe(true)
  fps(10000)
  expect(label.hidden).toBe(true)
  fps(10500)
  expect(label).toEqual({ hidden: false, textContent: "2 FPS" })
  preferences.shared.showFps = false
  fps(10520)
  expect(label.hidden).toBe(true)
})

function setupHud() {
  const book = { dataset: { cooldown: "0" } }
  const progress = { value: 100, style: { setProperty: vi.fn() }, ariaValueText: "" }
  const state = { textContent: "" }
  const gear = { textContent: "N" }
  const speed = { textContent: "0" }
  const meter = { style: { width: "5%" } }
  const arc = vi.fn<(x: number, y: number, r: number) => void>()
  const translate = vi.fn()
  const rotate = vi.fn()
  const drawImage = vi.fn()
  const fillRect = vi.fn()
  const context = new Proxy(
    {
      arc,
      translate,
      rotate,
      drawImage,
      fillRect,
      createLinearGradient: () => ({ addColorStop() {} }),
    },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  )
  const canvas = { getContext: () => context }
  const backdrop = new Proxy(
    { moveTo: vi.fn(), lineTo: vi.fn(), translate: vi.fn() },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  )
  const elements = new Map<string, object>([
    ["#bookHud", book],
    ["#bookProgress", progress],
    ["#bookState", state],
    ["#gear", gear],
    ["#speed", speed],
    ["#meter", meter],
    ["#map", canvas],
    ["#compass", canvas],
  ])
  vi.stubGlobal("document", {
    querySelector: (selector: string) => elements.get(selector),
    createElement: () => ({ getContext: () => backdrop }),
  })
  const hud = instruments()
  const labels = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
  const draw = (car: Simulation, run?: Run, cooldown?: number, angle = 0) => {
    hud(car, angle, labels, run, cooldown)
    return [gear.textContent, speed.textContent, meter.style.width]
  }
  return { draw, arc, book, progress, state, translate, rotate, drawImage, fillRect, backdrop }
}

test("the book ring refills while the countdown rounds up until the throw is ready", () => {
  const { draw, book, progress, state } = setupHud()
  const car = new Simulation()
  const run = new Run()
  draw(car)
  expect(state.textContent).toBe("")
  expect(progress.ariaValueText).toBe("Ready")
  for (const [cooldown, seconds, charge] of [
    [10, 10, 0],
    [9.01, 10, 9],
    [9, 9, 10],
    [0.001, 1, 99],
    [0, 0, 100],
  ]) {
    draw(car, run, cooldown)
    expect(book.dataset.cooldown).toBe(String(seconds))
    expect(state.textContent).toBe(seconds ? String(seconds) : "")
    expect(progress.ariaValueText).toBe(seconds ? `${seconds} s` : "Ready")
    expect(progress.value).toBe(charge)
    expect(progress.style.setProperty).toHaveBeenLastCalledWith("--charge", `${charge}%`)
  }
})

test("the minimap removes only the fallen streetlight and restores it on reset", () => {
  const { draw, arc } = setupHud()
  const car = new Simulation()
  function marked(index: number) {
    const { x, z } = lamps[index]
    arc.mockClear()
    draw(car)
    return arc.mock.calls.some(([px, py]) => px === (x - car.x) * 1.17 && py === (z - car.z) * 1.17)
  }
  expect(marked(0)).toBe(true)
  car.breakLamp(0)
  expect(marked(0)).toBe(false)
  expect(marked(1)).toBe(true)
  car.reset()
  expect(marked(0)).toBe(true)
})

test.each([3.3, 6, 10, 20, 26 / 1.17, 30, 44.99])(
  "the minimap keeps a dot at distance %f on its bearing and clear of the arrow",
  (distance) => {
    const { draw, arc } = setupHud()
    const car = Object.assign(new Simulation(), { x: 0, z: 0 })
    const run = new Run()
    for (let i = 0; i < 36; i++) {
      const angle = (i * Math.PI) / 18
      const x = Math.sin(angle)
      const z = Math.cos(angle)
      const point = { x: x * distance, z: z * distance }
      run.enemies = [enemyAt(point, car, 1, 0, Math.random, "walker")]
      arc.mockClear()
      draw(car, run)
      const dots = arc.mock.calls.filter(([, , r]) => r === 6)
      expect(dots).toHaveLength(1)
      const [px, py] = dots[0]
      const radius = Math.max(26, distance * 1.17)
      expect(px).toBeCloseTo(radius * x, 9)
      expect(py).toBeCloseTo(radius * z, 9)
    }
  },
)

test("the north-up map follows the car across districts independently of both headings", () => {
  const { draw, translate, rotate, drawImage, backdrop } = setupHud()
  const car = Object.assign(new Simulation(), { x: 1195.7, z: -40.4, heading: -0.7 })
  const run = new Run()
  draw(car, run, 0, 1.23)
  expect(backdrop.translate).toHaveBeenCalledWith(-car.x, -car.z)
  expect(backdrop.lineTo).toHaveBeenCalledWith(car.x, car.z)
  expect(translate.mock.calls).toEqual([[210, 210]])
  expect(rotate.mock.calls).toEqual([[1.23], [-0.7]])
  drawImage.mockClear()
  backdrop.lineTo.mockClear()
  car.x += 9
  car.z -= 5
  draw(car, run)
  expect(backdrop.lineTo).not.toHaveBeenCalled()
  expect(drawImage.mock.calls[0].slice(1)).toEqual([-256 - 9 * 1.17, -256 + 5 * 1.17])
  car.x = -2004.5
  car.z = -64.7
  draw(car, run)
  expect(backdrop.translate).toHaveBeenCalledWith(-car.x, -car.z)
  expect(backdrop.moveTo).toHaveBeenCalledWith(car.x, car.z)
  expect(translate.mock.calls).toEqual(Array(3).fill([210, 210]))
})

test("the 45 m warning, close dot and overlap stay centered well outside the plaza", () => {
  const { draw, arc } = setupHud()
  const car = Object.assign(new Simulation(), { x: 1754, z: -40 })
  const run = new Run()
  run.enemies = [0, 3, -45, 45.01].map((dz) =>
    enemyAt({ x: car.x, z: car.z + dz }, car, 1, 0, Math.random, "walker"),
  )
  draw(car, run)
  const dots = arc.mock.calls.filter(([, , r]) => r === 6).map(([x, y]) => [x, y])
  expect(dots).toEqual([
    [0, 26],
    [0, -45 * 1.17],
    [0, 0],
  ])
})

test("boss and supply markers retain their bearing at the rim and respect invisibility", () => {
  const { draw, fillRect, translate, rotate } = setupHud()
  const car = Object.assign(new Simulation(), { x: -1200, z: 100 })
  const run = new Run(Math.random, true)
  const boss = enemyAt({ x: 0, z: -400 }, car, 35, 0, Math.random, "runner", "phantom")
  if (!boss.encounter) throw new Error("Missing encounter")
  run.enemies.push(boss)
  run.progress.supplies.push(
    { kind: "repair", x: car.x - 600, z: car.z },
    { kind: "ammo", x: car.x, z: car.z + 400 },
    { kind: "repair", x: car.x + 40, z: car.z },
  )
  draw(car, run)
  expect(fillRect).toHaveBeenCalledWith(-157 - 5, -12, 10, 24)
  expect(fillRect).toHaveBeenCalledWith(-10, 157 - 9, 20, 18)
  expect(fillRect).toHaveBeenCalledWith(40 * 1.17 - 5, -12, 10, 24)
  const [x, y] = translate.mock.calls[1]
  expect(Math.hypot(x, y)).toBeCloseTo(157)
  expect(x).toBeCloseTo((12 / 13) * 157)
  expect(y).toBeCloseTo((-5 / 13) * 157)
  expect(rotate).toHaveBeenCalledWith(Math.atan2(12, 5))
  boss.encounter.hiddenUntil = 10
  translate.mockClear()
  rotate.mockClear()
  draw(car, run)
  expect(translate.mock.calls).toEqual([[210, 210]])
  expect(rotate).not.toHaveBeenCalledWith(Math.atan2(12, 5))
})

test.each([-1, 1])("gear changes when reversing at a displayed 1 km/h (sign %i)", (sign) => {
  const { draw: read } = setupHud()
  const car = new Simulation()
  const drive = (forward: number) => car.step({ forward, turn: 0, brake: false }, 1 / 12, () => {})
  drive(sign)
  expect(car.speed).toBeCloseTo((sign * 47) / 120, 10)
  expect(read(car)).toEqual([sign > 0 ? "D" : "R", "1", "5%"])
  drive(-sign)
  expect(car.speed).toBeCloseTo((-sign * 2491) / 12000, 10)
  expect(read(car)).toEqual([sign > 0 ? "R" : "D", "1", "5%"])
  car.reset()
  expect(read(car)).toEqual(["N", "0", "5%"])
})

test("neutral ends at half a km/h in either direction", () => {
  const { draw: read } = setupHud()
  const car = new Simulation()
  for (const sign of [1, -1]) {
    car.speed = sign * (5 / 36 - 1e-9)
    expect(read(car)).toEqual(["N", "0", "5%"])
    car.speed = sign * (5 / 36)
    expect(read(car)).toEqual([sign > 0 ? "D" : "R", "1", "5%"])
  }
  car.speed = 12
  expect(read(car)).toEqual(["D", "43", "100%"])
  car.step({ forward: -1, turn: 0, brake: false }, 0.1, () => {})
  expect(read(car)).toEqual(["D", "40", "95%"])
})
