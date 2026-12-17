import { PerspectiveCamera, Vector3 } from "three"
import { expect, test } from "vitest"
import { positionCamera } from "../src/camera"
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
