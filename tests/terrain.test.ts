import * as T from "three"
import { assert, expect, test, vi } from "vitest"
import { positionCamera } from "../src/camera"
import { createFlowerMesh } from "../src/flower-mesh"
import { flowers } from "../src/flowers"
import { clear, flagZ, lamps, limits, maxSpeed, monumentZ, Simulation } from "../src/game"
import { createGardenSoil } from "../src/garden-soil"
import { createLampMeshes } from "../src/lamp-mesh"
import { createRailMeshes } from "../src/rail-mesh"
import {
  bridgeNorth,
  bridgeSouth,
  bridges,
  deckHeight,
  groundAt,
  hallSteps,
  terrace,
  terraceHeight,
} from "../src/terrain"

function start(x: number, z: number, heading = 0) {
  return Object.assign(new Simulation(), { x, z, heading })
}

function drive(car: Simulation, seconds: number, forward = 1, turn = 0) {
  car.step({ forward, turn, brake: false }, seconds, vi.fn())
}

test.each(bridges)("drive up and down the bridge at x=$x, then back onto the avenue", ({ x }) => {
  const car = start(x, -60)
  drive(car, 3.2)
  expect(car.z).toBeLessThan(bridgeSouth)
  expect(car.ground.tilt).toBeGreaterThan(0)
  expect(car.ground.height).toBeCloseTo(deckHeight(car.z))
  const broken = [...car.brokenRails.keys()]
  expect(broken.length).toBeGreaterThan(0)
  expect(broken.every((rail) => rail.kind === "avenue")).toBe(true)
  const crest = (bridgeNorth + bridgeSouth) / 2
  expect(car.speed).toBe(maxSpeed)
  drive(car, (car.z - crest) / maxSpeed)
  expect(car.z).toBeCloseTo(crest, 5)
  expect(car.ground.height).toBeCloseTo(0.66, 5)
  expect(car.ground.tilt).toBeCloseTo(0, 5)
  drive(car, 2)
  expect(car.z).toBeCloseTo(limits.north, 5)
  expect(car.speed).toBe(0)
  expect(car.ground.tilt).toBeLessThan(0)
  const camera = new T.PerspectiveCamera(47, 16 / 9)
  positionCamera(camera, car, Math.PI, { high: false, zoom: 1, height: 0 })
  expect(camera.position.toArray().every(Number.isFinite)).toBe(true)
  expect(camera.position.z).toBeGreaterThan(-141)
  drive(car, 9.5, -1)
  expect(car.z).toBeGreaterThan(-70)
  expect(car.ground).toEqual({ height: 0, tilt: 0, roll: 0 })
  expect([...car.brokenRails.keys()]).toEqual(broken)
})

test.each([-1, 1])("the riverbank blocks side %i outside the bridge approaches", (side) => {
  for (const x of [31, 99, 170]) {
    const car = start(side * x, -60)
    drive(car, 3)
    expect(car.z).toBeCloseTo(-70.6, 5)
    expect(car.speed).toBe(0)
    expect(clear(car.x, car.z, car.heading)).toBe(true)
    expect(clear(car.x, -70.601, car.heading)).toBe(false)
    drive(car, 1, -1)
    expect(car.z).toBeGreaterThan(-70)
  }
})

test("the riverbank and deck edges still stop the vehicle after the rail falls", () => {
  const bank = start(7, -60)
  drive(bank, 6)
  expect(bank.z - 3.05).toBeCloseTo(bridgeSouth, 5)
  expect(bank.speed).toBe(0)
  expect(bank.brokenRails.size).toBeGreaterThan(0)
  const car = start(13, -87, Math.PI / 2)
  drive(car, 2)
  expect([...car.brokenRails.keys()].some((r) => r.kind === "bridge")).toBe(true)
  expect(car.x + 3.05).toBeCloseTo(16.1, 5)
  expect(car.speed).toBe(0)
  drive(car, 0.5, -1)
  expect(car.x).toBeLessThan(13)
})

test.each([-1, 1])("a diagonal drive (%i) stops at the outer corner, not the center", (forward) => {
  const car = start(13, -87, Math.PI / 8)
  drive(car, 2, forward)
  const corner = 1.75 * Math.cos(car.heading) + 3.05 * Math.sin(car.heading)
  expect((car.x - 13) * forward + corner).toBeCloseTo(3.1, 5)
  expect(car.speed).toBe(0)
})

test.each([-1, 1])("a pivot (%i) stops at the deck edge and can turn back", (turn) => {
  const car = start(13, -87)
  drive(car, 2, 0, turn)
  const { heading, left, right } = car
  expect(heading * turn).toBeGreaterThan(0)
  expect(1.75 * Math.cos(heading) + 3.05 * Math.abs(Math.sin(heading))).toBeCloseTo(3.1, 5)
  expect(car.turnRate).toBe(0)
  drive(car, 1, 0, turn)
  expect([car.heading, car.left, car.right]).toEqual([heading, left, right])
  drive(car, 0.3, 0, -turn)
  expect(Math.abs(car.heading)).toBeLessThan(Math.abs(heading))
})

test("turning while driving keeps the whole body on the narrow bridge", () => {
  const car = start(13, -87)
  const body = new T.Box3(new T.Vector3(-1.75, 0, -3.05), new T.Vector3(1.75, 0, 3.05))
  for (let i = 0; i < 60; i++) {
    drive(car, 1 / 30, 1, 1)
    const pose = new T.Matrix4().makeRotationY(-car.heading).setPosition(car.x, 0, car.z)
    const bounds = body.clone().applyMatrix4(pose)
    expect(bounds.min.x).toBeGreaterThanOrEqual(9.9)
    expect(bounds.max.x).toBeLessThanOrEqual(16.1)
  }
  expect(car.x).toBeGreaterThan(13)
  expect(car.heading).toBeGreaterThan(0)
})

test("the wide center bridge still has room for a full pivot", () => {
  const car = start(0, -87)
  drive(car, 6, 0, 1)
  expect(car.heading).toBeGreaterThan(2 * Math.PI)
})

test.each([-1, 1])("side %i: drive over a bed, flattening only the flowers in the path", (side) => {
  const car = start(side * 21, -10, (side * Math.PI) / 2)
  drive(car, 2.7)
  expect(car.ground.height).toBeCloseTo(0.57)
  expect(car.speed).toBe(maxSpeed)
  const broken = [...car.brokenRails.keys()]
  expect(broken).toHaveLength(2)
  expect(broken.every((r) => r.kind === "garden" && Math.sign(r.x) === side)).toBe(true)
  drive(car, 1)
  expect(car.x * side).toBeGreaterThan(46)
  expect(car.ground.height).toBe(0)
  const crushed = new Map(car.crushedFlowers)
  expect(crushed.size).toBeGreaterThan(10)
  for (const index of crushed.keys()) {
    const flower = flowers[index]
    expect(Math.sign(flower.x)).toBe(side)
    expect(Math.abs(flower.z + 10)).toBeLessThanOrEqual(1.75 + flower.radius)
  }
  drive(car, 8, -1)
  expect(car.x * side).toBeLessThan(30)
  expect(car.crushedFlowers).toEqual(crushed)
  expect([...car.brokenRails.keys()]).toEqual(broken)
  car.reset()
  expect(car.brokenRails.size).toBe(0)
  expect(car.crushedFlowers.size).toBe(0)
})

test.each([-1, 1])("drive onto the end of a flower bed in direction %i", (forward) => {
  const car = start(38, -10 + forward * 36)
  drive(car, 3, forward)
  expect(car.ground.height).toBeCloseTo(0.57)
  expect(car.speed * forward).toBeGreaterThan(0)
  expect(car.crushedFlowers.size).toBeGreaterThan(0)
})

test("a hit flattens only nearby flowers and reset restores the mesh", () => {
  const car = new Simulation()
  const scenery = new T.Group()
  const plants = createFlowerMesh(scenery, car, new T.Texture(), new T.Texture())
  const mesh = scenery.children[0] as T.InstancedMesh
  const matrix = new T.Matrix4()
  function height(index: number) {
    mesh.getMatrixAt(index, matrix)
    return matrix.elements[13]
  }
  for (const z of [-10, -90]) {
    const target = flowers.find((p) => Math.abs(p.z - z) < 1)
    if (!target) throw new Error("No flowers in the test bed")
    const before = height(target.index)
    car.flattenFlowers(target)
    plants.update(0.3, false)
    expect(height(target.index)).toBeLessThan(before)
    expect(car.crushedFlowers.size).toBeGreaterThan(1)
    for (const index of car.crushedFlowers.keys()) {
      const p = flowers[index]
      expect(Math.hypot(p.x - target.x, p.z - target.z)).toBeLessThan(1.8)
    }
    car.reset()
    plants.reset()
    expect(height(target.index)).toBe(before)
  }
})

test.each([-1, 1])(
  "the hull bends flowers before the track presses them in direction %i",
  (sign) => {
    const flower = flowers[300]
    const car = start(flower.x, flower.z)
    car.speed = sign * 4
    const scene = new T.Group()
    const plants = createFlowerMesh(scene, car, new T.Texture(), new T.Texture())
    const [blooms, , , fragments] = scene.children as T.InstancedMesh[]
    const point = () => {
      const matrix = new T.Matrix4()
      blooms.getMatrixAt(flower.index, matrix)
      return new T.Vector3().setFromMatrixPosition(matrix)
    }
    const before = point()
    car.collideWithScenery()
    plants.update(0.06, false)
    const midway = point()
    expect(midway.y).toBeLessThan(before.y)
    expect((midway.z - before.z) * sign).toBeLessThan(0)
    plants.update(0, false)
    expect(point()).toEqual(midway)
    plants.update(0.3, false)
    const bent = point()
    expect(bent.y).toBeLessThan(midway.y)
    car.x += 1.32
    car.collideWithScenery()
    plants.update(0.02, false)
    expect(fragments.count).toBeGreaterThan(0)
    plants.update(0, true)
    const flat = point()
    expect(fragments.count).toBe(0)
    expect(flat.y).toBeLessThan(bent.y)
    car.collideWithScenery()
    plants.update(1, false)
    expect(point()).toEqual(flat)
    expect(car.changedFlowers.size).toBe(0)
    car.reset()
    plants.reset()
    expect(point()).toEqual(before)
  },
)

test("pivoting sweeps flowers in opposite directions and only deforms the touched soil", () => {
  const car = start(38, -10)
  car.turnRate = 1
  car.collideWithScenery()
  const pressed = [...car.crushedFlowers].filter(([, contact]) => contact.pressed)
  expect(pressed.length).toBeGreaterThan(0)
  for (const [index, contact] of pressed) {
    expect(Math.cos(contact.heading) * (flowers[index].x - car.x)).toBeLessThan(0)
  }
  const scene = new T.Group()
  const soil = createGardenSoil(scene, new T.Texture())
  const [west, east] = scene.children as T.Mesh[]
  const pos = east.geometry.getAttribute("position")
  const initial = pos.clone()
  function pristine(mesh: T.Mesh) {
    return mesh.geometry.getAttribute("position").array.every((v, i) => v === initial.array[i])
  }
  soil.update(car)
  const grooves = new Set<number>()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    if (pos.getY(i) === initial.getY(i)) continue
    expect(Math.abs(x)).toBeGreaterThan(0.7)
    expect(Math.abs(pos.getZ(i))).toBeLessThan(2.3)
    if (pos.getY(i) < -0.01) grooves.add(Math.sign(x))
  }
  expect(grooves).toEqual(new Set([-1, 1]))
  expect(pristine(west)).toBe(true)
  expect(car.ground.height).toBeCloseTo(0.57)
  soil.reset()
  expect(pristine(east)).toBe(true)
})

const rates = [10, 30, 60, 144]

test.each(rates)("passing the monument keeps the camera level at %i FPS", (fps) => {
  for (const aspect of [16 / 10, 390 / 844]) {
    const camera = new T.PerspectiveCamera(47, aspect)
    for (const high of [false, true]) {
      const view = { high, zoom: 1.6, height: 0 }
      positionCamera(camera, start(18, monumentZ), 0, view)
      const height = camera.position.y
      const pitch = camera.rotation.x
      for (const side of [-1, 1]) {
        const car = start(side * 11.9, monumentZ + 0.5)
        car.speed = maxSpeed
        for (let i = 0; i < fps; i++) {
          drive(car, 1 / fps)
          positionCamera(camera, car, 0, view)
          expect(camera.rotation.x).toBeCloseTo(pitch, 9)
          expect(camera.position.y).toBeCloseTo(height, 9)
        }
        expect(car.z).toBeLessThan(monumentZ - 10)
      }
    }
  }
})

test("orbiting past the monument blends the lift without jumping at its edges", () => {
  const camera = new T.PerspectiveCamera(47, 390 / 844)
  const car = start(12.1, monumentZ)
  const view = { high: false, zoom: 1.6, height: 0 }
  function pitch(angle: number) {
    positionCamera(camera, car, angle, view)
    return camera.rotation.x
  }
  const edges = [7.5, 9.5].map((half) => Math.atan(car.x / half - 1))
  for (const angle of [0, Math.acos(12 / car.x), ...edges]) {
    expect(Math.abs(pitch(angle - 1e-6) - pitch(angle + 1e-6))).toBeLessThan(0.001)
  }
  const normal = pitch(0)
  const partial = pitch(0.45)
  const raised = pitch(Math.PI / 2)
  expect(partial).toBeLessThan(normal)
  expect(partial).toBeGreaterThan(raised)
  expect(camera.position.x).toBeCloseTo(8)
  expect(camera.position.distanceTo(new T.Vector3(car.x, 1.05 + terraceHeight, car.z))).toBeCloseTo(
    13.85 * view.zoom * (0.62 / camera.aspect),
  )
})

const lamp = lamps.findIndex(({ x, z }) => x === 46 && z === 47)
const nextLamp = lamps.findIndex(({ x, z }) => x === 46 && z === 20)

test.each(rates)("lamp bases leave parallel lanes open at %i FPS", (fps) => {
  for (const side of [-1, 1]) {
    const car = start(side * 48.4, 57)
    for (let i = 0; i < 3 * fps; i++) drive(car, 1 / fps)
    expect(car.z).toBeLessThan(40)
    expect(car.speed).toBe(maxSpeed)
    expect(car.brokenLamps.size).toBe(0)
  }
})

test.each(rates)("a pivot knocks over only the lamp at the body corner at %i FPS", (fps) => {
  for (const turn of [-1, 1]) {
    const car = start(49.8, 47)
    for (let i = 0; i < 2 * fps; i++) drive(car, 1 / fps, 0, turn)
    expect(car.heading * turn).toBeGreaterThan(Math.PI / 2)
    expect(car.turnRate * turn).toBeGreaterThan(0)
    expect([...car.brokenLamps.keys()]).toEqual([lamp])
  }
})

test.each(rates)(
  "straight and oblique approaches topple lamps without stopping at %i FPS",
  (fps) => {
    for (const forward of [-1, 1]) {
      for (const offset of [2.01, 0]) {
        const heading = offset ? (forward * Math.PI) / 4 : 0
        const c = Math.cos(heading)
        const s = Math.sin(heading)
        const car = start(
          46 + forward * (offset * c - 10 * s),
          47 + forward * (offset * s + 10 * c),
          heading,
        )
        for (let i = 0; i < 3 * fps; i++) drive(car, 1 / fps, forward)
        expect(car.speed).toBe(forward === 1 ? maxSpeed : -6)
        expect([...car.brokenLamps.keys()]).toEqual([lamp])
        const angle = car.brokenLamps.get(lamp) as number
        expect(forward * (s * Math.sin(angle) - c * Math.cos(angle))).toBeGreaterThan(0)
        expect(car.breakLamp(lamp)).toBe(false)
        expect(car.brokenLamps.get(lamp)).toBe(angle)
        car.reset()
        expect(car.brokenLamps.size).toBe(0)
      }
    }
  },
)

test.each([-1, 1])("the extended lamp row on side %i can fall beside the monument", (side) => {
  const car = start(46 * side, monumentZ + 6)
  drive(car, 3)
  expect(car.speed).toBe(maxSpeed)
  expect([...car.brokenLamps.keys()].map((i) => lamps[i])).toEqual([{ x: car.x, z: 290 }])
})

test("restoring a pose only breaks a lamp if the body overlaps its round base", () => {
  const car = start(48.15, 50.45)
  car.collideWithScenery()
  expect(car.brokenLamps.size).toBe(0)
  car.x = 48.1
  car.z = 50.4
  expect(clear(car.x, car.z, car.heading)).toBe(true)
  car.collideWithScenery()
  expect([...car.brokenLamps.keys()]).toEqual([lamp])
})

test("blackout lamps stay dark and lit globes lose their glow and pool on impact", () => {
  const car = start(46, 57)
  const scenery = new T.Group()
  const lights = createLampMeshes(scenery, car)
  const glow = scenery.getObjectByName("Plaza lamp light")
  if (!(glow instanceof T.InstancedMesh)) throw new Error("Missing lamp light batch")
  const stride = glow.count / lamps.length
  function lit(index: number) {
    const pose = new T.Matrix4()
    let count = 0
    for (let i = 0; i < stride; i++) {
      glow.getMatrixAt(index * stride + i, pose)
      if (pose.elements[0] > 0) count++
    }
    return count
  }
  expect(lamps.some((_, index) => !lit(index))).toBe(true)
  expect(lit(lamp)).toBe(stride)
  const ray = new T.Raycaster(new T.Vector3(46, 13.2, 57), new T.Vector3(0, 0, -1))
  const first = ray.intersectObject(scenery)[0]
  expect(first.object).toBe(lights.mesh)
  expect(first.instanceId).toBe(lamp)
  expect(ray.intersectObject(glow)).toHaveLength(0)
  car.breakLamp(lamp)
  lights.update(0, false)
  expect(lit(lamp)).toBe(0)
  car.reset()
  lights.reset()
  expect(lit(lamp)).toBe(stride)
})

test.each([false, true])(
  "a lamp hit clears its standing mesh and resets (reduced: %s)",
  (reduced) => {
    const car = start(46, 57)
    const scenery = new T.Group()
    const lights = createLampMeshes(scenery, car)
    const ray = new T.Raycaster(new T.Vector3(46, 4, 57), new T.Vector3(0, 0, -1))
    const first = () => ray.intersectObject(scenery)[0].instanceId
    expect(first()).toBe(lamp)
    expect(car.breakLamp(lamp)).toBe(true)
    lights.update(0, reduced)
    expect(first()).toBe(reduced ? nextLamp : lamp)
    lights.update(1, reduced)
    expect(first()).toBe(nextLamp)
    expect(lights.update(1, reduced)).toBe(false)
    const down = new T.Raycaster(new T.Vector3(46, 4, 42), new T.Vector3(0, -1, 0))
    expect(down.intersectObject(scenery)[0].instanceId).toBe(lamp)
    car.reset()
    lights.reset()
    expect(first()).toBe(lamp)
  },
)

test("a diagonal hull just clears the monument corner until the track side touches", () => {
  const heading = Math.PI / 4
  for (const gap of [0.001, -0.001]) {
    const offset = (1.75 + gap) / Math.SQRT2
    const x = 6 + offset
    const z = monumentZ + 4.62 + offset
    expect(clear(x, z, heading)).toBe(gap > 0)
    expect(clear(x, z, -heading)).toBe(false)
  }
})

test.each(rates)("climb the monument steps, stop at the core and reverse at %i FPS", (fps) => {
  for (const heading of [0, Math.PI / 6]) {
    const car = start(-18 * Math.sin(heading), monumentZ + 18 * Math.cos(heading), heading)
    let climbed = false
    for (let i = 0; i < 4 * fps; i++) {
      drive(car, 1 / fps)
      if (car.speed && car.ground.height > 0 && car.ground.tilt > 0) climbed = true
    }
    expect(climbed).toBe(true)
    expect(car.z - monumentZ).toBeLessThan(10 + 3.05)
    if (!heading) expect(car.z - monumentZ).toBeCloseTo(4.62 + 3.05, 5)
    const fallen = [...car.brokenRails.keys()]
    expect(fallen.length).toBeGreaterThan(0)
    expect(fallen.every((r) => r.kind === "monument" && r.z > monumentZ)).toBe(true)
    expect(car.speed).toBe(0)
    expect(car.ground.height).toBeGreaterThan(0)
    const stopped = car.z
    drive(car, 0.5)
    expect(car.z).toBe(stopped)
    drive(car, 3, -1)
    expect(car.ground.height).toBeCloseTo(terraceHeight)
    drive(car, 4, -1)
    expect(car.z).toBeGreaterThan(stopped)
    expect(car.ground).toEqual({ height: 0, tilt: 0, roll: 0 })
  }
})

test.each(rates)("cross the center of the flag platform without stopping at %i FPS", (fps) => {
  for (const heading of [0, Math.PI / 6]) {
    for (const forward of [-1, 1]) {
      const s = Math.sin(heading)
      const c = Math.cos(heading)
      const car = start(-10 * s * forward, flagZ + 10 * c * forward, heading)
      let climbed = false
      for (let i = 0; i < 4 * fps; i++) {
        drive(car, 1 / fps, forward)
        if (car.ground.height > 1 && car.ground.tilt * forward > 0) climbed = true
      }
      expect(climbed).toBe(true)
      expect(forward * (flagZ - car.z)).toBeGreaterThan(7)
      expect(car.ground.height).toBe(0)
      expect(car.speed).toBe(forward === 1 ? maxSpeed : -6)
      const angle = car.flagFallAngle
      assert.isDefined(angle)
      expect(Math.cos(angle)).toBeCloseTo(-forward * c)
      expect(Math.sin(angle)).toBeCloseTo(forward * s)
      car.breakFlagpole()
      expect(car.flagFallAngle).toBe(angle)
      car.reset()
      expect(car.flagFallAngle).toBeUndefined()
    }
  }
})

test("pivoting into the pole knocks it down without blocking rotation", () => {
  const car = start(3.4, flagZ)
  car.collideWithScenery()
  expect(car.flagFallAngle).toBeUndefined()
  drive(car, 2, 0, 1)
  expect(car.flagFallAngle).toBeCloseTo(-Math.PI / 2)
  expect(car.heading).toBeGreaterThan(Math.PI / 2)
})

for (const [z, half] of [
  [flagZ, 4.5],
  [monumentZ, terrace.width / 2],
]) {
  test(`a pivot at the outer edge of the steps at z=${z} rolls onto the slope`, () => {
    const car = start(half + 1.8, z)
    expect(car.ground.height).toBe(0)
    drive(car, 0.8, 0, 1)
    expect(car.turnRate).toBeGreaterThan(0)
    expect(car.ground.height).toBeGreaterThan(0)
    expect(car.ground.roll).toBeLessThan(0)
  })

  test(`a clear lane stays level beside the steps at z=${z}`, () => {
    const car = start(half + 1.8, z + half + 10)
    for (let i = 0; i < 70; i++) {
      drive(car, 0.1)
      expect(car.ground.height).toBe(0)
    }
    expect(car.z).toBeLessThan(z - half)
    expect(car.speed).toBe(maxSpeed)
  })
}

test("drive across the flag platform beside the pole and descend on the opposite side", () => {
  const car = start(2, flagZ + 10)
  drive(car, 2.1)
  expect(car.ground.height).toBeCloseTo(1.2)
  drive(car, 1)
  expect(car.flagFallAngle).toBeUndefined()
  expect(car.z).toBeLessThan(flagZ - 8)
  expect(car.ground.height).toBe(0)
  expect(car.speed).toBe(maxSpeed)
})

test.each([-1, 1])(
  "climb hall %i to its landing and back down without crossing the colonnade",
  (side) => {
    const { start: foot, depth, z, length } = hallSteps
    const car = start((foot - 7.5) * side, z, (side * Math.PI) / 2)
    drive(car, 2)
    expect(car.ground.roll * side).toBeGreaterThan(0)
    expect(car.ground.tilt).toBeCloseTo(0)
    drive(car, 1)
    expect(car.x * side + 3.05).toBeCloseTo(foot + depth, 5)
    expect(car.speed).toBe(0)
    expect(car.ground.height).toBeCloseTo(2.97)
    const camera = new T.PerspectiveCamera(47, 16 / 9)
    positionCamera(camera, car, -car.heading, { high: false, height: 0, zoom: 1 })
    expect(camera.position.x * side).toBeLessThanOrEqual(foot + depth)
    drive(car, 3, -1)
    expect(car.ground.height).toBe(0)
    const middle = side * (foot + depth / 2)
    expect(clear(middle, z + length / 2 + 1, 0)).toBe(false)
    expect(clear(middle, z - length / 2 - 1, 0)).toBe(false)
  },
)

test("track prints use individual treads, not the vehicle's smoothed incline", () => {
  expect(groundAt(0, flagZ + 4.4, 0.105).height).toBeCloseTo(0.3)
  expect(groundAt(0, monumentZ + 30.3, 0.105).height).toBeCloseTo(0.34)
  expect(groundAt(0, monumentZ + 9.2, 0.105).height).toBeCloseTo(terraceHeight + 0.76)
  expect(groundAt(-hallSteps.start - 1, hallSteps.z, 0.105).height).toBeCloseTo(0.99)
})

test.each([-1, 1])("hall %i does not raise streets beyond the landing", (side) => {
  for (const x of [245, 1024]) {
    const car = start(side * x, hallSteps.z, Math.PI / 6)
    expect(car.ground).toEqual({ height: 0, tilt: 0, roll: 0 })
    expect(groundAt(car.x, car.z, 0.105).height).toBe(0)
  }
})

test("an angled body can pass a garden corner when only its bounding box overlaps", () => {
  const car = start(30, -38, Math.PI / 4)
  drive(car, 1.3)
  expect(car.x).toBeGreaterThan(32)
  expect(car.speed).toBeGreaterThan(0)
  expect(car.ground.height).toBe(0)
  expect(car.crushedFlowers.size).toBe(0)
})

test.each([1, -1])(
  "oblique contact knocks the fence away from the approaching side (%i)",
  (sign) => {
    const car = start(0, -73 + sign * 5, Math.PI / 6)
    drive(car, 1.25, sign)
    const panels = [...car.brokenRails]
    expect(panels.length).toBeGreaterThan(0)
    expect(panels.every(([rail, direction]) => rail.kind === "avenue" && direction === -sign)).toBe(
      true,
    )
    drive(car, 1.25, -sign)
    for (const [rail, direction] of panels) expect(car.brokenRails.get(rail)).toBe(direction)
  },
)

test("a near miss leaves the fence standing, but a pivot can knock it down", () => {
  const car = start(0, -70.5, Math.PI / 2)
  drive(car, 0.4)
  expect(car.brokenRails.size).toBe(0)
  drive(car, 1.2, 0, 1)
  expect(car.brokenRails.size).toBeGreaterThan(0)
})

test("fallen panels leave a gap, including in reduced motion, and reset restores it", () => {
  const car = start(0, -65)
  const scenery = new T.Group()
  const rails = createRailMeshes(scenery, car)
  scenery.updateMatrixWorld()
  const blocked = (x: number) => {
    const ray = new T.Raycaster(new T.Vector3(x, 0.97, -70), new T.Vector3(0, 0, -1), 0, 5)
    return ray.intersectObject(scenery).length > 0
  }
  for (const reduced of [false, true]) {
    expect(blocked(0)).toBe(true)
    drive(car, 2)
    rails.update(0, reduced)
    expect(blocked(0)).toBe(!reduced)
    rails.update(0.5, reduced)
    expect(blocked(0)).toBe(false)
    expect(blocked(6)).toBe(true)
    car.reset()
    rails.reset()
    expect(blocked(0)).toBe(true)
    car.heading = 0
    car.z = -65
  }
})
