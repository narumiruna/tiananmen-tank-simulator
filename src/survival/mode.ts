import * as T from "three"
import type { GameCamera } from "../camera"
import type { Position, Simulation } from "../game"
import type { controls } from "../input"
import { preferences } from "../preferences"
import { gameSaveKey, MapMigrationError } from "../save-key"
import { AimAssist } from "./aim"
import { createSurvivalSave } from "./checkpoint"
import { developerSettings } from "./options"
import { Run } from "./run"
import { createHorde } from "./scene"
import { createSurvivalUI } from "./ui"

type Actions = Omit<Parameters<typeof createSurvivalUI>[1], "checkpoint">

let portrait: T.Texture | undefined

export async function prepareSurvival(overhead = false) {
  const settings = overhead ? "overhead" : developerSettings
  const key = gameSaveKey(
    location.pathname,
    overhead ? "overhead" : settings ? "developer" : "survival",
  )
  const store = createSurvivalSave(key, () => localStorage, settings)
  let checkpoint = store.load()
  if (store.loadFailed) throw new MapMigrationError()
  portrait ??= await new T.TextureLoader().loadAsync(
    `${import.meta.env.BASE_URL}textures/survival-undead-face.webp`,
  )
  const face = portrait
  face.colorSpace = T.SRGBColorSpace
  return {
    needsConfirmation: store.needsConfirmation,
    create(scene: T.Scene, camera: GameCamera, car: Simulation, actions: Actions) {
      const run = new Run(Math.random, preferences.survival.ammoLimited, settings)
      if (checkpoint) {
        Object.assign(car, checkpoint.pose)
        run.restore(checkpoint.run)
        checkpoint = undefined
      }
      return attachSurvival(scene, camera, car, actions, run, store, face)
    },
  }
}

export type CreateSurvival = Awaited<ReturnType<typeof prepareSurvival>>["create"]

function attachSurvival(
  scene: T.Scene,
  camera: GameCamera,
  car: Simulation,
  actions: Actions,
  run: Run,
  store: ReturnType<typeof createSurvivalSave>,
  face: T.Texture,
) {
  function save() {
    if (run.over) store.clear()
    else store.write(car, run)
  }

  const ui = createSurvivalUI(run, { ...actions, checkpoint: save })
  const horde = createHorde(scene, run.progress.tuning, face)
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  const bounds = new T.Sphere()
  let assist: AimAssist | undefined
  function visible(pos: Position, radius = 3) {
    bounds.center.set(pos.x, radius / 2, pos.z)
    bounds.radius = radius
    return frustum.intersectsSphere(bounds)
  }
  return {
    run,
    horde,
    save,
    revealUpgrades: ui.revealUpgrades,
    aim(input: ReturnType<typeof controls>, now: number) {
      if (!input.view.assisted) {
        assist = undefined
        return
      }
      assist ??= new AimAssist()
      return assist.update(car, run.targets, camera, input.view, input.aimingWithStick, now)
    },
    step(dt: number, impact?: Position, blast?: Position) {
      camera.updateMatrixWorld()
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(projection)
      const kills = run.kills
      run.step(dt, car, visible, impact, blast)
      const showImpact = run.kills > kills && run.progress.choices.length > 0
      ui.update(showImpact)
      if (run.over) save()
      return showImpact
    },
    dispose() {
      ui.dispose()
      horde.dispose()
    },
  }
}
