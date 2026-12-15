import { expect, test } from "vitest"
import { clear, maxSpeed, Simulation } from "../src/game"
import { direct, distance, Paths } from "../src/survival/paths"
import { value } from "../src/survival/rules"

// An unobstructed line between rounded grid positions can still clip a corner.
test.each([
  [0, 50, -29.85, 117.48], // monument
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

test("the speed rank changes driving speed only when supplied by survival", () => {
  const car = new Simulation()
  const input = { forward: 1, turn: 0, brake: false }
  car.step(input, 4, () => {}, value("speed", 5) / 100)
  expect(car.speed).toBe(maxSpeed * 1.25)
  car.reset()
  car.step(input, 4, () => {})
  expect(car.speed).toBe(maxSpeed)
})
