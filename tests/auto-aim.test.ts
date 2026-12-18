import { PerspectiveCamera, Vector3 } from "three"
import { afterEach, expect, test, vi } from "vitest"
import { chaseAngle, createOverheadView, positionCamera } from "../src/camera"
import { flagZ, monumentZ, Simulation } from "../src/game"
import { AimAssist } from "../src/survival/aim"
import { enemyAt } from "../src/survival/enemies"
import { Run } from "../src/survival/run"
import { shotLifetime, shotSpeed } from "../src/survival/shots"

afterEach(() => vi.unstubAllGlobals())

function setup() {
  vi.stubGlobal("innerWidth", 1280)
  vi.stubGlobal("innerHeight", 720)
  const car = new Simulation()
  const assist = new AimAssist()
  const camera = new PerspectiveCamera(47, 16 / 9, 0.15, 470)
  const view: Parameters<AimAssist["update"]>[3] = {
    overhead: false,
    aiming: true,
    cursor: undefined,
    aimSource: "mouse",
    aimTime: 0,
    aimX: 0,
    aimY: 0,
  }
  positionCamera(camera, car, 0, { high: false, zoom: 1, height: 0 })
  return { car, camera, view, assist }
}

function walker(car: Simulation, x: number, z: number) {
  return enemyAt({ x, z }, car, 1, 0, Math.random, "walker")
}

test("chase selects by reticle distance, not range, and stays with a moving target", () => {
  const { car, camera, view, assist } = setup()
  const heading = car.heading
  const close = walker(car, -1, car.z - 17)
  const centered = walker(car, 0.4, car.z - 28)
  const outside = walker(car, -10, car.z)
  const enemies = [outside, close, centered, walker(car, car.x, car.z)]
  const aim = () => assist.update(car, enemies, camera, view, false, 100)
  view.aiming = false
  expect(aim()).toBeUndefined()
  view.aiming = true
  expect(aim()?.x).toBe(centered.x)
  centered.x = 5
  expect(aim()?.x).toBe(5)
  centered.hp = 0
  expect(aim()?.x).toBe(close.x)
  enemies.splice(1, 1)
  const angle = car.azimuth
  expect(aim()).toBeUndefined()
  expect(car.azimuth).toBe(angle)
  expect(car.heading).toBe(heading)
})

test.each([
  ["mouse", 10],
  ["touch", 14],
] as const)(
  "%s ignores jitter but releases on net displacement and requires leaving before relock",
  (source, threshold) => {
    const { car, camera, view, assist } = setup()
    view.aimSource = source
    const enemy = walker(car, 0, car.z - 27)
    const aim = (now: number) => assist.update(car, [enemy], camera, view, false, now)
    expect(aim(79)).toBeUndefined()
    expect(aim(80)).toBeDefined()
    for (const dx of [4, -3, threshold - 1]) {
      view.aimX = dx
      view.aimTime += 100
      expect(aim(view.aimTime)).toBeDefined()
    }
    view.aimY = 6
    view.aimTime = 400
    car.azimuth = 0.04
    expect(aim(400)).toBeUndefined()
    expect(aim(1400)).toBeUndefined()
    expect(car.azimuth).toBe(0.04)
    // Leave and return in a single sweep. Do not attract until the motion settles.
    camera.rotation.x -= 0.3
    view.aimTime = 1500
    expect(aim(1500)).toBeUndefined()
    camera.rotation.x += 0.3
    view.aimTime = 1520
    expect(aim(1550)).toBeUndefined()
    expect(aim(1600)).toBeDefined()
  },
)

test("a released target cannot steal aim from a different nearby enemy", () => {
  const { car, camera, view, assist } = setup()
  const first = walker(car, 0, car.z - 28)
  const other = walker(car, 1, car.z - 28)
  const aim = (now: number) => assist.update(car, [first, other], camera, view, false, now)
  expect(aim(100)?.x).toBe(0)
  view.aimTime = 120
  view.aimX = 11
  expect(aim(120)).toBeUndefined()
  expect(aim(200)?.x).toBe(1)
})

test.each([10, 60, 120])(
  "chase turns on the short arc and keeps shots centered at %i fps",
  (fps) => {
    const car = new Simulation()
    const camera = new PerspectiveCamera(47, 16 / 9)
    const target = new Vector3(-18, 1.25, car.z)
    let angle = Math.PI / 2
    for (let i = 0; i < fps / 2; i++) {
      const next = chaseAngle(angle, -Math.PI / 2, 1 / fps)
      expect(Math.abs(next - angle)).toBeLessThanOrEqual((2 * Math.PI) / fps + 1e-9)
      angle = next
      positionCamera(camera, car, angle, { high: false, zoom: 1, height: 0 }, target)
      const ray = camera.getWorldDirection(new Vector3())
      expect(Math.atan2(ray.x, -ray.z)).toBeCloseTo(angle)
    }
    expect(angle).toBeCloseTo(-Math.PI / 2)
    expect(target.clone().project(camera).x).toBeCloseTo(0)
    expect(chaseAngle(3, -3, 0.01)).toBeGreaterThan(3)
    expect(chaseAngle(1, 2, 0)).toBe(1)
  },
)

test.each([false, true])(
  "locking an already centered enemy preserves the view (high: %s)",
  (high) => {
    const { car, camera } = setup()
    for (const [zoom, height, z] of [
      [1, 0, 12],
      [1, 0.12, 12],
      [1.3, 0.02, 12],
      [0.74, 0, 12],
      [1, 0, 22],
    ]) {
      const view = { high, zoom, height, assisted: true }
      car.z = z
      positionCamera(camera, car, 0, view)
      const ray = camera.getWorldDirection(new Vector3())
      const target = camera.position
        .clone()
        .addScaledVector(ray, (1.25 - camera.position.y) / ray.y)
      const position = camera.position.clone()
      const pitch = camera.rotation.x
      for (const focus of [0.2, 0.5, 1, 0.5, 0]) {
        positionCamera(camera, car, 0, view, target, focus)
        expect(camera.position.distanceTo(position)).toBeCloseTo(0, 8)
        expect(camera.rotation.x).toBeCloseTo(pitch, 8)
      }
    }
  },
)

test("a visible target needs only a pitch correction, not a different camera position", () => {
  const { car, camera } = setup()
  const target = new Vector3(2, 1.25, car.z - 36)
  const view = { high: false, zoom: 1, height: 0 }
  const angle = chaseAngle(0, 0.08, 1 / 60, 0.25)
  expect(angle).toBeCloseTo(0.02)
  positionCamera(camera, car, angle, view)
  const position = camera.position.clone()
  const pitch = camera.rotation.x
  positionCamera(camera, car, angle, view, target, 0.25)
  const ray = camera.getWorldDirection(new Vector3())
  expect(Math.atan2(ray.x, -ray.z)).toBeCloseTo(angle)
  const midPitch = camera.rotation.x
  positionCamera(camera, car, angle, view, target)
  expect(camera.position.distanceTo(position)).toBeCloseTo(0, 8)
  expect(midPitch).toBeGreaterThan(pitch)
  expect(midPitch).toBeLessThan(camera.rotation.x)
})

test("chase excludes vertical misses and targets behind the monument", () => {
  const { car, camera, view, assist } = setup()
  const blocked = walker(car, 0, car.z - 28)
  const aim = () => assist.update(car, [blocked], camera, view, false, 100)
  camera.rotation.x -= 0.28
  expect(aim()).toBeUndefined()
  camera.rotation.x += 0.28
  expect(aim()).toBeDefined()
  car.z = monumentZ + 13
  blocked.z = monumentZ - 15
  positionCamera(camera, car, 0, { high: false, zoom: 1, height: 0 })
  expect(aim()).toBeUndefined()
  car.x = blocked.x = 24
  positionCamera(camera, car, 0, { high: false, zoom: 1, height: 0 })
  expect(aim()).toBeDefined()
})

test.each([45, 60, 90] as const)(
  "overhead %i° uses the cursor or released stick bearing, not the nearest enemy",
  (angle) => {
    const { car, view, assist } = setup()
    view.overhead = true
    const { camera, resize, follow } = createOverheadView(angle)
    resize(16 / 9)
    follow(car, 1)
    camera.updateMatrixWorld()
    const enemy = walker(car, 10, car.z - 4)
    const enemies = [walker(car, -3, car.z), enemy]
    const aim = (held = false) => assist.update(car, enemies, camera, view, held, 100)
    expect(aim()).toBeUndefined()
    const point = new Vector3(enemy.x, 1.25, enemy.z).project(camera)
    view.cursor = { x: (1 + point.x) * 640 + 15, y: (1 - point.y) * 360 }
    expect(aim()?.x).toBe(10)
    view.cursor = { dx: -1, dy: 0 }
    view.aimSource = "direct"
    follow(car, 1, view.cursor)
    expect(aim(true)).toBeUndefined()
    expect(aim()?.x).toBe(-3)
    view.cursor = { dx: 0, dy: -1 }
    follow(car, 1, view.cursor)
    expect(aim(true)).toBeUndefined()
    expect(aim()).toBeUndefined()
    expect(car.azimuth).toBe(0)
  },
)

test("overhead rejects unreachable targets and never redirects a shot on spawn", () => {
  const { car, assist, view } = setup()
  const { camera, resize, follow } = createOverheadView(90)
  resize(16 / 9)
  view.overhead = true
  view.cursor = { dx: 1, dy: 0 }
  follow(car, 3, view.cursor)
  const distant = walker(car, shotSpeed * shotLifetime + 2, car.z)
  expect(assist.update(car, [distant], camera, view, false, 100)).toBeUndefined()
  const run = new Run(() => 0, false, "overhead")
  car.azimuth = 0.3
  run.step(0, car, () => false)
  expect(run.enemies.length).toBeGreaterThan(0)
  expect(run.shots[0].angle).toBe(0.3)
})

test.each([false, true])(
  "chase auto-aim centers targets and clears the turret (high: %s)",
  (high) => {
    const car = new Simulation()
    const camera = new PerspectiveCamera(47, 16 / 9)
    for (const range of [3.4, 17, 60]) {
      const target = new Vector3(car.x, 1.25, car.z - range)
      positionCamera(camera, car, 0, { high, zoom: 1, height: 0, assisted: true }, target)
      camera.updateMatrixWorld()
      const center = target.clone().project(camera)
      expect(center.x).toBeCloseTo(0)
      expect(center.y).toBeCloseTo(0)
      expect(camera.position.z).toBeLessThan(flagZ)
      const turret = new Vector3(car.x, 3.2, car.z).project(camera)
      expect(turret.y).toBeLessThan(0)
      expect(turret.y).toBeGreaterThan(-1)
    }
  },
)
