import * as T from "three"
import { gardenPaths, gardenZ } from "./game"

// Distances along two parallel straights joined by a half-circle at either end.
// Close starts keep companions together, even as they round the bends.
function walk(x: number, z: number, length: number, speed: number, starts: number[], east = false) {
  return starts.map((start) => ({ x, z, length, speed, start, east }))
}

const walkers = [
  ...walk(
    0,
    -75.75,
    66,
    1.23,
    [3, 4.3, 18, 25, 40, 41.4, 58, 70, 84, 85.3, 97, 105, 121, 122.5],
    true,
  ),
  ...walk(gardenPaths[0], gardenZ, 50, 1.16, [1, 2.4, 17, 35, 62, 81, 99]),
  ...walk(gardenPaths[1], gardenZ, 50, 1.33, [4, 13, 25, 26.5, 57, 74, 95]),
  // The hall steps interrupt both side walks between z = -13 and 79.
  ...walk(-86.65, -30, 28, 1.08, [4, 5.3, 36, 48]),
  ...walk(86.65, -30, 28, 1.36, [7, 23, 41, 42.4]),
  ...walk(-86.65, 100, 35, 1.29, [6, 27, 50]),
  ...walk(86.65, 100, 35, 1.15, [15, 16.4, 43, 66]),
]

const turnRadius = 0.375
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

export function createPedestrians(scene: T.Scene): (time: number) => void {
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
      const { x, z, length, speed, start, east } = walkers[i]
      // Nearby companions vary their pace together without catching the next group.
      const travel = speed * time + 0.65 * Math.sin(time * 0.21 + start * 0.12)
      const half = length + Math.PI * turnRadius
      const progress = (start + travel) % (2 * half)
      const distance = progress % half
      const direction = progress < half ? 1 : -1
      const turn = Math.max(0, distance - length) / turnRadius
      const along =
        direction * (Math.min(distance, length) - length / 2 + turnRadius * Math.sin(turn))
      const across = direction * turnRadius * Math.cos(turn)
      const size = 1 + 0.06 * Math.sin(i * 4.1)
      person.position.set(x + (east ? along : -across), 0, z + (east ? across : along))
      person.rotation.y = turn + (east ? Math.PI / 2 : 0) + (direction < 0 ? Math.PI : 0)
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
      const phase = (travel * 2 * Math.PI) / (1.28 * size) + i * 2.3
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
