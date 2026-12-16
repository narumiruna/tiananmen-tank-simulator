import * as T from "three"

export type SurfaceKind = "pavement" | "masonry" | "foliage" | "wood" | "plastic"

export type Surface = {
  object: T.Object3D
  instanceId?: number
  point: T.Vector3
  normal: T.Vector3
  distance: number
  kind: SurfaceKind
  index: number
}

export function pickSurface(camera: T.Camera, surfaces: T.Object3D[]) {
  camera.updateMatrixWorld()
  for (const root of surfaces) root.updateWorldMatrix(true, true)
  const ray = new T.Raycaster()
  ray.setFromCamera(new T.Vector2(), camera)
  const hit = ray.intersectObjects(surfaces)[0]
  if (!hit) return
  const { point, distance, object, instanceId, face } = hit
  const normal = ray.ray.direction.clone().negate()
  if (face) {
    const world = object.matrixWorld.clone()
    if (object instanceof T.InstancedMesh && instanceId !== undefined) {
      const instance = new T.Matrix4()
      object.getMatrixAt(instanceId, instance)
      world.multiply(instance)
    }
    normal.copy(face.normal).applyNormalMatrix(new T.Matrix3().getNormalMatrix(world))
    if (normal.dot(ray.ray.direction) > 0) normal.negate()
  }
  return { point, normal, distance, object, instanceId }
}
