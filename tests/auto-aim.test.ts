import { PerspectiveCamera, Vector3 } from "three"
import { expect, test } from "vitest"
import { chaseAngle, positionCamera } from "../src/camera"
import { flagZ, monumentZ, Simulation } from "../src/game"
import { aimAtNearest } from "../src/survival/aim"
import { enemyAt } from "../src/survival/enemies"
import { distance } from "../src/survival/paths"
import { Run } from "../src/survival/run"
import { shotLifetime, shotSpeed } from "../src/survival/shots"

function walker(car: Simulation, x: number, z: number) {
  return enemyAt({ x, z }, car, 1, 0, Math.random, "walker")
}

test("auto-aim tracks the nearest living target without steering or retaining a lost target", () => {
  const car = new Simulation()
  const heading = car.heading
  const run = new Run()
  const left = walker(car, -10, car.z)
  const right = walker(car, 8, car.z)
  run.enemies = [left, right, walker(car, car.x, car.z)]
  car.azimuth = 0
  expect(run.aim(car)).toBeUndefined()
  expect(car.azimuth).toBe(0)
  run.autoAim = true
  expect(run.aim(car)).toBe(right)
  expect(car.azimuth).toBe(Math.PI / 2)
  right.z -= 8
  expect(run.aim(car)).toBe(left)
  expect(car.azimuth).toBe(-Math.PI / 2)
  left.hp = 0
  expect(run.aim(car)).toBe(right)
  expect(car.azimuth).toBeCloseTo(Math.PI / 4)
  run.enemies = []
  car.azimuth = 1.2
  expect(run.aim(car)).toBeUndefined()
  expect(car.azimuth).toBe(1.2)
  expect(car.heading).toBe(heading)
})

test("chase holds a near tie, but releases on a clear advantage, removal or manual override", () => {
  const car = new Simulation()
  const run = new Run()
  const left = walker(car, -18.1, car.z)
  const right = walker(car, 18, car.z)
  run.autoAim = true
  run.enemies = [left, right]
  expect(run.aim(car)).toBe(right)
  left.x = -17.9
  expect(run.aim(car)).toBe(right)
  left.x = -16
  expect(run.aim(car)).toBe(left)
  run.enemies.shift()
  expect(run.aim(car)).toBe(right)
  run.autoAim = false
  expect(run.aim(car)).toBeUndefined()
  left.x = -17.9
  run.enemies.push(left)
  run.autoAim = true
  expect(run.aim(car)).toBe(left)
  const overhead = new Run(Math.random, false, "overhead")
  overhead.autoAim = true
  overhead.enemies = run.enemies
  expect(overhead.aim(car)).toBe(left)
  left.x = -18.1
  expect(overhead.aim(car)).toBe(right)
})

test.each([false, true])("cycle by bearing and hold the target (overhead: %s)", (overhead) => {
  const car = new Simulation()
  const run = new Run(Math.random, false, overhead ? "overhead" : undefined)
  const front = walker(car, 0, car.z - 8)
  const left = walker(car, -20, car.z - 20)
  const right = walker(car, 18, car.z)
  const dead = walker(car, -1, car.z - 10)
  dead.hp = 0
  run.enemies = [right, front, dead, left, walker(car, 0, car.z)]
  run.autoAim = true
  expect(run.aim(car)).toBe(front)
  run.switchTarget(car, -1)
  expect(run.aim(car)).toBe(left)
  left.z = car.z
  expect(run.aim(car)).toBe(left)
  expect(car.azimuth).toBe(-Math.PI / 2)
  run.switchTarget(car, -1)
  expect(run.aim(car)).toBe(right)
  // Both presses may arrive before the camera has turned.
  run.switchTarget(car, 1)
  run.switchTarget(car, 1)
  expect(run.aim(car)).toBe(front)
  run.switchTarget(car, 1)
  expect(run.aim(car)).toBe(right)
  right.hp = 0
  expect(run.aim(car)).toBe(front)
  run.switchTarget(car, -1)
  run.autoAim = false
  expect(run.aim(car)).toBeUndefined()
  expect(run.switchTarget(car, 1)).toBe(false)
  run.autoAim = true
  expect(run.aim(car)).toBe(front)
})

test("cycling skips blocked targets and does not lock the only valid enemy", () => {
  const car = Object.assign(new Simulation(), { z: monumentZ + 10 })
  const run = new Run()
  const left = walker(car, -18, car.z)
  const blocked = walker(car, 0, monumentZ - 10)
  run.autoAim = true
  expect(run.switchTarget(car, 1)).toBe(false)
  run.enemies = [left, blocked]
  expect(run.aim(car)).toBe(left)
  expect(run.switchTarget(car, 1)).toBe(false)
  const right = walker(car, 10, car.z)
  run.enemies.push(right)
  expect(run.aim(car)).toBe(right)
  run.switchTarget(car, -1)
  expect(run.aim(car)).toBe(left)
  run.enemies.shift()
  expect(run.aim(car)).toBe(right)
})

test("overhead shots follow a selected enemy until it leaves range", () => {
  const car = new Simulation()
  const run = new Run(Math.random, false, "overhead")
  const front = walker(car, 0, car.z - 8)
  const right = walker(car, 18, car.z)
  const distant = walker(car, 10, car.z - shotSpeed * shotLifetime - 2)
  run.enemies = [front, distant, right]
  run.autoAim = true
  expect(run.aim(car)).toBe(front)
  run.switchTarget(car, 1)
  run.step(0, car, () => true)
  expect(run.shots[0].angle).toBe(Math.PI / 2)
  right.x = shotSpeed * shotLifetime + 2
  expect(run.aim(car)).toBe(front)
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

test("auto-aim skips targets behind the monument but can aim past its corners", () => {
  const car = Object.assign(new Simulation(), { z: monumentZ + 10 })
  const blocked = walker(car, 0, monumentZ - 10)
  const clear = walker(car, 24, monumentZ - 6)
  expect(aimAtNearest(car, [blocked, clear], false)).toBe(clear)
  expect(aimAtNearest(car, [blocked], true)).toBeUndefined()
})

test("overhead auto-aim respects projectile reach and aims the first shot after spawning", () => {
  const car = new Simulation()
  const run = new Run(() => 0, false, "overhead")
  run.autoAim = true
  const distant = walker(car, shotSpeed * shotLifetime + 2, car.z)
  expect(aimAtNearest(car, [distant], true)).toBeUndefined()
  expect(aimAtNearest(car, [distant], false)).toBe(distant)
  run.step(0, car, () => false)
  const nearest = run.enemies.reduce((a, b) => (distance(b, car) < distance(a, car) ? b : a))
  expect(run.shots[0].angle).toBe(Math.atan2(nearest.x - car.x, car.z - nearest.z))
})

test.each([false, true])(
  "chase auto-aim centers targets and clears the turret (high: %s)",
  (high) => {
    const car = new Simulation()
    const camera = new PerspectiveCamera(47, 16 / 9)
    for (const range of [3.4, 17, 60]) {
      const target = new Vector3(car.x, 1.25, car.z - range)
      positionCamera(camera, car, 0, { high, zoom: 1, height: 0 }, target)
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
