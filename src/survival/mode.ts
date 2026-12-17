import * as T from "three"
import type { GameCamera } from "../camera"
import type { Position, Simulation } from "../game"
import { gameSaveKey } from "../save-key"
import { groundAt } from "../terrain"
import { createSurvivalSave } from "./checkpoint"
import { size } from "./figures"
import { developerSettings, preferences } from "./options"
import { Run } from "./run"
import { createHorde } from "./scene"
import { createSurvivalUI } from "./ui"

type Actions = Omit<Parameters<typeof createSurvivalUI>[1], "checkpoint">

export function prepareSurvival(overhead = false) {
  const settings = overhead ? "overhead" : developerSettings
  const { ammoLimited } = preferences
  const key = gameSaveKey(
    location.pathname,
    overhead ? "overhead" : settings ? "developer" : "survival",
  )
  const store = createSurvivalSave(key, () => localStorage, settings)
  let checkpoint = store.load()
  return {
    needsConfirmation: store.needsConfirmation,
    create(scene: T.Scene, camera: GameCamera, car: Simulation, actions: Actions) {
      const run = new Run(Math.random, ammoLimited, settings)
      if (checkpoint) {
        Object.assign(car, checkpoint.pose)
        run.restore(checkpoint.run)
        checkpoint = undefined
      }
      return attachSurvival(scene, camera, car, actions, run, store)
    },
  }
}

export type CreateSurvival = ReturnType<typeof prepareSurvival>["create"]

function attachSurvival(
  scene: T.Scene,
  camera: GameCamera,
  car: Simulation,
  actions: Actions,
  run: Run,
  store: ReturnType<typeof createSurvivalSave>,
) {
  function save() {
    if (run.over) store.clear()
    else store.write(car, run)
  }

  const ui = createSurvivalUI(run, { ...actions, checkpoint: save })
  const horde = createHorde(scene, run.progress.tuning)
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  const bounds = new T.Sphere()
  const aimPoint = new T.Vector3()
  function visible(pos: Position, radius = 3) {
    bounds.center.set(pos.x, radius / 2, pos.z)
    bounds.radius = radius
    return frustum.intersectsSphere(bounds)
  }
  return {
    run,
    horde,
    save,
    aim(manual: boolean) {
      // The overhead shot also checks this flag later in the same frame.
      run.autoAim = preferences.autoAim && !manual
      const enemy = run.aim(car)
      if (!enemy || run.overhead) return
      const { x, z } = enemy
      return aimPoint.set(x, groundAt(x, z, 0.3).height + 1.25 * size(enemy), z)
    },
    step(dt: number, impact?: Position, blast?: Position) {
      camera.updateMatrixWorld()
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(projection)
      run.step(dt, car, visible, impact, blast)
      ui.update()
      if (run.over) save()
    },
    dispose() {
      ui.dispose()
      horde.dispose()
    },
  }
}
