import * as T from "three"
import { flowers } from "./flowers"
import type { Simulation } from "./game"

export function createFlowerMesh(
  scenery: T.Group,
  car: Simulation,
  blossom: T.Texture,
  leaves: T.Texture,
) {
  // Cup the petals and leaves so they still have a profile at shallow camera angles.
  const plane = new T.PlaneGeometry(1, 1, 2, 2).rotateX(-Math.PI / 2)
  const vertices = plane.getAttribute("position")
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, Math.hypot(vertices.getX(i), vertices.getZ(i)) * 0.36)
  }
  plane.computeVertexNormals()
  function batch(map: T.Texture) {
    const mesh = new T.InstancedMesh(
      plane,
      new T.MeshStandardMaterial({ map, side: T.DoubleSide, alphaTest: 0.42 }),
      flowers.length,
    )
    mesh.receiveShadow = true
    mesh.userData.flowers = true
    scenery.add(mesh)
    return mesh
  }
  const blooms = batch(blossom)
  const foliage = batch(leaves)
  const stems = new T.InstancedMesh(
    new T.CylinderGeometry(0.014, 0.022, 1, 4, 1, true),
    new T.MeshLambertMaterial({ color: 0x607731 }),
    flowers.length,
  )
  stems.userData.flowers = true
  scenery.add(stems)
  const pose = new T.Object3D()
  const tint = new T.Color()
  const bend = new Float32Array(flowers.length)
  const moving = new Set<number>()
  const scatter = new T.InstancedMesh(new T.OctahedronGeometry(), new T.MeshStandardMaterial(), 96)
  scatter.raycast = () => {}
  scatter.frustumCulled = false
  scenery.add(scatter)
  const particles = Array.from({ length: scatter.count }, () => ({ index: 0, angle: 0, age: 1 }))
  let cursor = 0
  function scatterLeaves(dt: number, reduced: boolean) {
    if (!scatter.count && !moving.size) return
    scatter.count = 0
    for (const p of particles) {
      if (p.age >= 1) continue
      const leaf = p.index % 3 === 0
      p.age = reduced ? 1 : Math.min(1, p.age + dt / (leaf ? 0.62 : 0.38))
      if (p.age === 1) continue
      const { x, z, soil, color } = flowers[p.index]
      const t = p.age
      const distance = (1 - (1 - t) ** 2) * (0.78 + 0.34 * Math.cos(p.index))
      pose.position.set(
        x + Math.sin(p.angle) * distance,
        soil + (1 - t) * (0.14 + t * (leaf ? 2.2 : 1.1)),
        z - Math.cos(p.angle) * distance,
      )
      pose.rotation.set(t * 7, p.angle, t * 4)
      const size = 0.072 * (1 - t ** 3)
      pose.scale.set(size, size * (leaf ? 0.16 : 0.64), size * 1.35)
      pose.updateMatrix()
      scatter.setMatrixAt(scatter.count, pose.matrix)
      scatter.setColorAt(scatter.count++, tint.setHex(leaf ? color : 0x62452b))
    }
    if (scatter.count) {
      scatter.instanceMatrix.needsUpdate = true
      if (scatter.instanceColor) scatter.instanceColor.needsUpdate = true
    }
  }

  function place(index: number, angle: number) {
    const { x, y, z, soil, radius, color } = flowers[index]
    const amount = bend[index]
    const rise = (y - soil) * (1 - amount)
    const shift = amount * radius * 0.52
    const dx = Math.sin(angle) * shift
    const dz = -Math.cos(angle) * shift
    const size = radius * (1 - amount ** 3 * 0.83)
    const top = Math.max(0.012, rise - 0.035)
    pose.matrix.makeScale(1, top, 1)
    pose.matrix.elements[4] = dx
    pose.matrix.elements[6] = dz
    pose.matrix.setPosition(x + dx / 2, soil + top / 2, z + dz / 2)
    stems.setMatrixAt(index, pose.matrix)
    pose.position.set(x + dx, soil + top, z + dz)
    pose.rotation.set(0.53 * (1 - amount), index * 2.4, 0, "YXZ")
    pose.scale.setScalar(size * 1.13)
    pose.scale.y *= 1 - amount * 0.94
    pose.updateMatrix()
    blooms.setMatrixAt(index, pose.matrix)
    blooms.setColorAt(index, tint.setHex(color).multiplyScalar(1 - amount * 0.8))
    pose.position.set(x + dx / 3, soil + top / 3, z + dz / 3)
    pose.rotation.set(0.29 * (1 - amount), index * 5, 0, "YXZ")
    pose.scale.setScalar(size * 2.56)
    pose.scale.y *= 1 - amount * 0.94
    pose.updateMatrix()
    foliage.setMatrixAt(index, pose.matrix)
    foliage.setColorAt(index, tint.setHex(0x9eae61).multiplyScalar(1 - amount * 0.7))
  }
  function upload() {
    stems.instanceMatrix.needsUpdate = true
    for (const mesh of [blooms, foliage]) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
  function reset() {
    scatter.count = cursor = 0
    for (const p of particles) p.age = 1
    bend.fill(0)
    moving.clear()
    for (const { index } of flowers) place(index, 0)
    upload()
  }
  reset()
  return {
    reset,
    update(dt: number, reduced: boolean) {
      for (const index of car.changedFlowers) {
        moving.add(index)
        const hit = car.crushedFlowers.get(index)
        if (hit?.pressed && !reduced) {
          const p = particles[cursor++ % particles.length]
          p.index = index
          p.angle = hit.heading + 1.7 * Math.sin(index * 79)
          p.age = 0
        }
      }
      car.changedFlowers.clear()
      scatterLeaves(dt, reduced)
      if (!moving.size) return
      for (const index of moving) {
        const hit = car.crushedFlowers.get(index)
        if (!hit) continue
        const target = hit.pressed ? 1 : 0.62
        const next = reduced ? target : Math.min(target, bend[index] + dt / 0.21)
        bend[index] = next
        place(index, hit.heading)
        if (next === target) moving.delete(index)
      }
      upload()
    },
  }
}
