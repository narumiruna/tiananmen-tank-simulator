import * as T from "three"
import { gameSaveKey } from "../drive-save"
import type { Position, Simulation } from "../game"
import { createSurvivalSave } from "./checkpoint"
import { preferences } from "./options"
import { Run } from "./run"
import { createHorde } from "./scene"
import { createSurvivalUI } from "./ui"

export function createSurvival(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  car: Simulation,
  resume: boolean,
  actions: Omit<Parameters<typeof createSurvivalUI>[1], "checkpoint">,
) {
  const run = new Run(Math.random, preferences.ammoLimited)
  const store = createSurvivalSave(gameSaveKey(location.pathname, "survival"), () => localStorage)
  if (resume) {
    const checkpoint = store.load()
    if (checkpoint) {
      Object.assign(car, checkpoint.pose)
      run.restore(checkpoint.run)
    }
  } else store.clear()

  function save() {
    if (run.over) store.clear()
    else store.write(car, run)
  }

  const ui = createSurvivalUI(run, { ...actions, checkpoint: save })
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
    save,
    step(dt: number, impact?: Position) {
      camera.updateMatrixWorld()
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(projection)
      run.step(dt, car, visible, impact)
      ui.update()
      if (run.over) save()
    },
    dispose() {
      ui.dispose()
      horde.dispose()
    },
  }
}
