import { MathUtils, type PerspectiveCamera } from "three"
import { monumentZ, type Simulation } from "./game"
import { bridgeNorth, hallSteps } from "./terrain"

export function positionCamera(
  camera: PerspectiveCamera,
  car: Pick<Simulation, "x" | "z" | "ground">,
  angle: number,
  view: { high: boolean; height: number; zoom: number },
) {
  const tilt = (view.high ? 0.76 : 0.073) + view.height
  const distance =
    (view.high ? 14 + 14 * view.zoom : 13.85 * view.zoom) * Math.max(1, 0.62 / camera.aspect)
  // Keep the center of the high view clear of the model, including at maximum zoom.
  const offset = view.high ? Math.asin(6.4 / distance) : 0.164 * Math.min(1, view.zoom)
  // Lift the camera over the vehicle instead of backing through a building.
  const dx = -Math.sin(angle)
  const dz = Math.cos(angle)
  const sideRoom = (hallSteps.start + hallSteps.depth - car.x * Math.sign(dx)) / Math.abs(dx)
  const endRoom = dz > 0 ? (137 - car.z) / dz : (bridgeNorth + 2 - car.z) / dz
  const across = Math.abs(car.x * dz - (car.z - monumentZ) * dx)
  const behind = -car.x * dx + (monumentZ - car.z) * dz
  let lift = Math.max(
    Math.min(Math.PI / 2, tilt + offset),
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
  camera.rotation.set(offset - lift, -angle, 0, "YXZ")
}
