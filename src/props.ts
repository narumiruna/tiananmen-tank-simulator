import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { context2D } from "./dom"
import { coneHalfWidth, maxSpeed, type Simulation, trackOffset } from "./game"
import { pickSurface, type Surface } from "./surfaces"
import { groundAt } from "./terrain"

const baseHeight = 0.06

function coneGeometry() {
  const red = 0xe6571d
  function tint(g: T.BufferGeometry, color: number) {
    const c = new T.Color(color)
    const colors = new T.BufferAttribute(new Float32Array(g.getAttribute("position").count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b)
    return g.setAttribute("color", colors)
  }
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

// One reusable print per short length of travel, including opposite tracks on pivot turns.
function trails(scene: T.Scene) {
  const spacing = 0.21
  const lifetime = 9
  // Both tracks at top upgrade speed, including the first frame and a partial print per side.
  const travel = maxSpeed * 1.25 * (lifetime + 0.1)
  const count = 2 * (Math.ceil(travel / spacing) + 1)
  const canvas = document.createElement("canvas")
  canvas.width = 96
  canvas.height = 32
  const ctx = context2D(canvas)
  ctx.fillStyle = "#302c24"
  ctx.fillRect(4, 2, 88, 5)
  ctx.fillRect(9, 8, 78, 18)
  ctx.clearRect(18, 7, 8, 20)
  ctx.clearRect(70, 7, 8, 20)
  for (let i = 0; i < 800; i++) ctx.clearRect(Math.random() * 96, Math.random() * 32, 2, 2)
  const geometry = new T.PlaneGeometry(0.695, 0.215).rotateX(-Math.PI / 2)
  const birth = new T.InstancedBufferAttribute(new Float32Array(count), 1)
  geometry.setAttribute("birth", birth)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { stamp: { value: new T.CanvasTexture(canvas) }, now: { value: 0 } },
    vertexShader: `attribute float birth;
    uniform float now;
    varying vec2 st;
    varying float alpha;
    void main(){
      st=uv;
      alpha=.57*(1.-smoothstep(5.,${lifetime.toFixed(1)},now-birth));
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
    fragmentShader: `uniform sampler2D stamp;
    varying vec2 st;
    varying float alpha;
    void main(){gl_FragColor=vec4(.16,.13,.09,alpha*texture2D(stamp,st).a);}`,
  })
  const mesh = new T.InstancedMesh(geometry, material, count)
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  const stamp = new T.Object3D()
  const last = [0, 0]
  let cursor = 0
  return {
    reset() {
      mesh.count = cursor = 0
      last.fill(0)
    },
    update(car: Simulation, time: number) {
      for (const [i, delta] of [car.left - last[0], car.right - last[1]].entries()) {
        const offset = (i === 0 ? -1 : 1) * trackOffset
        const c = Math.cos(car.heading)
        const s = Math.sin(car.heading)
        for (let d = Math.abs(delta) - spacing; d >= 0; d -= spacing) {
          const rear = (2.2 + d) * Math.sign(delta)
          const x = car.x + offset * c - rear * s
          const z = car.z + offset * s + rear * c
          const ground = groundAt(x, z, 0.105)
          stamp.position.set(x, ground.height + 0.012, z)
          stamp.rotation.set(ground.tilt, -car.heading, 0, "XYZ")
          stamp.updateMatrix()
          mesh.setMatrixAt(cursor, stamp.matrix)
          birth.setX(cursor, time)
          mesh.instanceMatrix.addUpdateRange(cursor * 16, 16)
          birth.addUpdateRange(cursor, 1)
          mesh.instanceMatrix.needsUpdate = true
          birth.needsUpdate = true
          cursor = (cursor + 1) % count
          mesh.count = Math.min(count, mesh.count + 1)
          last[i] += spacing * Math.sign(delta)
        }
      }
      material.uniforms.now.value = time
    },
  }
}

export function createProps(scene: T.Scene, car: Simulation, wood: T.Texture) {
  wood.colorSpace = T.SRGBColorSpace
  wood.anisotropy = 4
  const pieces = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ map: wood, roughness: 0.94 }),
    car.props.length * 40,
  )
  const cones = new T.InstancedMesh(
    coneGeometry(),
    new T.MeshStandardMaterial({ vertexColors: true }),
    car.props.length,
  )
  for (const mesh of [pieces, cones]) {
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const tracks = trails(scene)
  const cloud = document.createElement("canvas")
  cloud.width = cloud.height = 64
  const ctx = context2D(cloud)
  const haze = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  haze.addColorStop(0, "#c7ac82")
  haze.addColorStop(1, "#c7ac8200")
  ctx.fillStyle = haze
  ctx.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(cloud)
  map.colorSpace = T.SRGBColorSpace
  const dust = Array.from({ length: 6 }, () => {
    const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false }))
    sprite.visible = false
    scene.add(sprite)
    return sprite
  })
  let puff = 0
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
    ) {
      plank.position.set(x, y, z)
      plank.rotation.z = tilt
      plank.scale.set(width, height, depth)
      plank.updateMatrix()
      rest.push(new T.Matrix4().multiplyMatrices(base.matrix, plank.matrix))
    }
    if (prop.practiceShed) {
      // An intentionally fictional wooden stage prop, not one of the modeled landmarks.
      for (const sign of [-1, 1]) {
        for (let j = 0; j < 6; j++) {
          board(0, 0.19 + j * 0.38, sign * 0.98, 3.35, 0.365, 0.12)
          board(sign * 1.61, 0.19 + j * 0.38, 0, 0.12, 0.365, 1.92)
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
      for (let j = 0; j < 5; j++) board(0, 1.091, -0.43 + j * 0.214, 1.07, 0.062, 0.208)
    }
    return { start, end: rest.length, angle: base.rotation.y }
  })
  pieces.count = rest.length
  cones.count = 0
  const fallen = car.props.map(() => ({ time: -1, heading: 0, side: 1 }))
  const pose = new T.Object3D()
  const landing = new T.Quaternion()
  const spin = new T.Euler(0, 0, 0, "YXZ")
  const shade = new T.Color()
  function reset() {
    tracks.reset()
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
    rest.forEach((mat, i) => {
      pieces.setMatrixAt(i, mat)
      pieces.setColorAt(i, shade.setScalar(0.81 + 0.19 * Math.sin(i * 23)))
    })
    pieces.instanceMatrix.needsUpdate = cones.instanceMatrix.needsUpdate = true
  }
  reset()
  return {
    reset,
    pick(camera: T.Camera, scenery: T.Group): Surface | undefined {
      const hit = pickSurface(camera, [scenery, pieces, cones])
      if (!hit) return
      const { object, instanceId: id } = hit
      let kind: Surface["kind"] = "masonry"
      if (object instanceof T.Sprite) kind = "foliage"
      else if (object.userData.pavement) kind = "pavement"
      let index = -1
      if (id !== undefined && (object === pieces || object === cones)) {
        kind = object === pieces ? "wood" : "plastic"
        index = starts.findIndex(({ start, end }, i) =>
          car.props[i].kind === "crate"
            ? object === pieces && id >= start && id < end
            : object === cones && id === start,
        )
      }
      return { ...hit, index, kind }
    },
    crush(index: number, showDust: boolean) {
      const prop = car.props[index]
      // Include rotation: during a pivot, points on opposite tracks move in opposite directions.
      const dx = prop.x - car.x
      const dz = prop.z - car.z
      const vx = car.speed * Math.sin(car.heading) - car.turnRate * dz
      const vz = -car.speed * Math.cos(car.heading) + car.turnRate * dx
      const heading = vx || vz ? Math.atan2(vx, -vz) : car.heading
      if (showDust) {
        const sprite = dust[puff++ % dust.length]
        sprite.position.set(prop.x, 0.24, prop.z)
        sprite.scale.setScalar(0.9)
        sprite.material.opacity = prop.kind === "crate" ? 0.68 : 0.24
        sprite.visible = true
      }
      fallen[index] = {
        time: 0,
        heading,
        side: Math.sign(dx * Math.cos(heading) + dz * Math.sin(heading)),
      }
    },
    update(dt: number, time: number, reduced = false) {
      tracks.update(car, time)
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
        if (hit.time < 0 || hit.time >= 1) return
        hit.time = reduced ? 1 : hit.time + dt
        const { x, z, kind } = car.props[i]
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
            pieces.setMatrixAt(j, pose.matrix)
          }
          pieces.instanceMatrix.needsUpdate = true
        }
      })
    },
  }
}
