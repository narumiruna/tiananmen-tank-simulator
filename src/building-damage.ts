import * as T from "three"
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import type { Surface } from "./surfaces"

const maxMarks = 32
const forward = new T.Vector3(0, 0, 1)

// Cache the static parts once. A mark can span adjacent panels, but must not fill
// gaps between columns or extend beyond a roof or doorway.
function buildingParts(buildings: T.Object3D) {
  const parts: { geometry: T.BufferGeometry; matrix: T.Matrix4; bounds: T.Box3 }[] = []
  buildings.updateWorldMatrix(true, true)
  buildings.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const geometry = mesh.geometry
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const count = mesh instanceof T.InstancedMesh ? mesh.count : 1
    for (let i = 0; i < count; i++) {
      const matrix = new T.Matrix4()
      if (mesh instanceof T.InstancedMesh) mesh.getMatrixAt(i, matrix)
      matrix.premultiply(mesh.matrixWorld)
      parts.push({ geometry, matrix, bounds: geometry.boundingBox.clone().applyMatrix4(matrix) })
    }
  })
  return parts
}

function fallingChips(scene: T.Scene) {
  const mesh = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshLambertMaterial(), 28)
  mesh.frustumCulled = mesh.visible = false
  scene.add(mesh)
  const piece = new T.Object3D()
  const chips = Array.from({ length: mesh.count }, (_, i) => {
    mesh.setColorAt(i, new T.Color([0x625144, 0xc6ad8e, 0x908379, 0x443934][i % 4]))
    return { velocity: new T.Vector3(), size: 0 }
  })
  let start = 0
  return {
    mesh,
    scatter(hit: Surface, time: number, size: number) {
      start = time
      mesh.visible = true
      mesh.position.copy(hit.point)
      const rotation = new T.Quaternion().setFromUnitVectors(forward, hit.normal)
      chips.forEach((chip, i) => {
        const a = i * 2.4 + Math.random()
        const speed = size * (0.48 + Math.random() * 0.82)
        chip.velocity.set(Math.cos(a), Math.sin(a), 0.25 + Math.random()).applyQuaternion(rotation)
        chip.velocity.multiplyScalar(speed)
        chip.size = size * (0.018 + 0.047 * Math.random())
      })
    },
    update(time: number, reduced: boolean) {
      if (!mesh.visible) return
      const age = time - start
      if (reduced || age >= 0.64) {
        mesh.visible = false
        return
      }
      chips.forEach(({ velocity, size }, i) => {
        piece.position.copy(velocity).multiplyScalar(age + 0.04)
        piece.position.y -= 16 * age * age
        const scale = size * (1 - T.MathUtils.smoothstep(age, 0.41, 0.64))
        piece.scale.set(1.35 * scale, scale, 0.58 * scale)
        piece.position.y = Math.max(piece.position.y, scale - mesh.position.y)
        piece.rotation.set(i + age * 9, age * (i % 2 ? 14 : -12), i * 2.4)
        piece.updateMatrix()
        mesh.setMatrixAt(i, piece.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

export function createBuildingDamage(scene: T.Scene, buildings: T.Group, map: T.Texture) {
  const parts = buildingParts(buildings)
  const proxy = new T.Mesh()
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })
  const marks: {
    mesh: T.Mesh
    point: T.Vector3
    normal: T.Vector3
    angle: number
    size: number
  }[] = []
  const chips = fallingChips(scene)
  function remove(index: number) {
    const [mark] = marks.splice(index, 1)
    mark.mesh.removeFromParent()
    mark.mesh.geometry.dispose()
  }
  return {
    update: chips.update,
    reset() {
      while (marks.length) remove(marks.length - 1)
      chips.mesh.visible = false
    },
    hit(hit: Surface, time: number, reduced: boolean) {
      if (!buildings.getObjectById(hit.object.id)) return
      const { point, normal } = hit
      const previous = marks.findIndex(
        (mark) => point.distanceTo(mark.point) < 0.8 && normal.dot(mark.normal) > 0.95,
      )
      const size = previous < 0 ? 6.4 : Math.min(11, marks[previous].size + 1.6)
      const angle = marks[previous]?.angle ?? Math.random() * 2 * Math.PI
      const rotation = new T.Quaternion().setFromUnitVectors(forward, normal)
      rotation.multiply(new T.Quaternion().setFromAxisAngle(forward, angle))
      const orientation = new T.Euler().setFromQuaternion(rotation)
      const extent = new T.Vector3(size, size, 1.2)
      const pieces = []
      // Street blocks are loaded after this cache, and can leave it again.
      const nearby = hit.object.userData.facade ? buildingParts(hit.object) : parts
      for (const part of nearby) {
        if (part.bounds.distanceToPoint(point) > size) continue
        proxy.geometry = part.geometry
        proxy.matrixWorld.copy(part.matrix)
        const decal = new DecalGeometry(proxy, point, orientation, extent)
        if (decal.getAttribute("position").count) pieces.push(decal)
      }
      if (!pieces.length) return
      if (previous >= 0) remove(previous)
      if (marks.length === maxMarks) remove(0)
      const mesh = new T.Mesh(mergeGeometries(pieces), material)
      scene.add(mesh)
      marks.push({ mesh, point: point.clone(), normal: normal.clone(), angle, size })
      if (!reduced) chips.scatter(hit, time, size)
    },
  }
}
