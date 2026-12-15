import * as T from "three"
import type { Position, Simulation } from "../game"
import { Run } from "./run"
import { createHorde } from "./scene"
import { createSurvivalUI } from "./ui"

export function createSurvival(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  actions: Parameters<typeof createSurvivalUI>[1],
) {
  const run = new Run()
  const ui = createSurvivalUI(run, actions)
  const horde = createHorde(scene)
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  const bounds = new T.Sphere()
  function visible(pos: Position, radius = 3) {
    bounds.center.set(pos.x, radius / 2, pos.z)
    bounds.radius = radius
    return frustum.intersectsSphere(bounds)
  }
  return {
    run,
    horde,
    step(dt: number, car: Simulation, impact?: Position) {
      camera.updateMatrixWorld()
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(projection)
      run.step(dt, car, visible, impact)
      ui.update()
    },
    dispose() {
      ui.dispose()
      horde.dispose()
    },
  }
}
