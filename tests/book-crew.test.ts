import * as T from "three"
import { expect, test } from "vitest"
import { createBookCrew } from "../src/book-crew"

function setup() {
  const scene = new T.Scene()
  const hull = new T.Group()
  const turret = new T.Group()
  const barrel = new T.Group()
  scene.add(hull)
  hull.add(turret)
  turret.add(barrel)
  const crew = createBookCrew(scene, turret, new T.Texture())
  function part(name: string) {
    const mesh = scene.getObjectByName(name)
    if (!(mesh instanceof T.Mesh)) throw new Error(`Missing ${name}`)
    return mesh
  }
  return {
    ...crew,
    scene,
    hull,
    turret,
    barrel,
    hatch: part("Hatch"),
    lid: part("HatchLid"),
    soldier: part("Soldier"),
    hand: part("ThrowingHand"),
    book: part("Quotations"),
    trail: part("BookTrail"),
  }
}

test("the soldier raises the book above the open hatch, throws, then shuts the lid", () => {
  const { pose, lid, soldier, hand, book, trail } = setup()
  expect(lid.rotation.x).toBe(0)
  expect(soldier.visible || book.visible || trail.visible).toBe(false)
  pose(0.163, false)
  expect(lid.rotation.x).toBeCloseTo(1.933)
  expect(book.visible).toBe(false)
  const raised = pose(0.354, false).clone()
  expect(soldier.visible && hand.visible && book.visible).toBe(true)
  expect(hand.position.toArray()).toEqual([0.42, 1.22, 0.16])
  expect(book.position).toEqual(raised)
  expect(raised.y).toBeGreaterThan(new T.Box3().setFromObject(soldier).max.y)
  const release = pose(0.5, false)
  expect(release.z).toBeLessThan(raised.z - 0.8)
  expect(book.visible || trail.visible).toBe(false)
  pose(0.9, false)
  expect(soldier.visible).toBe(false)
  expect(lid.rotation.x).toBeGreaterThan(0)
  pose(0.99, false)
  expect(lid.rotation.x).toBe(0)
})

test("the release follows the moving turret and palm, not barrel elevation", () => {
  const { pose, hull, turret, barrel, hatch, hand } = setup()
  expect(hatch.parent).toBe(turret)
  expect(hatch.position.toArray()).toEqual([0.55, 1.37, 0.12])
  const local = pose(0.5, false).clone()
  barrel.rotation.x = 0.08
  expect(pose(0.5, false)).toEqual(local)
  hull.position.set(8, 0.25, -11)
  hull.rotation.set(0.1, 0.5, -0.05)
  turret.rotation.y = 0.72
  const release = pose(0.5, false)
  expect(release.distanceTo(turret.localToWorld(local))).toBeCloseTo(0, 8)
  const palm = hand.localToWorld(new T.Vector3(0.005, 0.271, -0.065))
  expect(release.distanceTo(palm)).toBeCloseTo(0, 8)
})

test("the same book tumbles in world space, then resets without a lingering shadow or trail", () => {
  const { pose, fly, scene, hull, book, trail } = setup()
  const origin = pose(0.5, false).clone()
  const target = new T.Vector3(1, 0, -20)
  const release = book.rotation.clone()
  fly(origin, 0, false, origin, target, 4)
  expect(book.rotation.equals(release)).toBe(true)
  expect(book.visible).toBe(true)
  const point = origin.clone().lerp(target, 0.5)
  point.y += 4
  pose(1, false)
  fly(point, 0.5, false, origin, target, 4)
  hull.position.x = 100
  expect(book.parent).toBe(scene)
  expect(book.getWorldPosition(new T.Vector3())).toEqual(point)
  expect(book.rotation.x - release.x).toBeCloseTo(2.5 * Math.PI)
  expect(book.scale.x).toBeCloseTo(1.38)
  book.traverse((mesh) => expect(mesh.castShadow).toBe(false))
  expect(trail.visible).toBe(true)
  pose(10, false)
  expect(book.visible || trail.visible).toBe(false)
  pose(0.35, false)
  expect(book.scale.x).toBe(1)
})

test("reduced motion retains the throw without the body twist, rapid tumble or trail", () => {
  const { pose, fly, soldier, book, trail } = setup()
  const origin = pose(0.5, true).clone()
  expect(soldier.rotation.x).toBe(0)
  expect(soldier.rotation.y).toBe(0)
  const release = book.rotation.clone()
  const target = new T.Vector3(10, 0, -8)
  fly(origin, 0.4, true, origin, target, 3)
  expect(book.visible).toBe(true)
  expect(book.rotation.x).toBe(release.x)
  expect(book.rotation.y).toBe(release.y)
  expect(trail.visible).toBe(false)
})
