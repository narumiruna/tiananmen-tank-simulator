import { Group, Mesh, PerspectiveCamera, Scene, Texture } from "three"
import { expect, test, vi } from "vitest"
import { camp, campSize, isBus } from "../src/camp-layout"
import { contact, type Prop, Simulation } from "../src/game"
import { createProps } from "../src/props"
import { busGeometry } from "../src/street-bus"
import { tentGeometry } from "../src/tents"

const drive = { forward: 1, turn: 0, brake: false }
function approach(kind: "bus" | "articulated", x: number, speed = 12) {
  const car = new Simulation()
  Object.assign(car, { x, z: 4.31, heading: 0, speed })
  const bus: Prop = { kind, x: 0, z: 0, angle: 0, crushed: false }
  car.props = [bus]
  return { car, bus }
}

test("both coach liveries and the six dome canopies match their contact dimensions in metres", () => {
  for (const kind of ["bus", "articulated"] as const) {
    for (const paint of [false, true]) {
      const model = busGeometry(paint, kind === "articulated")
      model.computeBoundingBox()
      const box = model.boundingBox
      if (!box) throw new Error("No bodywork")
      expect(box.max.y).toBeCloseTo(kind === "bus" ? 3.12 : 3.02)
      expect(box.min.y).toBeCloseTo(0)
      expect(box.max.x).toBeCloseTo(campSize[kind][0] / 2)
      expect(box.min.x).toBeCloseTo(-campSize[kind][0] / 2)
      expect(box.max.z - box.min.z).toBeCloseTo(2.5)
    }
  }
  for (const red of [false, true])
    for (const label of [0, 1, 2]) {
      const geometry = tentGeometry(red, label)
      geometry.computeBoundingBox()
      const box = geometry.boundingBox
      if (!box) throw new Error("No tent")
      expect(box.max.y).toBeCloseTo(label === 1 ? 1.25 : 1.35)
      expect(box.max.x - box.min.x).toBeCloseTo(2.2)
      expect(box.max.z - box.min.z).toBeCloseTo(2.3)
    }
})

test("the last metre of an articulated bus still has a solid footprint", () => {
  const { car, bus } = approach("articulated", 0)
  car.heading = Math.PI / 2
  car.z = 0
  car.x = 11.45
  expect(contact(car, bus)).toBe(true)
  car.x += 0.02
  expect(contact(car, bus)).toBe(false)
})

test.each([30, 60, 144])(
  "a sustained push moves the bus rather than crossing it at %i FPS",
  (fps) => {
    const { car, bus } = approach("articulated", 0)
    const impact = vi.fn()
    for (let i = 0; i < fps; i++) {
      car.step(drive, 1 / fps, impact)
      expect(car.z - bus.z).toBeGreaterThanOrEqual(4.3)
    }
    expect(bus.z).toBeLessThan(-3)
    expect(bus.angle).toBeCloseTo(0)
    expect(car.speed).toBeLessThan(8)
    expect(impact).toHaveBeenCalledOnce()
    const end = bus.z
    car.speed = 0
    car.step({ ...drive, forward: -1 }, 0.5, impact)
    expect(bus.z).toBe(end)
    expect(car.z - bus.z).toBeGreaterThan(4.7)
    expect(impact).toHaveBeenCalledOnce()
  },
)

test("off-centre hits yaw in opposite directions and a scrape is lighter than a direct impact", () => {
  const scrape = approach("bus", 0)
  scrape.car.heading = Math.PI / 2 - 0.2
  scrape.car.z = 1.25 + 1.75 * Math.cos(0.2) + 3.05 * Math.sin(0.2) + 0.001
  scrape.car.step(drive, 0.02, vi.fn())
  expect(scrape.bus.dent?.depth).toBeLessThan(0.25)
  for (const side of [-1, 1]) {
    const { car, bus } = approach("bus", side * 3)
    car.step(drive, 0.35, vi.fn())
    expect(bus.dent?.depth).toBeGreaterThan(0.8)
    expect((bus.angle ?? 0) * side).toBeGreaterThan(0.1)
    expect(contact(car, bus)).toBe(false)
  }
})

test("resuming in an occupied lane leaves the saved pose alone and moves the bus clear", () => {
  const { car, bus } = approach("articulated", 0, 0)
  car.z = 0
  car.collideWithProps(vi.fn())
  expect(car.z).toBe(0)
  expect(contact(car, bus)).toBe(false)
  expect(bus.dent).toBeDefined()
})

test("parked tanks clear every coach even if the nearest kerb prevents a sideways push", () => {
  const car = new Simulation()
  for (const item of camp) {
    if (!isBus(item.kind)) continue
    for (const offset of [-0.75, 0.75]) {
      car.x = item.x + offset * Math.sin(item.angle)
      car.z = item.z + offset * Math.cos(item.angle)
      car.heading = -item.angle
      const bus = { ...item, crushed: false }
      car.props = [bus]
      car.collideWithProps(vi.fn())
      expect(bus.crushed).toBe(true)
      expect(contact(car, bus)).toBe(false)
    }
  }
})

test("a bus pinned from the outset still dents once and releases when reversing", () => {
  const { car, bus } = approach("bus", 0)
  car.props.push({ ...bus, z: -2.5 })
  const hit = vi.fn()
  car.step(drive, 0.3, hit)
  expect(bus.dent?.depth).toBeGreaterThan(0.8)
  expect(bus.z).toBe(0)
  expect(car.speed).toBe(0)
  expect(hit).toHaveBeenCalledOnce()
  car.step({ ...drive, forward: -1 }, 0.4, hit)
  expect(car.z).toBeGreaterThan(4.5)
  expect(bus.pushing).toBe(false)
})

test("overhead pushing slows the tank and the displaced bus can knock over a barrier", () => {
  const { car, bus } = approach("bus", 0)
  const barrier: Prop = { kind: "divider", x: 3, z: -2.7, angle: 0, crushed: false }
  car.props.push(barrier)
  const impact = vi.fn()
  car.stepOverhead(drive, 0.5, impact)
  expect(bus.z).toBeLessThan(-2)
  expect(car.z).toBeGreaterThan(1)
  expect(barrier.crushed).toBe(true)
  expect(impact.mock.calls).toEqual([[0], [1]])
  car.stepOverhead({ ...drive, forward: -1 }, 0.5, impact)
  expect(car.z).toBeGreaterThan(7)
  car.stepOverhead(drive, 0.6, impact)
  expect(impact.mock.calls).toEqual([[0], [1], [0]])
})

test("a second bus stops a push and stays solid on subsequent frames", () => {
  const { car, bus } = approach("bus", 0)
  car.props.push({ ...bus, z: -4 })
  car.step(drive, 1, vi.fn())
  expect(bus.z).toBeLessThan(-1.2)
  expect(bus.z).toBeGreaterThanOrEqual(-1.5)
  expect(car.z - bus.z).toBeGreaterThanOrEqual(4.3)
  expect(car.speed).toBe(0)
  car.step({ ...drive, forward: -1 }, 1, vi.fn())
  expect(car.z).toBeGreaterThan(4.3)
})

test("local deformation spares the opposite end; the moving shell remains pickable and resets", () => {
  const { car, bus } = approach("articulated", 4)
  const ctx = { fillRect() {}, clearRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) })
  try {
    const scene = new Scene()
    const props = createProps(scene, car, new Texture())
    car.step(drive, 0.1, (index) => props.crush(index, true))
    props.update(0.06, 0.06)
    const panel = scene.getObjectByName("Damaged bus")
    if (!(panel instanceof Mesh)) throw new Error("Missing damaged coach")
    const { position } = panel.geometry.attributes
    const start = position.clone()
    props.update(0, 0.06, true)
    expect(panel.rotation.x).toBe(0)
    expect(panel.position.z).toBeCloseTo(bus.z)
    let displacement = 0
    let far = 0
    for (let i = 0; i < position.count; i++) {
      const dz = start.getZ(i) - position.getZ(i)
      displacement = Math.max(displacement, dz)
      if (position.getX(i) < 0) far = Math.max(far, Math.abs(dz))
    }
    expect(displacement).toBeGreaterThan(0.45)
    expect(far).toBe(0)
    expect(panel.geometry.boundingBox.max.y).toBeCloseTo(3.02)
    expect(panel.geometry.boundingBox.min.y).toBeCloseTo(0)
    const camera = new PerspectiveCamera()
    camera.position.set(0, 1.7, 10)
    expect(props.pick(camera, new Group())).toMatchObject({ index: 0, object: panel })
    const near = position.clone()
    const x = bus.x - 5 * Math.cos(bus.angle ?? 0)
    const z = bus.z + 5 * Math.sin(bus.angle ?? 0)
    expect(car.breakProp(0, { x, z })).toBe(true)
    props.crush(0)
    props.update(0, 1, true)
    let second = 0
    for (let i = 0; i < position.count; i++) {
      const dz = Math.abs(near.getZ(i) - position.getZ(i))
      if (near.getX(i) > 0 && dz) throw new Error("First dent moved")
      second = Math.max(second, dz)
    }
    expect(second).toBeGreaterThan(0.3)
    props.reset()
    expect(scene.getObjectByName("Damaged bus")).toBeUndefined()
    expect(props.pick(camera, new Group())?.index).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
