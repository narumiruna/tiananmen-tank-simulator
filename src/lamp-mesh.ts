import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { lampBaseRadius, lamps, type Simulation } from "./game"
import { tint } from "./tint"

function lampGeometry() {
  const parts: T.BufferGeometry[] = []
  const bronze = 0x544638
  const brass = 0x9c7d46
  function post(x: number, y: number, z: number, radius: number, height: number, color: number) {
    const cylinder = new T.CylinderGeometry(radius, radius, height, 12)
    parts.push(tint(cylinder.translate(x, y, z), color))
  }
  for (const [height, radius, length, color] of [
    [0.32, lampBaseRadius, 0.64, 0xc7baa6],
    [1, 0.32, 1.2, bronze],
    [6.18, 0.124, 10.08, bronze],
    [1.62, 0.35, 0.15, brass],
    [2, 0.21, 0.11, brass],
    [9.46, 0.21, 0.23, brass],
    [10.8, 0.27, 0.52, bronze],
    [11.85, 0.13, 1.92, brass],
  ])
    post(0, height, 0, radius, length, color)
  for (let i = 0; i < 9; i++) {
    const angle = (i * Math.PI) / 4
    const x = i < 8 ? Math.sin(angle) * 1.38 : 0
    const z = i < 8 ? Math.cos(angle) * 1.38 : 0
    const h = i < 8 ? 11.55 : 12.99
    if (i < 8) {
      const arm = new T.BoxGeometry(0.079, 0.113, 1.39).rotateY(angle)
      const strut = new T.BoxGeometry(0.063, 0.075, 1.67).rotateX(-0.6).rotateY(angle)
      parts.push(tint(arm.translate(x / 2, 10.94, z / 2), bronze))
      parts.push(tint(strut.translate(x / 2, 10.51, z / 2), brass))
      post(x, 11.18, z, 0.061, 0.55, bronze)
    }
    post(x, h - 0.11, z, 0.232, 0.19, brass)
    const globe = new T.SphereGeometry(1, 9, 6).scale(0.343, 0.37, 0.343)
    parts.push(tint(globe.translate(x, h + 0.21, z), 0xfff6dc))
  }
  return mergeGeometries(parts)
}

export function createLampMeshes(scenery: T.Group, car: Simulation) {
  const material = new T.MeshStandardMaterial({ vertexColors: true })
  const mesh = new T.InstancedMesh(lampGeometry(), material, lamps.length)
  mesh.castShadow = mesh.receiveShadow = true
  scenery.add(mesh)
  const ages = new Float32Array(lamps.length)
  const axis = new T.Vector3()
  const pose = new T.Matrix4()
  const crush = new T.Matrix4()
  function reset() {
    ages.fill(0)
    lamps.forEach(({ x, z }, i) => {
      mesh.setMatrixAt(i, pose.makeTranslation(x, 0, z))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.boundingSphere = null
  }
  reset()
  return {
    mesh,
    reset,
    update(dt: number, reduced: boolean) {
      let changed = false
      for (const [i, angle] of car.brokenLamps) {
        if (ages[i] === 1) continue
        ages[i] = reduced ? 1 : Math.min(1, ages[i] + dt / 0.65)
        const { x, z } = lamps[i]
        // Pivot on the base until the outer globes touch down, then flatten the wreck.
        const fall = Math.min(1, ages[i] / 0.9) ** 1.5 * (Math.PI / 2 - 0.105)
        axis.set(Math.cos(angle), 0, -Math.sin(angle))
        pose.makeRotationAxis(axis, fall).setPosition(x, lampBaseRadius * Math.sin(fall), z)
        const height = 1 - 0.8 * T.MathUtils.smoothstep(ages[i], 0.9, 1)
        pose.premultiply(crush.makeScale(1, height, 1))
        mesh.setMatrixAt(i, pose)
        changed = true
      }
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.boundingSphere = null
      }
      return changed
    },
  }
}
