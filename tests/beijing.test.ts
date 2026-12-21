import { assert, expect, test } from "vitest"
import { cityBounds, roads } from "../src/city"
import { clear, maxSpeed, Simulation } from "../src/game"

type Point = [number, number]

function points(name: string) {
  const road = roads.find((r) => r.name === name)
  assert(road, `Missing ${name}`)
  return road.points
}

function distance([x, z]: Point, [u, v]: Point) {
  return Math.hypot(x - u, z - v)
}

// WGS84 geodesic distances (m) measured on the unsimplified 2026-12-20 OSM
// centrelines, including the distance into the centre of each end junction.
test.each([
  { route: ["西长安街", "东长安街"], direct: 3759.91, along: 3760.67 },
  { route: ["宣武门内大街"], direct: 823.28, along: 823.36 },
  { route: ["崇文门内大街"], direct: 794.19, along: 794.55 },
  {
    route: ["宣武门东大街", "前门西大街", "前门东大街", "崇文门西大街"],
    direct: 3776.75,
    along: 3782.65,
  },
  { route: ["广场西侧路"], direct: 827.54, along: 827.55 },
  { route: ["广场东侧路"], direct: 823.74, along: 823.74 },
])("$route keeps the source junction spacing and route length", ({ route, direct, along }) => {
  let length = 0
  let end = points(route[0])[0]
  const start = end
  for (const name of route) {
    const line = points(name)
    expect(line[0]).toEqual(end)
    for (const next of line.slice(1)) {
      length += distance(end, next)
      end = next
    }
  }
  expect(Math.abs(distance(start, end) - direct)).toBeLessThan(5)
  expect(Math.abs(length / along - 1)).toBeLessThan(0.01)
})

test("the ring, plaza exits and Wangfujing meet at the mapped junctions", () => {
  function junction(p: Point, ...names: string[]) {
    const hit = points(names[0]).find((q) => distance(q, p) <= 5)
    assert(hit, `No junction near ${p}`)
    for (const name of names.slice(1)) expect(points(name)).toContainEqual(hit)
  }
  junction([-2004, -65], "西长安街", "宣武门内大街")
  junction([1754, -41], "东长安街", "东单北大街", "崇文门内大街")
  junction([1763, 753], "崇文门内大街", "崇文门西大街")
  junction([-2012, 758], "宣武门内大街", "宣武门东大街")
  junction([-158, -34], "广场西侧路", "西长安街")
  junction([154, -34], "广场东侧路", "东长安街")
  junction([-157, 793], "广场西侧路", "前门西大街", "前门东大街")
  junction([155, 789], "广场东侧路", "前门东大街")
  junction([1196, -40], "东长安街", "王府井大街", "台基厂大街")
  junction([1198, -316], "王府井大街", "东单三条")
})

test("all side streets form one connected network without stubs or duplicate segments", () => {
  const neighbors = new Map<string, Set<string>>()
  function link(a: string, b: string) {
    const adjacent = neighbors.get(a) ?? new Set<string>()
    assert(a !== b && !adjacent.has(b), `Duplicate edge ${a}–${b}`)
    adjacent.add(b)
    neighbors.set(a, adjacent)
  }
  for (const { points } of roads) {
    expect(points.length).toBeGreaterThan(1)
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1].join()
      const b = points[i].join()
      link(a, b)
      link(b, a)
    }
  }
  const visited = new Set([points("西长安街")[0].join()])
  for (const key of visited) {
    const adjacent = neighbors.get(key)
    assert(adjacent && adjacent.size >= 2, `Dead end at ${key}`)
    for (const next of adjacent) visited.add(next)
  }
  expect(visited.size).toBe(neighbors.size)
})

test.each(["clockwise", "counterclockwise"])(
  "drive from spawn around the ring and both plaza exits %s without resetting",
  (direction) => {
    const ring = [
      ...points("东长安街"),
      ...points("崇文门内大街"),
      ...points("崇文门西大街").toReversed(),
      ...points("前门东大街").toReversed(),
      ...points("前门西大街").toReversed(),
      ...points("宣武门东大街").toReversed(),
      ...points("宣武门内大街").toReversed(),
      ...points("西长安街"),
    ]
    const plaza = [ring[0], ...points("广场东侧路"), ...points("广场西侧路").toReversed(), ring[0]]
    const car = new Simulation()
    const spawn: Point = [car.x, car.z]
    function drive([x, z]: Point) {
      const dx = x - car.x
      const dz = z - car.z
      const metres = Math.hypot(dx, dz)
      if (metres < 1e-6) return // Adjacent streets share their end vertex.
      const input = { forward: -dz / metres, turn: dx / metres, brake: false }
      // stepOverhead advances in 90 Hz substeps even for long straight legs.
      car.stepOverhead(input, metres / maxSpeed, () => {})
      expect(car.x).toBeCloseTo(x, 5)
      expect(car.z).toBeCloseTo(z, 5)
      expect(car.speed).toBeCloseTo(12, 5)
    }
    drive(ring[0])
    const start = car.left
    if (direction === "counterclockwise") {
      ring.reverse()
      plaza.reverse()
    }
    ring.forEach(drive)
    expect(Math.abs((car.left - start) / 9161.22 - 1)).toBeLessThan(0.01)
    plaza.forEach(drive)
    drive(spawn)
  },
)

test("every metre of road fits the tank and avoids the halls and river", () => {
  const { west, east, north, south } = cityBounds
  for (const { name, points, width } of roads) {
    const radius = width / 2
    expect(width).toBeGreaterThanOrEqual(12)
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1]
      const [bx, bz] = points[i]
      const steps = Math.ceil(distance(points[i - 1], points[i]))
      const heading = Math.atan2(bx - ax, az - bz)
      for (let j = 0; j <= steps; j++) {
        const x = ax + ((bx - ax) * j) / steps
        const z = az + ((bz - az) * j) / steps
        const where = `${name} at ${x},${z}`
        assert(Math.min(x - west, east - x, z - north, south - z) >= radius, where)
        const inHall = Math.abs(x) + radius > 235 && Math.abs(x) - radius < 460
        assert(!inHall || z + radius <= 86 || z - radius >= 428, where)
        assert(Math.abs(x) >= 200 || z - radius >= -62, where)
        assert(clear(x, z, heading), where)
      }
    }
  }
})
