import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import type { Simulation } from "./game"
import { alongZ, panels, type Rail, railings } from "./railings"
import { deckHeight, monumentSteps, terraceHeight } from "./terrain"
import { tint } from "./tint"

// Each panel has its own post. Adjacent sections stay in place when it falls.
function panelGeometry(kind: Rail["kind"]) {
  const parts: T.BufferGeometry[] = []
  const { length, depth } = panels[kind]
  function part(shape: T.BufferGeometry, x: number, y: number, color: number) {
    parts.push(tint(shape.translate(x, y, 0), color))
  }
  function bar(y: number, height: number, width: number, color: number) {
    part(new T.BoxGeometry(length, height, width), 0, y, color)
  }
  const post = -length / 2
  if (kind === "avenue") {
    for (const y of [0.21, 0.97, 1.08]) bar(y, 0.064, 0.077, 0xffe0a5)
    part(new T.BoxGeometry(depth, 1.25, depth), post, 0.625, 0xa7783b)
    for (let i = 1; i < 7; i++) {
      part(new T.BoxGeometry(0.036, 0.84, 0.036), post + i * 0.33, 0.57, 0xeadabe)
    }
  } else if (kind === "garden") {
    for (const y of [0.28, 0.76]) bar(y, 0.055, 0.055, 0xb7a17c)
    part(new T.CylinderGeometry(0.06, 0.06, 0.86, 12), post, 0.43, 0x826848)
    part(new T.SphereGeometry(0.09, 9, 6), post, 0.89, 0xe5b864)
  } else if (kind === "monument") {
    bar(0.14, 0.22, 0.24, 0xb5ab9a)
    bar(0.61, 0.54, 0.14, 0xd1c8b6)
    bar(0.98, 0.14, 0.22, 0xe4dcc4)
    part(new T.BoxGeometry(depth, 1.26, depth), post, 0.63, 0xe4dcc4)
    part(new T.CylinderGeometry(0.075, 0.17, 0.19, 6), post, 1.35, 0xeddfc9)
  } else if (kind === "bridge") {
    bar(0.12, 0.26, 0.35, 0xbab2a5)
    bar(0.51, 0.56, 0.15, 0xd8d1c1)
    bar(0.88, 0.16, 0.29, 0xeee6d5)
    part(new T.BoxGeometry(0.32, 1.24, 0.32), post, 0.57, 0xeee6d5)
    part(new T.BoxGeometry(0.39, 0.13, 0.39), post, 1.14, 0xbab2a5)
    part(new T.SphereGeometry(0.21, 9, 6), post, 1.31, 0xeee6d5)
  } else {
    bar(0.4, 0.8, depth, 0xb3a892)
  }
  return mergeGeometries(parts)
}

export function createRailMeshes(scenery: T.Group, car: Simulation) {
  const pose = new T.Object3D()
  const material = new T.MeshStandardMaterial({ vertexColors: true })
  const batches = Object.keys(panels).map((key) => {
    const sections = railings.filter((rail) => rail.kind === key)
    const mesh = new T.InstancedMesh(panelGeometry(sections[0].kind), material, sections.length)
    mesh.castShadow = mesh.receiveShadow = true
    scenery.add(mesh)
    const ages = new Float32Array(sections.length)
    function place(i: number, fall: number) {
      const rail = sections[i]
      const { x, z, kind } = rail
      const { length, depth } = panels[kind]
      const slope =
        kind === "bridge" ? (deckHeight(z + length / 2) - deckHeight(z - length / 2)) / length : 0
      const y =
        kind === "bridge"
          ? deckHeight(z)
          : kind === "monument"
            ? terraceHeight + (rail.lower ? 0 : monumentSteps.rise * monumentSteps.count)
            : 0.012
      pose.position.set(x, y + (Math.abs(Math.sin(fall)) * depth) / 2, z)
      pose.rotation.set(fall, alongZ(rail) ? -Math.PI / 2 : 0, Math.atan(slope), "YZX")
      pose.scale.set(Math.hypot(1, slope), 1, 1)
      pose.updateMatrix()
      mesh.setMatrixAt(i, pose.matrix)
      mesh.instanceMatrix.needsUpdate = true
      mesh.boundingSphere = null
    }
    return { sections, ages, place }
  })
  function reset() {
    for (const { sections, ages, place } of batches) {
      ages.fill(0)
      for (let i = 0; i < sections.length; i++) place(i, 0)
    }
  }
  reset()
  return {
    reset,
    update(dt: number, reduced: boolean) {
      if (!car.brokenRails.size) return
      for (const { sections, ages, place } of batches) {
        sections.forEach((rail, i) => {
          const direction = car.brokenRails.get(rail)
          if (!direction || ages[i] === 1) return
          ages[i] = reduced ? 1 : Math.min(1, ages[i] + dt / 0.28)
          place(i, direction * Math.PI * 0.5 * ages[i] ** 1.5)
        })
      }
    },
  }
}
