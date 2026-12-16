import * as T from "three"
import { flowers } from "./flowers"
import type { Simulation } from "./game"

export function createFlowerMesh(scenery: T.Group, car: Simulation) {
  const mesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial(),
    flowers.length,
  )
  mesh.receiveShadow = true
  mesh.userData.flowers = true
  scenery.add(mesh)
  const matrix = new T.Matrix4()
  const tint = new T.Color()
  let count = 0
  function place(index: number, flat: boolean) {
    const { x, y, z, soil, radius, color } = flowers[index]
    matrix.makeScale(radius, flat ? 0.03 : 0.2, radius)
    matrix.setPosition(x, flat ? soil + 0.008 : y, z)
    mesh.setMatrixAt(index, matrix)
    mesh.setColorAt(index, tint.setHex(color).multiplyScalar(flat ? 0.26 : 1))
  }
  function upload() {
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  function reset() {
    count = 0
    for (const { index } of flowers) place(index, false)
    upload()
  }
  reset()
  return {
    reset,
    update() {
      if (count === car.crushedFlowers.size) return
      for (const index of car.crushedFlowers) place(index, true)
      count = car.crushedFlowers.size
      upload()
    },
  }
}
