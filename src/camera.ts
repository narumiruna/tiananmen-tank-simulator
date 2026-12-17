import { MathUtils, OrthographicCamera, PerspectiveCamera, type Vector3 } from "three"
import { monumentZ, type Simulation } from "./game"
import type { OverheadAngle } from "./survival/options"
import { bridgeNorth, flagZ, hallSteps } from "./terrain"

export type GameCamera = PerspectiveCamera | OrthographicCamera
export type OverheadAim = { x: number; y: number } | { dx: number; dy: number }

export function createOverheadView(angle: OverheadAngle) {
  const tilt = MathUtils.degToRad(angle)
  const camera =
    angle === 45
      ? new OrthographicCamera(-1, 1, 1, -1, 0.15, 470)
      : new PerspectiveCamera(39, 1, 0.15, 470)
  // Rotating about X keeps north up even when looking straight down.
  camera.rotation.x = -tilt
  let distance = 0
  return {
    camera,
    resize(aspect: number) {
      const halfHeight = 14 * Math.max(1, 0.85 / aspect)
      if (camera instanceof OrthographicCamera) {
        camera.top = halfHeight
        camera.bottom = -halfHeight
        camera.right = halfHeight * aspect
        camera.left = -camera.right
        distance = 50
      } else {
        camera.aspect = aspect
        distance = halfHeight / Math.tan(MathUtils.degToRad(camera.fov / 2))
      }
      camera.updateProjectionMatrix()
    },
    follow(car: Simulation, zoom: number, cursor?: OverheadAim) {
      if (camera.zoom !== 1 / zoom) {
        camera.zoom = 1 / zoom
        camera.updateProjectionMatrix()
      }
      camera.position.set(
        car.x,
        car.ground.height + 2.2 + distance * Math.sin(tilt),
        car.z + distance * Math.cos(tilt),
      )
      // On the horizontal plane through screen center, tilt foreshortens Z
      // by sin(tilt). Perspective and zoom scale both axes equally.
      if (cursor) {
        const dx = "dx" in cursor ? cursor.dx : cursor.x - innerWidth / 2
        const dy = "dy" in cursor ? cursor.dy : cursor.y - innerHeight / 2
        if (dx || dy) car.azimuth = Math.atan2(dx * Math.sin(tilt), -dy)
      }
    },
  }
}

export function chaseAngle(from: number, to: number, dt: number) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  const step = 2 * Math.PI * dt
  return Math.abs(delta) <= step ? to : from + Math.sign(delta) * step
}

export function positionCamera(
  camera: PerspectiveCamera,
  car: Pick<Simulation, "x" | "z" | "ground" | "flagFallAngle">,
  angle: number,
  view: { high: boolean; height: number; zoom: number },
  target?: Vector3,
) {
  const dx = -Math.sin(angle)
  const dz = Math.cos(angle)
  let distance =
    (view.high ? 14 + 14 * view.zoom : 13.85 * view.zoom) * Math.max(1, 0.62 / camera.aspect)
  if (target && car.flagFallAngle === undefined) {
    // Pull in before the flagpole if it would block the reticle from behind the vehicle.
    const pole = -car.x * dx + (flagZ - car.z) * dz
    const gap = Math.abs(car.x * dz + (flagZ - car.z) * dx)
    if (pole > 0 && pole < distance + 0.5 && gap < 2) {
      const weight = MathUtils.smoothstep(pole, 0, 10) * (1 - MathUtils.smoothstep(gap, 0.5, 2))
      distance = MathUtils.lerp(distance, Math.max(10, pole - 0.5), weight)
    }
  }
  // Keep the center of the high view clear of the model, including at maximum zoom.
  const offset = view.high ? Math.asin(6.4 / distance) : 0.164 * Math.min(1, view.zoom)
  // Raise the sight line above the turret for close targets and lower it for
  // distant ones so the vehicle stays in the high view.
  const range = target ? Math.hypot(target.x - car.x, target.z - car.z) : 0
  const liftAngle = target
    ? Math.atan2(3.8, range) + Math.asin(Math.min(0.32, (view.high ? 7 : 3.2) / distance))
    : (view.high ? 0.76 : 0.073) + view.height + offset
  // Lift the camera over the vehicle instead of backing through a building.
  const sideRoom = (hallSteps.start + hallSteps.depth - car.x * Math.sign(dx)) / Math.abs(dx)
  const endRoom = dz > 0 ? (137 - car.z) / dz : (bridgeNorth + 2 - car.z) / dz
  const across = Math.abs(car.x * dz - (car.z - monumentZ) * dx)
  const behind = -car.x * dx + (monumentZ - car.z) * dz
  let lift = Math.max(
    Math.min(Math.PI / 2, liftAngle),
    Math.acos(Math.min(1, sideRoom / distance, endRoom / distance)),
  )
  // The square steps look wider on a diagonal. Fade only the extra lift
  // between the top step and the second step from the ground.
  const stepOffset = across / (Math.abs(dx) + Math.abs(dz))
  if (behind > 0 && stepOffset < 9.5) {
    const free = Math.max(4, behind - 8 + across * across * 0.19)
    const raised = Math.acos(Math.min(1, free / distance))
    const weight = 1 - MathUtils.smoothstep(stepOffset, 7.5, 9.5)
    lift += Math.max(0, raised - lift) * weight
  }
  const radius = distance * Math.cos(lift)
  camera.position.set(
    car.x - radius * Math.sin(angle),
    1.05 + car.ground.height + distance * Math.sin(lift),
    car.z + radius * Math.cos(angle),
  )
  // While turning, the reticle and the center-ray hit test must follow the turret, not lead it.
  if (target) camera.lookAt(car.x - dx * range, target.y, car.z - dz * range)
  else camera.rotation.set(offset - lift, -angle, 0, "YXZ")
}
