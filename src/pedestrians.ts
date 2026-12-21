import * as T from "three"
import { approachWidth, monumentZ } from "./terrain"

// The broad plaza routes skirt the outside of the garden railings and hall steps.
export const plazaWalks = [-1, 1].map(
  (side) =>
    new T.CatmullRomCurve3(
      [
        [18, -49],
        [26, -43],
        [27, -31],
        [27, 15],
        [23, 35],
        [25, 67],
        [27, monumentZ - 32],
        [28, monumentZ + 14],
        [36, monumentZ + 30],
        [61, monumentZ + 29],
        [74, monumentZ + 9],
        [75, monumentZ - 39],
        [75, 46],
        [74, -18],
        [67, -41],
        [44, -50],
      ].map(([x, z]) => new T.Vector3(side * x, 0, z)),
      true,
    ),
)
// Keep the riverside paths on either side of the open bridge approaches.
const promenades = [-1, 1].map((side) => {
  const end = approachWidth / 2 + 5
  return new T.CatmullRomCurve3(
    [
      [end, -75.6],
      [end + 1, -74.3],
      [end + 4, -74.3],
      [140, -74.3],
      [143, -74.3],
      [144, -75.6],
      [143, -76.9],
      [140, -76.9],
      [end + 4, -76.9],
      [end + 1, -76.9],
    ].map(([x, z]) => new T.Vector3(side * x, 0, z)),
    true,
  )
})
const walkers = [
  ...promenades.flatMap((route) =>
    [3, 4.3, 18, 25, 40, 41.4, 58, 70, 84, 85.3, 97, 105, 121, 122.5].map((start, i) => ({
      route,
      length: route.getLength(),
      start: start * 1.7,
      speed: i % 2 ? 1.26 : -1.18,
    })),
  ),
  ...plazaWalks.flatMap((route, index) =>
    [4, 5.5, 24, 47, 69, 71, 155, 235, 344, 346, 414, 495, 615, 720].map((start) => ({
      route: route as T.Curve<T.Vector3>,
      length: route.getLength(),
      start: start + 8 * index,
      speed: index ? -1.28 : 1.19,
    })),
  ),
]

const tops = [0xb93929, 0x448ab0, 0xf6ecd5, 0x296f67, 0xe39b31, 0x315384, 0xce6864, 0x77385a]
const trousers = [0x313546, 0x604836, 0x304768, 0x474843, 0xceb28d]
const skin = [0xe0a579, 0xc08360, 0xf0bd94]

function contactShade() {
  const disc = new T.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
  const colors = new T.BufferAttribute(new Float32Array(disc.attributes.position.count * 4), 4)
  for (let i = 0; i < colors.count; i++) colors.setXYZW(i, 1, 1, 1, i === 0 ? 0.62 : 0)
  disc.setAttribute("color", colors)
  const material = new T.MeshBasicMaterial({
    color: 0x35291e,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  })
  return new T.InstancedMesh(disc, material, walkers.length)
}

export function createPedestrians(scene: T.Object3D): (time: number) => void {
  // One softly bevelled, slightly tapered profile for all the articulated parts.
  const shape = new T.LatheGeometry(
    [
      new T.Vector2(0, -0.5),
      new T.Vector2(0.36, -0.48),
      new T.Vector2(0.45, -0.37),
      new T.Vector2(0.5, 0.31),
      new T.Vector2(0.44, 0.43),
      new T.Vector2(0.3, 0.49),
      new T.Vector2(0, 0.5),
    ],
    8,
  )
  const figures = new T.InstancedMesh(shape, new T.MeshStandardMaterial(), walkers.length * 20)
  const shadows = contactShade()
  figures.name = "Walkers"
  shadows.name = "Pedestrian shadows"
  const group = new T.Group()
  group.name = "Pedestrians"
  for (const mesh of [figures, shadows]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    group.add(mesh)
  }
  scene.add(group)

  const person = new T.Object3D()
  const piece = new T.Object3D()
  const tint = new T.Color()
  const next = new T.Vector3()
  let lastTime: number | undefined
  function part(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    pitch = 0,
  ) {
    piece.position.set(x, y, z)
    piece.scale.set(w, h, d)
    piece.rotation.set(pitch, 0, 0)
    piece.updateMatrix()
    if (lastTime === undefined) figures.setColorAt(figures.count, tint.setHex(color))
    figures.setMatrixAt(figures.count++, piece.matrix.premultiply(person.matrix))
  }

  function limb(
    color: number,
    x: number,
    y: number,
    z: number,
    endY: number,
    endZ: number,
    width: number,
  ) {
    const dy = y - endY
    const dz = endZ - z
    part(
      color,
      x,
      y - dy / 2,
      z + dz / 2,
      width,
      Math.hypot(dy, dz) + 0.055,
      width,
      -Math.atan2(dz, dy),
    )
  }

  function update(time: number) {
    if (time === lastTime) return
    figures.count = 0
    for (let i = 0; i < walkers.length; i++) {
      const { route, length, speed, start } = walkers[i]
      const travel = speed * time + 0.28 * Math.sin(time * 0.21 + start * 0.06)
      const u = T.MathUtils.euclideanModulo(start + travel, length) / length
      route.getPointAt(u, person.position)
      route.getPointAt(T.MathUtils.euclideanModulo(u + 0.0005, 1), next)
      person.rotation.y =
        Math.atan2(next.x - person.position.x, next.z - person.position.z) +
        (speed < 0 ? Math.PI : 0)
      const size = 1 + 0.06 * Math.sin(i * 4.1)
      person.scale.setScalar(size)
      person.updateMatrix()

      // Short, soft contact shadows follow the sunlight, not the walker's heading.
      piece.position.set(person.position.x + 0.12, 0.005, person.position.z - 0.075)
      piece.rotation.set(0, 0.55, 0)
      piece.scale.set(0.59 * size, 1, 0.28 * size)
      piece.updateMatrix()
      shadows.setMatrixAt(i, piece.matrix)

      const shirt = tops[i % tops.length]
      const pants = trousers[i % trousers.length]
      const face = skin[i % skin.length]
      const hair = i % 7 === 1 ? 0x746961 : 0x291f1d
      const phase = (travel * Math.sign(speed) * 2 * Math.PI) / (1.28 * size) + i * 2.3
      const stride = Math.cos(phase)
      const swing = Math.sin(phase)
      const hip = 0.91 - 0.05 * stride * stride
      const coat = i % 4 === 2 ? 0.12 : 0
      part(pants, 0, hip - 0.01, 0, 0.35, 0.19, 0.24)
      part(shirt, 0, hip + 0.26 - coat / 2, 0.01, 0.41, 0.62 + coat, 0.28, 0.04)
      part(face, 0, hip + 0.57, 0.025, 0.13, 0.14, 0.13)
      part(face, 0, hip + 0.71, 0.04, 0.2, 0.25, 0.22)
      part(hair, 0, hip + 0.8, 0.025, 0.22, 0.12, 0.25)
      part(hair, 0, hip + 0.71, -0.04, 0.21, 0.19, 0.13)
      if (i % 5 === 0) {
        part(0xe8d8ae, 0, hip + 0.825, 0.03, 0.24, 0.12, 0.26)
        part(0xe8d8ae, 0, hip + 0.79, 0.15, 0.22, 0.028, 0.15)
      } else if (i % 5 === 1) {
        part(0x71432b, 0, hip + 0.29, -0.16, 0.32, 0.42, 0.18)
      } else if (i % 5 === 2) {
        part(hair, 0, hip + 0.75, -0.11, 0.14, 0.16, 0.13)
        part(0xe8b045, 0, hip + 0.56, 0.025, 0.26, 0.1, 0.24)
      }

      for (let side = -1; side <= 1; side += 2) {
        // Move the planted foot back linearly at ground speed; lift it on the return.
        const step = side * stride
        const lift = 0.115 * Math.max(0, -side * swing)
        const foot = 0.32 * (lift ? step : (2 * Math.asin(step)) / Math.PI)
        const ankle = 0.085 + lift
        const knee = (hip + ankle) / 2 + 0.04 * step
        const bend = foot / 2 + 0.07 + 1.5 * lift
        const leg = 0.09 * side
        limb(pants, leg, hip, 0, knee, bend, 0.175)
        limb(pants, leg, knee, bend, ankle, foot, 0.15)
        part(i % 3 ? 0x282324 : 0xede5d4, leg, 0.055 + lift, foot + 0.045, 0.135, 0.11, 0.27)

        const arm = 0.22 * side
        const elbow = hip + 0.22 + 0.02 * step * step
        const wrist = hip - 0.05 + 0.055 * step * step
        const reach = 0.06 - 0.22 * step
        limb(shirt, arm, hip + 0.49, 0.02, elbow, -0.12 * step, 0.135)
        limb(i % 4 ? shirt : face, arm, elbow, -0.12 * step, wrist, reach, 0.11)
        part(face, arm, wrist - 0.035, reach, 0.092, 0.13, 0.1)
      }
    }
    figures.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true
    lastTime = time
  }
  update(0)
  return update
}
