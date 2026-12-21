import * as T from "three"
import { weather } from "./armor-finish"
import { context2D } from "./dom"
import type { Simulation } from "./game"

export { weather }

// Reuse the Blender poses as a closed path. Each material needs a single draw per side.
function runningGear(hull: T.Object3D, prefix: string, rolling: boolean) {
  const parts = hull.children
    .filter((x) => x.name.startsWith(prefix))
    .sort((a, b) => a.name.localeCompare(b.name))
  const batches: {
    mesh: T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>
    clean: T.Color
  }[] = []
  const soil = new T.Color(0x61422a)
  const mudTint = new T.Vector4(soil.r, soil.g, soil.b, 0)
  parts[0].traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    // The hull can share the original material. Only this side's running gear picks up mud.
    const material = mesh.material.clone()
    const batch = new T.InstancedMesh(mesh.geometry, material, parts.length)
    if (rolling) {
      batch.name = prefix
      // The livery shader tints opaque wheel artwork just like the underlying finish.
      batch.userData.mudTint = mudTint
    }
    batch.castShadow = batch.receiveShadow = true
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batches.push({ mesh: batch, clean: material.color.clone() })
    hull.add(batch)
  })
  hull.remove(...parts)
  const pitch = parts[0].position.distanceTo(parts[1].position)
  const pose = new T.Object3D()
  let last = Number.NaN
  let lastMud = 0
  return (distance: number, mud: number) => {
    if (mud !== lastMud) {
      mudTint.w = mud * 0.6
      for (const { mesh, clean } of batches) mesh.material.color.copy(clean).lerp(soil, mudTint.w)
      lastMud = mud
    }
    if (distance === last) return
    last = distance
    const offset = T.MathUtils.euclideanModulo(distance / pitch, 1)
    parts.forEach((part, i) => {
      if (rolling) {
        pose.position.copy(part.position)
        pose.rotation.x = -distance / 0.454
      } else {
        const next = parts[(i + 1) % parts.length]
        pose.position.lerpVectors(part.position, next.position, offset)
        pose.quaternion.slerpQuaternions(part.quaternion, next.quaternion, offset)
      }
      pose.updateMatrix()
      for (const { mesh } of batches) mesh.setMatrixAt(i, pose.matrix)
    })
    for (const { mesh } of batches) mesh.instanceMatrix.needsUpdate = true
  }
}

export function createVehicle(model: T.Group, patina: T.Texture) {
  const hull = model.getObjectByName("Hull")
  const turret = hull?.getObjectByName("Turret")
  const barrel = turret?.getObjectByName("Barrel")
  const flashOrigin = barrel?.getObjectByName("FlashOrigin")
  if (!hull || !turret || !barrel || !flashOrigin) throw new Error("Missing vehicle nodes")
  weather(hull, patina)
  const padsL = runningGear(hull, "PadL", false)
  const padsR = runningGear(hull, "PadR", false)
  const wheelsL = runningGear(hull, "WheelL", true)
  const wheelsR = runningGear(hull, "WheelR", true)
  const shade = document.createElement("canvas")
  shade.width = 128
  shade.height = 256
  const ctx = context2D(shade)
  // The belly floats above the paving; the two tread runs sit directly on it.
  ctx.filter = "blur(8px)"
  ctx.globalAlpha = 0.72
  ctx.fillRect(16, 24, 96, 208)
  ctx.filter = "blur(2px)"
  ctx.globalAlpha = 1
  for (const x of [15, 93]) ctx.fillRect(x, 39, 20, 178)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(4.35, 6.85),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shade),
      transparent: true,
      opacity: 0.91,
      depthWrite: false,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.018
  model.add(shadow)
  return (car: Simulation, pitch: number, aim: number, mud?: readonly number[]) => {
    const ground = car.ground
    model.position.set(car.x, ground.height, car.z)
    model.rotation.set(ground.tilt, -car.heading, ground.roll, "ZXY")
    hull.rotation.x = pitch
    turret.rotation.y = car.heading - car.azimuth
    // Preserve the original animation limits in radians over the full input range.
    barrel.rotation.x = aim * (aim > 0 ? 0.0525 : 0.08)
    padsL(car.left, mud?.[0] ?? 0)
    padsR(car.right, mud?.[1] ?? 0)
    wheelsL(car.left, mud?.[0] ?? 0)
    wheelsR(car.right, mud?.[1] ?? 0)
    return flashOrigin
  }
}
