import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { groundAt } from "../terrain"
import { mutate } from "./boss-mutations"
import { castingGrain, sculpt, weather } from "./boss-sculpt"
import { isMajor, type Major } from "./enemies"
import { enemyPose, size } from "./figures"
import type { Enemy, Stance } from "./run"

// The GLBs contain untextured, decorative PBR meshes. Keep these and the
// grafts out of the pick batches, even while the live body changes pose.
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

function mountGraft(model: T.Group, id: Major) {
  const grain = castingGrain()
  const rig = new T.Group()
  const salvage = new T.Group()
  salvage.add(...model.children)
  const signals: T.MeshStandardMaterial[] = []
  salvage.traverse((node) => {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return
    const material = node.material
    const { h, s, l } = material.color.getHSL({ h: 0, s: 0, l: 0 }, T.SRGBColorSpace)
    material.color.setHSL(h, 0.38 * s, 0.14 + 0.45 * l, T.SRGBColorSpace)
    weather(node.geometry, material.color.getHex())
    material.color.set(0xffffff)
    material.vertexColors = true
    material.map = material.bumpMap = grain
    material.bumpScale = 0.004
    material.metalness = 0.34
    material.roughness = 0.57
    if (material.emissive.getHex()) {
      material.emissiveIntensity = 0.08
      signals.push(material)
    }
    node.castShadow = node.receiveShadow = true
  })
  // Seat the original emblems in the spine, under the new growth, instead
  // of letting the old oversized packs float behind the narrower bodies.
  const scale = id === "phantom" || id === "exemplar" ? 0.35 : id === "driller" ? 0.66 : 0.49
  salvage.scale.setScalar(scale)
  salvage.position.set(id === "driller" ? -0.17 : 0, 1.44 - 1.69 * scale, -0.045)
  salvage.rotation.z = id === "driller" ? -0.19 : 0.055
  const parts = sculpt()
  mutate(id, parts)
  const skin = parts.mount(rig, grain)
  rig.add(salvage)
  const shoulder = new T.Group()
  shoulder.name = "Shoulder graft"
  rig.position.y = -1.51
  shoulder.add(rig)
  model.add(shoulder)

  return {
    model,
    pose(boss: Enemy, time: number, offset: number, stance: Stance | undefined, still: boolean) {
      const pose = enemyPose(boss, time, offset, stance, still)
      // Match the collar's translation, then let the load lag the arm swing.
      shoulder.position.set(0.67 * pose.sway, pose.shoulder, pose.shoulderZ - 0.185)
      shoulder.rotation.z = 0.65 * pose.sideLean - (id === "driller" ? 0.059 : 0.025) * pose.step
      shoulder.rotation.y = 0.105 * pose.step
      const stage = boss.encounter?.phase ?? 1
      if (id === "duality" && skin) {
        skin.color.setScalar(stage === 1 ? 0.32 : 1.42)
        skin.emissive.setHex(stage === 1 ? 0x000000 : 0x525457)
      }
      if (id === "redSun" || id === "emperor") {
        for (const material of signals) material.emissiveIntensity = 0.08 + 0.14 * (stage - 1)
        if (skin) {
          skin.emissive.setHex(id === "redSun" ? 0xb12b12 : 0xd2782b)
          skin.emissiveIntensity = 0.16 * (stage - 1)
        }
      }
    },
    dispose() {
      grain.dispose()
      release(model)
    },
  }
}

export function createBossProps(root: T.Group) {
  const loader = new GLTFLoader()
  let owner: Enemy | undefined
  let current: ReturnType<typeof mountGraft> | undefined
  let generation = 0
  function clear() {
    generation++
    owner = undefined
    current?.dispose()
    current = undefined
  }

  async function load(id: Major, request: number) {
    const url = `${import.meta.env.BASE_URL}models/bosses/${id}.glb`
    const asset = await loader.loadAsync(url)
    if (request !== generation) {
      release(asset.scene)
      return
    }
    current = mountGraft(asset.scene, id)
    current.model.visible = false
    root.add(current.model)
  }

  return {
    update(
      boss: Enemy | undefined,
      time: number,
      lift: number,
      offset = 0,
      stance?: Stance,
      reduced = false,
    ) {
      if (owner !== boss) {
        clear()
        if (boss && isMajor(boss.boss)) {
          owner = boss
          // Do not retry on every frame if the network is unavailable.
          load(boss.boss, generation).catch(() => {})
        }
      }
      if (!current || !boss) return
      const { model } = current
      model.visible = time >= (boss.encounter?.hiddenUntil ?? 0)
      model.position.set(boss.x, groundAt(boss.x, boss.z, 0.3).height + lift, boss.z)
      model.rotation.y = Math.PI - boss.heading
      model.scale.setScalar(size(boss))
      current.pose(boss, time, offset, stance, reduced)
    },
    dispose: clear,
  }
}
