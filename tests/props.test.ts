import {
  Group,
  InstancedMesh,
  Matrix4,
  PerspectiveCamera,
  Scene,
  Sprite,
  Texture,
  Vector3,
} from "three"
import { expect, test, vi } from "vitest"
import { Simulation, trackOffset } from "../src/game"
import { createProps } from "../src/props"

function crate() {
  const car = Object.assign(new Simulation(), { heading: 0, z: 0 })
  car.props = [{ kind: "crate", x: trackOffset, z: 0, crushed: false }]
  const scene = new Scene()
  const ctx = { fillRect() {}, clearRect() {}, createRadialGradient: () => ({ addColorStop() {} }) }
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) })
  try {
    const props = createProps(scene, car, new Texture())
    const wood = scene.children.find(
      (mesh) => mesh instanceof InstancedMesh && mesh.castShadow && mesh.count,
    )
    if (!(wood instanceof InstancedMesh)) throw new Error("Missing wood")
    const poses = () =>
      Array.from({ length: wood.count }, (_, i) => {
        const matrix = new Matrix4()
        wood.getMatrixAt(i, matrix)
        return matrix
      })
    const dust = scene.children.filter((child) => child instanceof Sprite)
    return { car, scene, props, wood, poses, dust }
  } finally {
    vi.unstubAllGlobals()
  }
}

test.each([
  { speed: 6, turnRate: 0, near: 1 },
  { speed: -6, turnRate: 0, near: -1 },
  { speed: 0, turnRate: 1, near: -1 },
  { speed: 0, turnRate: -1, near: 1 },
])(
  "crate breaks from the contact side at speed $speed and turn rate $turnRate",
  ({ speed, turnRate, near }) => {
    const { car, props, poses } = crate()
    Object.assign(car, { speed, turnRate })
    const initial = poses()
    props.crush(0, true)
    props.update(0.065, 0.065)
    const moving = poses()
    expect(
      moving.some(
        (m, i) => initial[i].elements[14] * near > 0.5 && m.elements[13] < initial[i].elements[13],
      ),
    ).toBe(true)
    for (const [i, m] of initial.entries()) {
      if (m.elements[14] * near < -0.5) expect(moving[i]).toEqual(m)
    }
    props.update(0, 0.065)
    expect(poses()).toEqual(moving)
    props.reset()
    props.update(1, 1)
    expect(poses()).toEqual(initial)
  },
)

test("fragments lift briefly and settle above the ground, including with reduced motion", () => {
  const { props, wood, poses, dust } = crate()
  const initial = poses()
  props.crush(0, true)
  props.update(0.2, 0.2)
  expect(poses().some((m, i) => m.elements[13] > initial[i].elements[13] + 0.05)).toBe(true)
  props.update(0.8, 1)
  const landed = poses()
  const centers = landed.map((m) => new Vector3().setFromMatrixPosition(m))
  expect(centers.some((p, i) => i % 2 === 0 && p.distanceTo(centers[i + 1]) > 1)).toBe(true)
  const vertices = wood.geometry.getAttribute("position")
  const point = new Vector3()
  for (const matrix of landed) {
    let bottom = Infinity
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).applyMatrix4(matrix)
      bottom = Math.min(bottom, point.y)
    }
    expect(bottom).toBeGreaterThanOrEqual(-1e-6)
    expect(bottom).toBeLessThan(0.01)
  }
  props.reset()
  props.crush(0, true)
  props.update(0, 0, true)
  expect(poses()).toEqual(landed)
  expect(dust.some((sprite) => sprite.visible)).toBe(false)
})

test("shots pick both halves as the same crate and topple joined boards without track dust", () => {
  const { props, poses, dust } = crate()
  const camera = new PerspectiveCamera()
  for (const x of [-0.35, 0.35]) {
    camera.position.set(trackOffset + x, 0.55, 3)
    expect(props.pick(camera, new Group())).toMatchObject({ kind: "wood", index: 0 })
  }
  props.crush(0, false)
  props.update(0.2, 0.2)
  const moving = poses()
  for (let i = 0; i < moving.length; i += 2) {
    expect(moving[i].elements.slice(8, 11)).toEqual(moving[i + 1].elements.slice(8, 11))
  }
  expect(dust.some((sprite) => sprite.visible)).toBe(false)
})

test("garden puffs and crates share one bounded, resettable dust pool", () => {
  const { scene, props, dust } = crate()
  const count = scene.children.length
  props.crush(0, true)
  for (let i = 0; i < dust.length; i++) props.puff(i, 1, 2, 0.22)
  expect(scene.children).toHaveLength(count)
  expect(dust.every((sprite) => sprite.visible && sprite.material.opacity === 0.22)).toBe(true)
  props.reset()
  expect(dust.some((sprite) => sprite.visible)).toBe(false)
})
