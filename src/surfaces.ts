import * as T from "three"
import { cityClear } from "./city"
import { streetClear } from "./occlusion"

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

// Only a new cursor selection follows the rendered roof cutaway. A saved throw
// has an actual surface normal and must be resolved against the original mesh.
export class CursorRay extends T.Raycaster {}

export type Aim = T.Vector2 | { point: T.Vector3; normal: T.Vector3 }

function visible(object: T.Object3D | null): boolean {
  return !object || (object.visible && visible(object.parent))
}

export function pickSurface(camera: T.Camera, surfaces: T.Object3D[], aim?: Aim) {
  camera.updateMatrixWorld()
  for (const root of surfaces) root.updateWorldMatrix(true, true)
  const ray = aim instanceof T.Vector2 ? new CursorRay() : new T.Raycaster()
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
  const hit = ray
    .intersectObjects(surfaces)
    .find(({ object }) => visible(object) && !(ray instanceof CursorRay && object.userData.cutaway))
  if (!hit) return
  const { point, distance, object, face } = hit
  const instanceId = hit.instanceId ?? hit.batchId
  // A center-ray shot must not hit a second street through an unloaded block.
  // Keep actual facade contacts and cursor/saved throws on their picked mesh.
  if (!aim && cityClear(point.x, point.z, 0) && !streetClear(ray.ray.origin, point.x, point.z))
    return
  const normal = ray.ray.direction.clone().negate()
  if (face) {
    const world = object.matrixWorld.clone()
    if (
      (object instanceof T.InstancedMesh || object instanceof T.BatchedMesh) &&
      instanceId !== undefined
    ) {
      const instance = new T.Matrix4()
      object.getMatrixAt(instanceId, instance)
      world.multiply(instance)
    }
    normal.copy(face.normal).applyNormalMatrix(new T.Matrix3().getNormalMatrix(world))
    if (normal.dot(ray.ray.direction) > 0) normal.negate()
  }
  return { point, normal, distance, object, instanceId }
}
