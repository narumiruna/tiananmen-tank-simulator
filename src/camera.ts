import { MathUtils, OrthographicCamera, PerspectiveCamera, type Vector3 } from "three"
import { cityClear } from "./city"
import { monumentZ, type Position, type Simulation } from "./game"
import { overRiver } from "./occlusion"
import type { OverheadAngle } from "./preferences"
import { bridgeNorth, flagZ } from "./terrain"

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

export function chaseAngle(from: number, to: number, dt: number, focus = 1) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  const step = Math.min(2 * Math.PI * dt, Math.abs(delta) * focus)
  return Math.abs(delta) <= step ? to : from + Math.sign(delta) * step
}

// Trace the whole boom: its end might be clear on the other side of a corner.
// Reserve room for the near plane and the 0.65 m recoil applied after aiming.
function orbitRoom(car: Position, dx: number, dz: number, radius: number) {
  function clear(d: number) {
    const x = car.x + dx * d
    const z = car.z + dz * d
    if (overRiver(x, z)) return z >= bridgeNorth + 2
    return cityClear(x, z, 0.35)
  }
  const recoil = 0.65
  let free = 0
  while (free < radius + recoil) {
    let next = Math.min(free + 0.25, radius + recoil)
    if (clear(next)) {
      free = next
      continue
    }
    // Refine the contact to avoid visible steps when backing up to a wall.
    while (next - free > 0.0001) {
      const mid = (free + next) / 2
      if (clear(mid)) free = mid
      else next = mid
    }
    return Math.max(0, free - recoil)
  }
  return radius
}

export function positionCamera(
  camera: PerspectiveCamera,
  car: Pick<Simulation, "x" | "z" | "ground" | "flagFallAngle">,
  angle: number,
  view: { high: boolean; height: number; zoom: number; assisted?: boolean },
  target?: Vector3,
  focus = 1,
) {
  const dx = -Math.sin(angle)
  const dz = Math.cos(angle)
  const distance =
    (view.high ? 14 + 14 * view.zoom : 13.85 * view.zoom) * Math.max(1, 0.62 / camera.aspect)
  // Keep the same clearance before, during and after a lock, including at close zoom.
  const turretOffset = Math.asin(2.2 / distance)
  const offset = view.high
    ? Math.asin(6.4 / distance)
    : Math.max(0.164 * Math.min(1, view.zoom), view.assisted ? turretOffset : 0)
  const manualLift = (view.high ? 0.76 : 0.073) + view.height + offset
  const pivot = 1.05 + car.ground.height
  const range = target ? Math.hypot(target.x - car.x, target.z - car.z) : 0
  let liftAngle = manualLift
  if (target) {
    // Keep the manual orbit unless the center ray would clip the turret or the
    // vehicle would leave the bottom of the frame. The offset at the camera
    // and the opposite angle at the target are related by the sine rule.
    const rise = target.y - pivot
    const span = Math.hypot(range, rise)
    const slope = Math.atan2(rise, range)
    const liftAt = (angle: number) =>
      angle + Math.asin(Math.min(1, (distance * Math.sin(angle)) / span)) - slope
    const min = liftAt(turretOffset)
    const max = liftAt(MathUtils.degToRad(camera.fov / 2))
    liftAngle = MathUtils.lerp(manualLift, MathUtils.clamp(manualLift, min, max), focus)
  }
  const across = Math.abs(car.x * dz - (car.z - monumentZ) * dx)
  const behind = -car.x * dx + (monumentZ - car.z) * dz
  let lift = Math.min(Math.PI / 2, liftAngle)
  // The square steps look wider on a diagonal. Fade only the extra lift
  // between the top step and the second step from the ground.
  const stepOffset = across / (Math.abs(dx) + Math.abs(dz))
  if (behind > 0 && stepOffset < 9.5) {
    const free = Math.max(4, behind - 8 + across * across * 0.19)
    const raised = Math.acos(Math.min(1, free / distance))
    const weight = 1 - MathUtils.smoothstep(stepOffset, 7.5, 9.5)
    lift += Math.max(0, raised - lift) * weight
  }
  // Lift over the vehicle rather than shortening the orbit at a facade.
  const wanted = distance * Math.cos(lift)
  let radius = orbitRoom(car, dx, dz, wanted)
  if (radius < wanted) lift = Math.acos(radius / distance)
  if (view.assisted && car.flagFallAngle === undefined) {
    // Only pull in when the pole is actually between the camera and the vehicle.
    const pole = -car.x * dx + (flagZ - car.z) * dz
    const gap = Math.abs(car.x * dz + (flagZ - car.z) * dx)
    if (pole > 0 && pole < radius + 0.5 && gap < 2) {
      const weight = MathUtils.smoothstep(pole, 0, 10) * (1 - MathUtils.smoothstep(gap, 0.5, 2))
      radius = MathUtils.lerp(radius, Math.max(0, pole - 0.5), weight)
    }
  }
  camera.position.set(
    car.x - radius * Math.sin(angle),
    pivot + distance * Math.sin(lift),
    car.z + radius * Math.cos(angle),
  )
  // While turning, the reticle and the center-ray hit test must follow the turret, not lead it.
  const pitch = target
    ? MathUtils.lerp(offset - lift, Math.atan2(target.y - camera.position.y, radius + range), focus)
    : offset - lift
  camera.rotation.set(pitch, -angle, 0, "YXZ")
}
