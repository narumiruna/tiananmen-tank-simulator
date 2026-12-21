import { BatchedMesh, Group, Matrix4, PerspectiveCamera, Scene, Texture, Vector3 } from "three"
import { OBB } from "three/addons/math/OBB.js"
import { expect, test, vi } from "vitest"
import { camp, campSize, goddessZ, isBus } from "../src/camp-layout"
import { createCamp } from "../src/camp-mesh"
import { cityClear, roads } from "../src/city"
import { contact, flagZ, monumentZ, type Prop, Simulation } from "../src/game"
import { createProps } from "../src/props"
import { groundAt } from "../src/terrain"

test("the camp follows the central axis and street furniture reaches every mapped road", () => {
  expect(camp.filter((p) => p.kind === "goddess")).toEqual([
    { x: 0, z: goddessZ, angle: 0, kind: "goddess" },
  ])
  expect(goddessZ).toBeGreaterThan(flagZ)
  expect(goddessZ).toBeLessThan(monumentZ)
  const car = new Simulation()
  for (const p of car.props) {
    expect(contact(car, p)).toBe(false)
    expect(cityClear(p.x, p.z, 0.8)).toBe(true)
    expect(groundAt(p.x, p.z, 0).height).toBe(0)
  }
  for (const { name, points, width } of roads) {
    const furnished = camp.some(({ x, z }) =>
      points.some(([ax, az], i) => {
        if (!i) return false
        const dx = points[i - 1][0] - ax
        const dz = points[i - 1][1] - az
        const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)
        return t > 0 && t < 1 && Math.hypot(x - ax - t * dx, z - az - t * dz) < width / 2
      }),
    )
    expect(furnished, name).toBe(true)
  }
})

test("the staggered shelters keep separate footprints and a clear approach to the monument", () => {
  const plots = camp.filter(({ x, z }) => Math.abs(x) < 75 && z > -3 && z < monumentZ + 40)
  const occupied: OBB[] = []
  for (const plot of plots) {
    const [width, depth] = campSize[plot.kind]
    const area = new OBB(new Vector3(plot.x, 0, plot.z), new Vector3(width / 2, 1, depth / 2))
    area.rotation.setFromMatrix4(new Matrix4().makeRotationY(plot.angle))
    const overlap = occupied.findIndex((other) => area.intersectsOBB(other))
    expect(plots[overlap], `${plot.kind} at ${plot.x}, ${plot.z}`).toBeUndefined()
    occupied.push(area)
  }
  const car = new Simulation()
  car.heading = Math.PI
  for (let z = monumentZ - 80; z < monumentZ - 12; z++) {
    car.z = z
    expect(car.props.find((prop) => contact(car, prop))).toBeUndefined()
  }
})

test("a long drive finds new props without losing contacts at the edge of the search area", () => {
  const car = new Simulation()
  car.z = 90
  car.props = [36, 16, 80].map((x) => ({ kind: "tent", x, z: 90, crushed: false }))
  const hit = vi.fn()
  car.stepOverhead({ forward: 0, turn: 1, brake: false }, 4, hit)
  expect(hit.mock.calls).toEqual([[1], [0]])

  // A replacement layout of the same length must not reuse the old indices.
  car.props = [80, 90, 48].map((x) => ({ kind: "tent", x, z: 90, crushed: false }))
  car.collideWithProps(hit)
  expect(hit.mock.calls).toEqual([[1], [0], [2]])
})

test("an angled bus uses its long and short edges, not an axis-aligned hit box", () => {
  const car = { x: 0, z: 0, heading: Math.PI / 4 }
  function touches(along: number, across: number) {
    return contact(car, {
      kind: "bus",
      crushed: false,
      x: (along + across) / Math.SQRT2,
      z: (across - along) / Math.SQRT2,
      angle: -car.heading,
    })
  }
  expect(touches(4.29, 7.02)).toBe(true)
  expect(touches(4.31, 0)).toBe(false)
  expect(touches(0, 7.03)).toBe(false)
})

test("light props settle above the pavement and restore their original shape and pose", () => {
  const props: Prop[] = Object.keys(campSize)
    .filter((kind) => !isBus(kind))
    .map((kind) => {
      const item = camp.find((p) => p.kind === kind)
      if (!item) throw new Error(`Missing ${kind}`)
      return { ...item, crushed: false }
    })
  const { mesh, press, reset } = createCamp(props)
  const matrices = props.map((_, i) => mesh.getMatrixAt(i, new Matrix4()))
  const ids = props.map((_, i) => mesh.getGeometryIdAt(i))
  const point = new Vector3()
  const { position } = mesh.geometry.attributes
  for (const [i, { kind }] of props.entries()) {
    press(i, 0.47, 0.14)
    expect(mesh.getMatrixAt(i, new Matrix4()), kind).not.toEqual(matrices[i])
    press(i, 0.47, 1)
    const landed = mesh.getMatrixAt(i, new Matrix4())
    const { vertexStart, vertexCount } = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(i))
    let bottom = Infinity
    let top = -Infinity
    for (let j = vertexStart; j < vertexStart + vertexCount; j++) {
      point.fromBufferAttribute(position, j).applyMatrix4(landed)
      bottom = Math.min(bottom, point.y)
      top = Math.max(top, point.y)
    }
    expect(bottom, kind).toBeGreaterThanOrEqual(0)
    expect(bottom, kind).toBeLessThan(0.03)
    expect(top, kind).toBeLessThan(0.65)
  }
  reset()
  for (const i of props.keys()) {
    expect(mesh.getGeometryIdAt(i)).toBe(ids[i])
    expect(mesh.getMatrixAt(i, new Matrix4())).toEqual(matrices[i])
  }
})

test("a diagonal bus only disappears between the camera and the tank", () => {
  const car = { x: 0, z: 0 }
  const camera = new PerspectiveCamera()
  const props: Prop[] = [{ kind: "bus", x: 2, z: 5, angle: Math.PI / 4, crushed: false }]
  const { mesh, cutaway } = createCamp(props)
  camera.position.set(0, 3, 12)
  cutaway(car, camera, props)
  expect(mesh.getVisibleAt(0)).toBe(false)
  camera.position.set(0, 3, 4)
  cutaway(car, camera, props)
  expect(mesh.getVisibleAt(0)).toBe(true)
  camera.position.set(0, 3, 12)
  props[0].crushed = true
  cutaway(car, camera, props)
  expect(mesh.getVisibleAt(0)).toBe(true)
})

test("shots and tracks identify the same tent; a parked tank restores it without replay", () => {
  const car = Object.assign(new Simulation(), { heading: 0, z: 8 })
  car.props = [
    { kind: "crate", x: 15, z: 0, crushed: false },
    { kind: "tent", x: 0, z: 0, crushed: false },
  ]
  const scene = new Scene()
  const ctx = { fillRect() {}, clearRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) })
  try {
    const props = createProps(scene, car, new Texture())
    const camera = new PerspectiveCamera()
    camera.position.set(0, 0.95, 6)
    const visible = () => props.pick(camera, new Group())
    expect(visible()).toMatchObject({ index: 1, kind: "foliage" })
    const hit = vi.fn((index: number) => props.crush(index, true))
    car.stepOverhead({ forward: 1, turn: 0, brake: false }, 0.66, hit)
    expect(hit.mock.calls).toEqual([[1]])
    props.update(1, 1)
    expect(visible()).toBeUndefined()
    const batch = scene.children.find((o) => o instanceof BatchedMesh)
    if (!(batch instanceof BatchedMesh)) throw new Error("Missing camp")
    const settled = batch.getMatrixAt(0, new Matrix4())
    props.reset()
    expect(visible()?.index).toBe(1)
    car.props[1].crushed = false
    car.collideWithProps(hit)
    props.update(0, 0, true)
    expect(batch.getMatrixAt(0, new Matrix4())).toEqual(settled)
    car.collideWithProps(hit)
    expect(hit).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
