import { expect, test } from "vitest"
import { clear, maxSpeed, monumentZ, Simulation } from "../src/game"
import { direct, distance, Paths } from "../src/survival/paths"
import { value } from "../src/survival/rules"

// An unobstructed line between rounded grid positions can still clip a corner.
test.each([
  [0, monumentZ - 35, -29.85, monumentZ + 32.48], // monument
  [-34, -46, -20.94, 16.89], // north end of the west garden
  [44, 16, -11.79, -25.13], // south end of the east garden
  [-26, -94, 32.18, -55.36], // bridge approach
  [52, -36, 13, -94], // narrow bridge
  [-46, -42, 1, 26], // lamps and flag platform
])("pursuit from (%i,%i) to (%i,%i) stays in bounds and reaches attack range", (x, z, px, pz) => {
  const paths = new Paths()
  const enemy = { x, z, heading: 0 }
  const player = { x: px, z: pz }
  paths.follow(player)
  for (let i = 0; i < 1000 && distance(enemy, player) > 3.3; i++) {
    paths.move(enemy, player, 0.24, direct(enemy, player))
    if (!clear(enemy.x, enemy.z, 0)) throw new Error(`Blocked at ${enemy.x}, ${enemy.z}`)
  }
  expect(distance(enemy, player)).toBeLessThanOrEqual(3.3)
  expect(direct(enemy, player)).toBe(true)
})

test("a step that turns off a bridge spends the remaining distance along the avenue", () => {
  const paths = new Paths()
  const player = { x: 26, z: -94 }
  const enemy = { x: -26, z: -78, heading: 0 }
  paths.follow(player)
  for (let i = 0; i < 4; i++) paths.move(enemy, player, 0.58, direct(enemy, player))
  expect(enemy.z).toBeCloseTo(-76, 9)
  expect(enemy.x).toBeCloseTo(-26 + 0.32, 9)
})

test("travel stops at the player, even between grid points", () => {
  const paths = new Paths()
  const player = { x: 20.2, z: 5.2 }
  const enemy = { x: 20, z: 5.2, heading: 0 }
  paths.follow(player)
  paths.move(enemy, player, 0, true)
  expect(enemy.x).toBe(20)
  paths.move(enemy, player, 0.58, true)
  expect(distance(enemy, player)).toBe(0)
  paths.move(enemy, player, 0.58, true)
  expect(distance(enemy, player)).toBe(0)
})

const frameRates = [10, 20, 30, 60, 144]

test.each(frameRates)("bridge waypoints preserve two seconds of travel at %i FPS", (fps) => {
  const paths = new Paths()
  const player = { x: 26, z: -28 }
  const enemy = { x: 26, z: -94, heading: 0 }
  paths.follow(player)
  for (let i = 0; i < 2 * fps; i++) paths.move(enemy, player, 5.8 / fps, direct(enemy, player))
  expect(enemy.x).toBe(26)
  expect(enemy.z).toBeCloseTo(-94 + 2 * 5.8, 8)
})

test.each([
  [38, 32, 38, -48], // east garden
  [0, monumentZ - 35, 0, monumentZ + 35], // monument
  [52, -36, 13, -94], // narrow bridge
])("pursuit from (%i,%i) to (%i,%i) takes the same time within one frame", (x, z, px, pz) => {
  const paths = new Paths()
  const player = { x: px, z: pz }
  paths.follow(player)
  const times = frameRates.map((fps) => {
    const enemy = { x, z, heading: 0 }
    let steps = 0
    while (distance(enemy, player) > 3.3 && steps < 25 * fps) {
      const before = { ...enemy }
      paths.move(enemy, player, 5.8 / fps, direct(enemy, player))
      if (!clear(enemy.x, enemy.z, 0)) throw new Error("Pursuit crossed a boundary")
      if (distance(enemy, before) > 5.8 / fps + 1e-9) throw new Error("Exceeded move budget")
      steps++
    }
    expect(distance(enemy, player)).toBeLessThanOrEqual(3.3)
    return steps / fps
  })
  expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(0.1 + 1e-9)
})

test.each([
  [-2004, -64, 1762, 752, 5000], // Xidan to Chongwenmen
  [1762, 752, -2012, 758, 4100], // southern ring past Qianmen
  [-1258, -34, -958, 288, 700], // winding approach to a 12 m hutong
  [0, 454, 0, 610, 300], // memorial hall
  [-26, -114, 26, -114, 145], // two separate bridge decks
])("routes from (%i,%i) to (%i,%i) without a shortcut through a block", (x, z, px, pz, budget) => {
  const paths = new Paths()
  const player = { x: px, z: pz }
  paths.follow(player)
  expect(direct({ x, z }, player)).toBe(false)
  const times = [10, 60].map((fps) => {
    const enemy = { x, z, heading: 0 }
    const step = 5.8 / fps
    let steps = 0
    while (steps * step < budget && distance(enemy, player) > 3.3) {
      const before = { ...enemy }
      paths.move(enemy, player, step, paths.straight(enemy, player))
      if (!clear(enemy.x, enemy.z, 0)) throw new Error(`Blocked at ${enemy.x}, ${enemy.z}`)
      if (distance(enemy, before) > step + 1e-9) throw new Error("Exceeded move budget")
      steps++
    }
    expect(distance(enemy, player)).toBeLessThanOrEqual(3.3)
    return steps / fps
  })
  expect(Math.abs(times[1] - times[0])).toBeLessThanOrEqual(0.1 + 1e-9)
})

test("a distant survivor turns back when the player returns across districts", () => {
  const paths = new Paths()
  const enemy = { x: 1198, z: -186, heading: 0 }
  const player = { x: -2004, z: -64 }
  paths.follow(player)
  paths.move(enemy, player, 65, paths.straight(enemy, player))
  expect(enemy.z).toBeGreaterThan(-130)
  Object.assign(player, { x: 1198, z: -316 })
  paths.follow(player)
  paths.move(enemy, player, 210, paths.straight(enemy, player))
  expect(distance(enemy, player)).toBeLessThanOrEqual(3.3)
})

test("the speed rank changes driving speed only when supplied by survival", () => {
  const car = new Simulation()
  const input = { forward: 1, turn: 0, brake: false }
  car.step(input, 4, () => {}, value("speed", 5) / 100)
  expect(car.speed).toBe(maxSpeed * 1.25)
  car.reset()
  car.step(input, 4, () => {})
  expect(car.speed).toBe(maxSpeed)
})
