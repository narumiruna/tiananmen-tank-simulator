import * as T from "three"
import { openAir, streetClear } from "./occlusion"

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

export type Aim = T.Vector2 | { point: T.Vector3; normal: T.Vector3 }

function visible(object: T.Object3D | null): boolean {
  return !object || (object.visible && visible(object.parent))
}

export function pickSurface(camera: T.Camera, surfaces: T.Object3D[], aim?: Aim) {
  camera.updateMatrixWorld()
  for (const root of surfaces) root.updateWorldMatrix(true, true)
  const ray = new T.Raycaster()
  if (aim && "point" in aim) {
    // Resuming a throw must not depend on scene object IDs or the current camera.
    ray.camera = camera
    ray.ray.origin.copy(aim.point).addScaledVector(aim.normal, 0.01)
    ray.ray.direction.copy(aim.normal).negate()
    ray.far = 0.02
  } else {
    ray.setFromCamera(aim ?? new T.Vector2(), camera)
    ray.far =
      camera instanceof T.PerspectiveCamera || camera instanceof T.OrthographicCamera
        ? camera.far
        : Infinity
  }
  const hit = ray.intersectObjects(surfaces).find(({ object }) => visible(object))
  if (!hit) return
  const { point, distance, object, instanceId, face } = hit
  // A center-ray shot must not hit a second street through an unloaded block.
  // Keep actual facade contacts and cursor/saved throws on their picked mesh.
  if (!aim && openAir(point.x, point.z) && !streetClear(ray.ray.origin, point.x, point.z)) return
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
