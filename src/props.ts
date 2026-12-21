import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { isBus, rigidProp } from "./camp-layout"
import { createCamp } from "./camp-mesh"
import { crateBoards } from "./crate"
import { context2D } from "./dom"
import { coneHalfWidth, contactHeading, type Simulation, shedWalls } from "./game"
import { type Aim, pickSurface, type Surface } from "./surfaces"
import { tint } from "./tint"
import { trails } from "./trails"

const baseHeight = 0.06

function coneGeometry() {
  const red = 0xe6571d
  const width = 2 * coneHalfWidth
  const parts = [
    tint(new T.BoxGeometry(width, baseHeight, width).translate(0, baseHeight / 2, 0), 0x393937),
  ]
  const levels = [0.055, 0.31, 0.425, 0.527, 0.632, 0.745]
  const radius = (h: number) => 0.204 - 0.21 * h
  for (let i = 1; i < levels.length; i++) {
    const a = levels[i - 1]
    const b = levels[i]
    parts.push(
      tint(
        new T.CylinderGeometry(radius(b), radius(a), b - a, 20).translate(0, (a + b) / 2, 0),
        i % 2 ? red : 0xf6f3e4,
      ),
    )
  }
  return mergeGeometries(parts)
}

export function createProps(scene: T.Scene, car: Simulation, wood: T.Texture, cloth?: T.Texture) {
  const camp = car.props.some((p) => p.kind !== "crate" && p.kind !== "cone")
    ? createCamp(car.props, cloth)
    : undefined
  if (camp) scene.add(camp.mesh, camp.shade, camp.coaches)
  wood.colorSpace = T.SRGBColorSpace
  wood.anisotropy = 4
  const cones = new T.InstancedMesh(
    coneGeometry(),
    new T.MeshStandardMaterial({ vertexColors: true }),
    car.props.filter((p) => p.kind === "cone").length,
  )
  const tracks = trails(scene)
  const cloud = document.createElement("canvas")
  cloud.width = cloud.height = 64
  const ctx = context2D(cloud)
  for (let i = 0; i < 20; i++) {
    const x = 32 + Math.cos(i * 2.4) * i
    const y = 32 + Math.sin(i * 2.4) * i
    const haze = ctx.createRadialGradient(x, y, 0, x, y, 16 - (i % 6))
    haze.addColorStop(0, "#d6be9999")
    haze.addColorStop(1, "#d6be9900")
    ctx.fillStyle = haze
    ctx.fillRect(0, 0, 64, 64)
  }
  const map = new T.CanvasTexture(cloud)
  map.colorSpace = T.SRGBColorSpace
  const dust = Array.from({ length: 6 }, () => {
    const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false }))
    sprite.visible = false
    scene.add(sprite)
    return sprite
  })
  let cursor = 0
  function puff(x: number, y: number, z: number, opacity: number) {
    const sprite = dust[cursor++ % dust.length]
    sprite.position.set(x, y, z)
    sprite.scale.setScalar(0.9)
    sprite.material.opacity = opacity
    sprite.visible = true
  }
  const plank = new T.Object3D()
  const base = new T.Object3D()
  const rest: T.Matrix4[] = []
  const starts = car.props.map((prop) => {
    base.position.set(prop.x, 0, prop.z)
    base.rotation.y = prop.angle ?? 0
    base.updateMatrix()
    const start = rest.length
    function board(
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      depth: number,
      tilt = 0,
      flat = false,
    ) {
      plank.position.set(x, y, z)
      plank.rotation.set(flat ? -Math.PI / 2 : 0, 0, tilt)
      plank.scale.set(width, height, depth)
      plank.updateMatrix()
      rest.push(new T.Matrix4().multiplyMatrices(base.matrix, plank.matrix))
    }
    if (prop.practiceShed) {
      // An intentionally fictional wooden stage prop, not one of the modeled landmarks.
      const thickness = 0.12
      const wallZ = (shedWalls.depth - thickness) / 2
      for (const sign of [-1, 1]) {
        for (let j = 0; j < 6; j++) {
          board(0, 0.19 + j * 0.38, sign * wallZ, shedWalls.width, 0.365, thickness)
          board(sign * 1.61, 0.19 + j * 0.38, 0, thickness, 0.365, 1.92)
        }
        board(sign * 1.49, 1.12, 1.06, 0.16, 2.24, 0.15)
      }
      for (let j = 0; j < 10; j++) board(-1.62 + j * 0.36, 2.28, 0, 0.35, 0.16, 2.28)
    } else if (prop.kind === "crate") {
      for (let side = 0; side < 4; side++) {
        base.rotation.y += Math.PI / 2
        base.updateMatrix()
        for (let j = 0; j < 5; j++) board(0, 0.111 + j * 0.219, 0.515, 1.043, 0.212, 0.05)
        for (const sign of [-1, 1]) board(0, 0.55 + sign * 0.479, 0.57, 1.14, 0.115, 0.07)
        board(0, 0.55, 0.57, 1.28, 0.114, 0.066, side % 2 ? 0.63 : -0.63)
      }
      for (let j = 0; j < 5; j++) board(0, 1.091, -0.43 + j * 0.214, 1.07, 0.208, 0.062, 0, true)
    }
    return { start, end: rest.length, angle: base.rotation.y }
  })
  const boards = crateBoards(wood, rest)
  const pieces = boards.mesh
  for (const mesh of [pieces, cones]) {
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const fallen = car.props.map(() => ({ time: -1, heading: 0, side: 1, split: false }))
  const pose = new T.Object3D()
  const landing = new T.Quaternion()
  const spin = new T.Euler(0, 0, 0, "YXZ")
  function reset() {
    camp?.reset()
    tracks.reset()
    cursor = 0
    for (const sprite of dust) sprite.visible = false
    cones.count = 0
    car.props.forEach((prop, i) => {
      fallen[i].time = -1
      if (prop.kind === "cone") {
        starts[i].start = cones.count++
        pose.position.set(prop.x, 0, prop.z)
        pose.rotation.set(0, starts[i].angle, 0)
        pose.scale.setScalar(1)
        pose.updateMatrix()
        cones.setMatrixAt(starts[i].start, pose.matrix)
      }
    })
    rest.forEach(boards.join)
    pieces.instanceMatrix.needsUpdate = cones.instanceMatrix.needsUpdate = true
  }
  reset()
  return {
    reset,
    mud: tracks.mud,
    puff,
    cutaway(camera: T.Camera) {
      camp?.cutaway(car, camera, car.props)
    },
    pick(camera: T.Camera, scenery: T.Group, aim?: Aim): Surface | undefined {
      const surfaces: T.Object3D[] = [scenery, pieces, cones]
      if (camp) surfaces.push(camp.mesh, camp.coaches)
      const hit = pickSurface(camera, surfaces, aim)
      if (!hit) return
      const { object, instanceId: id } = hit
      let kind: Surface["kind"] = "masonry"
      if (object instanceof T.Sprite || object.userData.flowers) kind = "foliage"
      else if (object.userData.pavement) kind = "pavement"
      let index = object.userData.propIndex ?? -1
      if (id !== undefined && camp && object === camp.mesh) {
        index = camp.indices[id]
        const prop = car.props[index]
        if (prop.kind !== "crate" && prop.kind !== "cone" && !rigidProp(prop.kind)) kind = "foliage"
      } else if (id !== undefined && (object === pieces || object === cones)) {
        kind = object === pieces ? "wood" : "plastic"
        index = starts.findIndex(({ start, end }, i) =>
          car.props[i].kind === "crate"
            ? object === pieces && id >= start * 2 && id < end * 2
            : car.props[i].kind === "cone" && object === cones && id === start,
        )
      }
      return { ...hit, index, kind }
    },
    crush(index: number, driving = false) {
      const prop = car.props[index]
      const heading = contactHeading(car, prop)
      const c = Math.cos(heading)
      const s = Math.sin(heading)
      const split = driving && prop.kind === "crate" && !prop.practiceShed
      if (split) puff(prop.x - 0.4 * s, 0.24, prop.z + 0.4 * c, 0.46)
      else if (driving && prop.dent) {
        const { x, z, depth } = prop.dent
        const a = prop.angle ?? 0
        puff(
          prop.x + x * Math.cos(a) + z * Math.sin(a),
          0.32,
          prop.z - x * Math.sin(a) + z * Math.cos(a),
          depth * 0.62,
        )
      } else if (driving && prop.kind !== "leaflets") {
        const heavy = prop.kind === "goddess"
        puff(prop.x, 0.24, prop.z, heavy ? 0.55 : 0.24)
        if (heavy)
          for (const side of [-1, 1]) puff(prop.x + side * c, 0.42, prop.z + side * s, 0.36)
      }
      fallen[index] = {
        time: 0,
        heading,
        side: Math.sign((prop.x - car.x) * c + (prop.z - car.z) * s),
        split,
      }
    },
    update(dt: number, time: number, reduced = false) {
      tracks.update(car, time)
      if (camp) camp.wind.value = reduced ? 0 : time
      for (const sprite of dust) {
        if (!sprite.visible) continue
        if (reduced) {
          sprite.visible = false
          continue
        }
        sprite.scale.addScalar(dt * 4)
        sprite.position.y += dt * 0.48
        sprite.material.opacity *= Math.exp(-dt * 3.8)
        sprite.visible = sprite.material.opacity > 0.015
      }
      fallen.forEach((hit, i) => {
        if (hit.time < 0 || (!dt && !reduced)) return
        const { x, z, kind } = car.props[i]
        if (hit.time >= 1 && !car.props[i].pushing) return
        hit.time = reduced ? 1 : hit.time + dt
        if (isBus(kind)) {
          camp?.updateBus(i, car.props[i], hit.time)
          return
        }
        const { start, end } = starts[i]
        if (kind === "cone") {
          const t = Math.min(1, hit.time * 3)
          pose.rotation.set(
            -1.64 * Math.sin(t * 1.9),
            -hit.heading + hit.side * 0.55 * t,
            0.27 * t,
            "YXZ",
          )
          pose.scale.set(1, 1 - 0.23 * t, 1 - 0.53 * t)
          pose.position.set(
            x + 0.6 * t * Math.sin(hit.heading),
            0,
            z - 0.6 * t * Math.cos(hit.heading),
          )
          pose.updateMatrix()
          // The cone pivots on the lowest corner of its base, not the center.
          const m = pose.matrix.elements
          m[13] = coneHalfWidth * (Math.abs(m[1]) + Math.abs(m[9])) - Math.min(0, baseHeight * m[5])
          cones.setMatrixAt(start, pose.matrix)
          cones.instanceMatrix.needsUpdate = true
        } else if (kind !== "crate") {
          camp?.press(i, hit.heading, hit.time)
        } else if (hit.split) {
          boards.press(starts[i], car.props[i], hit)
        } else {
          for (let j = start; j < end; j++) {
            rest[j].decompose(pose.position, pose.quaternion, pose.scale)
            const t = Math.min(1, hit.time * (1.4 + 0.38 * Math.cos(j * 78)))
            const d = 1 - (1 - t) ** 3
            const side = (0.72 + Math.sin(j * 54)) * hit.side
            const ahead = 0.69 + Math.sin(j * 110)
            pose.position.x += d * (Math.cos(hit.heading) * side + Math.sin(hit.heading) * ahead)
            pose.position.z += d * (Math.sin(hit.heading) * side - Math.cos(hit.heading) * ahead)
            pose.position.y =
              pose.position.y * (1 - t * t) + Math.sin(t * Math.PI) * (0.11 + 0.12 * Math.cos(j))
            spin.set(-Math.PI / 2 + 0.035 * Math.sin(j), starts[i].angle + j * 1.18, 0)
            pose.quaternion.slerp(landing.setFromEuler(spin), d)
            pose.scale.x *= 1 - 0.47 * d
            pose.scale.z = Math.min(pose.scale.z, 0.096)
            pose.updateMatrix()
            // Project the rotated unit box onto the vertical axis to keep every corner above ground.
            const m = pose.matrix.elements
            m[13] = Math.max(m[13], (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9])) / 2)
            boards.join(pose.matrix, j)
          }
          pieces.instanceMatrix.needsUpdate = true
        }
      })
    },
  }
}
