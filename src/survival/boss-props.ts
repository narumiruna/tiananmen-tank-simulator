import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { groundAt } from "../terrain"
import { isMajor, type Major } from "./enemies"
import { size } from "./figures"
import type { Enemy } from "./run"

// The GLBs contain only decorative, untextured PBR meshes. The live body
// remains the hit target, including while the attachment is loading.
function release(model: T.Group) {
  model.removeFromParent()
  const materials = new Set<T.Material>()
  model.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    node.geometry.dispose()
    for (const material of [node.material].flat()) materials.add(material)
  })
  for (const material of materials) material.dispose()
}

export function createBossProps(root: T.Group) {
  const loader = new GLTFLoader()
  let owner: Enemy | undefined
  let model: T.Group | undefined
  function clear() {
    owner = undefined
    if (model) release(model)
    model = undefined
  }

  async function load(enemy: Enemy, id: Major) {
    const url = `${import.meta.env.BASE_URL}models/bosses/${id}.glb`
    const asset = await loader.loadAsync(url)
    if (owner !== enemy) {
      release(asset.scene)
      return
    }
    model = asset.scene
    model.visible = false
    root.add(model)
  }

  return {
    update(boss: Enemy | undefined, time: number, lift: number) {
      if (owner !== boss) {
        clear()
        if (boss && isMajor(boss.boss)) {
          owner = boss
          // Do not retry on every frame if the network is unavailable.
          load(boss, boss.boss).catch(() => {})
        }
      }
      if (!model || !boss) return
      model.visible = time >= (boss.encounter?.hiddenUntil ?? 0)
      model.position.set(boss.x, groundAt(boss.x, boss.z, 0.3).height + lift, boss.z)
      model.rotation.y = Math.PI - boss.heading
      model.scale.setScalar(size(boss))
    },
    dispose: clear,
  }
}
