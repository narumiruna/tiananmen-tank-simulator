import {
  BoxGeometry,
  Group,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three"
import { afterEach, expect, test, vi } from "vitest"
import { createOverheadView, positionCamera } from "../src/camera"
import { cityClear } from "../src/city"
import { createDistricts } from "../src/districts"
import { clear, Simulation } from "../src/game"
import { streetClear } from "../src/occlusion"
import { pickSurface } from "../src/surfaces"
import { AimAssist } from "../src/survival/aim"
import { enemyAt } from "../src/survival/enemies"
import { advanceShots } from "../src/survival/shots"
import { bridgeNorth, bridgeSouth, bridges } from "../src/terrain"

afterEach(() => vi.unstubAllGlobals())

// West approach to Wangfujing. Both streets are open but a diagonal cuts
// through the northwest corner of the intersection.
const west = { x: 1176, z: -63 }
const north = { x: 1190, z: -77 }
const northeast = Math.PI / 4

test("the chase boom stops at a corner even when its desired endpoint is on another street", () => {
  const car = Object.assign(new Simulation(), west)
  expect(clear(car.x, car.z, 0)).toBe(true)
  expect(cityClear(1183, -70, 0)).toBe(false)
  expect(cityClear(1191, -78, 0)).toBe(true)
  const camera = new PerspectiveCamera(47, 16 / 9, 0.15, 470)
  positionCamera(camera, car, northeast - Math.PI, { high: false, zoom: 1.6, height: 0 })
  const pivot = new Vector3(car.x, 1.05, car.z)
  expect(camera.position.distanceTo(pivot)).toBeCloseTo(13.85 * 1.6)
  expect(camera.position.x).toBeGreaterThan(car.x)
  expect(camera.position.x).toBeLessThan(1183)
  camera.translateZ(0.65)
  for (let i = 0; i <= 40; i++) {
    const { x, z } = camera.position.clone().lerp(pivot, i / 40)
    expect(cityClear(x, z, 0)).toBe(true)
  }
})

test.each([false, true])("a facade behind the tank preserves close assist (high: %s)", (high) => {
  const car = Object.assign(new Simulation(), { x: -510, z: 100 })
  expect(clear(car.x, car.z, 0)).toBe(true)
  const camera = new PerspectiveCamera(47, 16 / 9)
  const target = new Vector3(car.x + 3.4, 1.25, car.z)
  positionCamera(camera, car, Math.PI / 2, { high, zoom: 1, height: 0, assisted: true }, target)
  camera.updateMatrixWorld()
  expect(camera.position.x).toBeLessThan(car.x)
  expect(cityClear(camera.position.x - 0.65, camera.position.z, 0)).toBe(true)
  const center = target.project(camera)
  expect(center.x).toBeCloseTo(0)
  expect(center.y).toBeCloseTo(0)
  const turret = new Vector3(car.x, 3.2, car.z).project(camera)
  expect(turret.y).toBeGreaterThan(-1)
  expect(turret.y).toBeLessThan(0)
})

test.each(["chase", 45, 60, 90] as const)("%s drops a lock around a city corner", (angle) => {
  vi.stubGlobal("innerWidth", 1280)
  vi.stubGlobal("innerHeight", 720)
  const car = Object.assign(new Simulation(), west)
  const assist = new AimAssist()
  const enemy = enemyAt({ ...north, z: car.z }, car, 1, 0, Math.random, "walker")
  const overhead = angle === "chase" ? undefined : createOverheadView(angle)
  overhead?.resize(16 / 9)
  overhead?.follow(car, 1.4)
  const camera = overhead?.camera ?? new PerspectiveCamera(47, 16 / 9)
  function aim() {
    const center = new Vector3(enemy.x, 1.25, enemy.z)
    if (!overhead) {
      camera.position.set(car.x - 10, 4, car.z)
      camera.lookAt(center)
    }
    camera.updateMatrixWorld()
    const point = center.project(camera)
    expect(Math.abs(point.x)).toBeLessThan(1)
    expect(Math.abs(point.y)).toBeLessThan(1)
    const cursor = overhead && { x: (1 + point.x) * 640, y: (1 - point.y) * 360 }
    const view = {
      overhead: !!overhead,
      cursor,
      aiming: true,
      aimSource: "mouse" as const,
      aimX: 0,
      aimY: 0,
      aimTime: 0,
    }
    return assist.update(car, [enemy], camera, view, false, 100)
  }
  expect(aim()?.x).toBe(enemy.x)
  enemy.z = north.z
  expect(aim()).toBeUndefined()
  enemy.z = car.z
  expect(aim()?.x).toBe(enemy.x)
})

test.each([45, 60, 90] as const)("%i° picks the cutaway before the body", (angle) => {
  const car = Object.assign(new Simulation(), west)
  const { camera, resize, follow } = createOverheadView(angle)
  resize(16 / 9)
  follow(car, 1)
  const body = new Mesh(new BoxGeometry())
  body.position.set(north.x, 1, north.z)
  const facade = new Mesh(new BoxGeometry())
  camera.updateMatrixWorld()
  facade.position.copy(body.position)
  if (camera instanceof PerspectiveCamera) facade.position.lerp(camera.position, 0.125)
  else facade.position.addScaledVector(camera.getWorldDirection(new Vector3()), -5)
  facade.material.visible = false
  const { x, y } = body.position.clone().project(camera)
  const cursor = new Vector2(x, y)
  expect(pickSurface(camera, [body, facade], cursor)?.object).toBe(facade)
  expect(pickSurface(camera, [body], cursor)?.object).toBe(body)
})

test.each([10, 60, 144])("at %i FPS the wall stops a shell but not an earlier target", (fps) => {
  const car = Object.assign(new Simulation(), west)
  const behind = enemyAt(north, car, 1, 0, Math.random, "walker")
  const before = enemyAt({ x: 1179, z: -66 }, car, 1, 0, Math.random, "walker")
  function fire(enemies: (typeof behind)[]) {
    const shots = [{ ...west, angle: northeast, age: 0 }]
    for (let i = 0; i < fps / 2 && shots.length; i++) {
      const hits = advanceShots(shots, enemies, 1 / fps, car)
      if (hits.length) return hits
    }
    expect(shots).toHaveLength(0)
    return []
  }
  expect(fire([behind])).toEqual([])
  expect(fire([behind, before])).toEqual([{ x: before.x, z: before.z }])
})

test("the actual corner intercepts a shell, but its open pavement does not", () => {
  const buildings = new Group()
  const facade = new ShaderMaterial({ uniforms: { cutaway: { value: false } } })
  const update = createDistricts(buildings, facade)
  const eye = new PerspectiveCamera(47, 16 / 9)
  for (const shift of [0, 2]) {
    const start = { x: west.x + shift, z: west.z }
    const end = { x: north.x + shift, z: north.z }
    update(start, false)
    eye.position.set(start.x, 1, start.z)
    eye.lookAt(end.x, 1, end.z)
    const first = pickSurface(eye, [buildings])
    const visible = !first || first.distance > Math.hypot(end.x - start.x, end.z - start.z)
    expect(visible).toBe(shift === 2)
    expect(streetClear(start, end.x, end.z)).toBe(visible)
    expect(streetClear(end, start.x, start.z)).toBe(visible)
    expect(cityClear(start.x + 6, start.z - 6, 0)).toBe(false)
  }
})

test("overhead cursor picks a visible body instead of the invisible upper stories in front", () => {
  // Put the cursor ray below the roof of the lower, period-height block.
  const car = Object.assign(new Simulation(), { x: 529.4, z: -26.2 })
  const buildings = new Group()
  const update = createDistricts(
    buildings,
    new ShaderMaterial({ uniforms: { cutaway: { value: false } } }),
  )
  const { camera, resize, follow } = createOverheadView(45)
  resize(16 / 9)
  follow(car, 1)
  camera.updateMatrixWorld()
  const body = new Mesh(new BoxGeometry())
  body.position.set(car.x - 5, 1, car.z)
  const { x, y } = body.position.clone().project(camera)
  const cursor = new Vector2(x, y)
  update(car, false)
  expect(pickSurface(camera, [buildings, body], cursor)?.object.userData.facade).toBe(true)
  update(car, true)
  expect(pickSurface(camera, [buildings, body], cursor)?.object).toBe(body)
  update(car, false)
  expect(pickSurface(camera, [buildings, body], cursor)?.object.userData.facade).toBe(true)
})

test("the camera swings over water but stays south of the north bridge stop", () => {
  const car = Object.assign(new Simulation(), { x: 26, z: (bridgeNorth + bridgeSouth) / 2 })
  const camera = new PerspectiveCamera(47, 16 / 9)
  const view = { high: false, zoom: 1, height: 0 }
  positionCamera(camera, car, -Math.PI / 2, view)
  expect(camera.position.x).toBeGreaterThan(39)
  car.z = bridgeNorth + 4
  positionCamera(camera, car, Math.PI, view)
  expect(camera.position.z).toBeLessThan(car.z)
  expect(camera.position.z).toBeGreaterThanOrEqual(bridgeNorth + 2)
})

test.each(bridges)("shells cross the approach and bridge at x=$x", ({ x }) => {
  const car = Object.assign(new Simulation(), { x, z: bridgeSouth + 10 })
  const target = enemyAt({ x, z: bridgeNorth + 4 }, car, 1, 0, Math.random, "walker")
  const shots = [{ x, z: car.z, age: 0, angle: 0 }]
  expect(advanceShots(shots, [target], 1, car)).toEqual([{ x, z: target.z }])
})

test("a center ray cannot hit the street beyond an unloaded block or skip the first facade", () => {
  const camera = new PerspectiveCamera(47, 16 / 9)
  camera.position.set(west.x, 1, west.z)
  camera.lookAt(north.x, 1, north.z)
  const behind = new Mesh(new BoxGeometry())
  behind.position.set(north.x, 1, north.z)
  expect(pickSurface(camera, [behind])).toBeUndefined()
  const facade = new Mesh(new BoxGeometry())
  facade.position.set(1183, 1, -70)
  expect(pickSurface(camera, [behind, facade])?.object).toBe(facade)
  facade.material.visible = false
  expect(pickSurface(camera, [behind, facade], new Vector2())?.object).toBe(facade)
})
