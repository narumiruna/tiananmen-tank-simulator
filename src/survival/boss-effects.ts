import * as T from "three"
import { preferences } from "../preferences"
import { approachWidth, bridgeNorth, bridgeSouth, deckHeight, groundAt } from "../terrain"
import { coneHalfAngle } from "./encounters"
import { drawEnemy, type Part, size } from "./figures"
import type { Effect, Enemy, Run } from "./run"
import type { Anatomy } from "./undead-model"

export const colors: Record<Effect["kind"], number> = {
  summon: 0xb34bff,
  quake: 0xff8226,
  dash: 0xff314b,
  blast: 0xff3d1d,
  acid: 0x89e414,
  spit: 0x89e414,
  heal: 0x24ffc1,
  sacrifice: 0xd91346,
  oil: 0xff9b29,
  sonic: 0xff234c,
  rally: 0xff5645,
  illusion: 0xe286ff,
  spotlight: 0xffec88,
  barricade: 0xffae26,
  lockdown: 0xff562a,
  airstrike: 0xff6042,
  wreck: 0xff9d34,
  vanish: 0xff435e,
  clones: 0x77daff,
  leap: 0xc6ff38,
  tongue: 0xff5095,
  croak: 0x21eed8,
  switchForm: 0xbfb9ff,
  domain: 0xffb600,
  shockwave: 0xffe378,
  barrage: 0xff2230,
  frenzy: 0xff153b,
  sunfall: 0xff490e,
}

export function leapHeight(enemy: Enemy, run: Run, reduced: boolean) {
  if (reduced || enemy.boss !== "toad") return 0
  const leap = run.effects.find(
    (e) => e.kind === "leap" && e.source === enemy && e.start <= run.time && run.time < e.active,
  )
  if (!leap) return 0
  const t = (run.time - leap.start) / (leap.active - leap.start)
  return 20 * t * (1 - t)
}

// One dynamic surface for all directional attacks. Subdivide along the path
// and around the arcs so long warnings don't pass through a bridge crest.
function attackPaths(root: T.Group) {
  const capacity = 4096
  const points = new T.BufferAttribute(new Float32Array(capacity * 3), 3)
  const tints = new T.BufferAttribute(new Float32Array(capacity * 4), 4)
  const indices = new T.BufferAttribute(new Uint16Array(capacity * 3), 1)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute("position", points)
  geometry.setAttribute("color", tints)
  geometry.setIndex(indices)
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  mesh.name = "Attack paths"
  mesh.visible = false
  mesh.material.forceSinglePass = true
  mesh.frustumCulled = false
  root.add(mesh)
  const tint = new T.Color()
  let count = 0
  let used = 0
  for (const attr of [points, tints, indices]) attr.setUsage(T.DynamicDrawUsage)

  function point(x: number, z: number, alpha: number) {
    const height =
      z > bridgeNorth && z < bridgeSouth && Math.abs(x) < approachWidth / 2
        ? deckHeight(z)
        : groundAt(x, z, 0.1).height
    points.setXYZ(count, x, height + (alpha === 1 ? 0.09 : 0.06), z)
    tints.setXYZW(count++, tint.r, tint.g, tint.b, alpha)
  }

  // Pairs of vertices form a strip, either straight or curved.
  function connect() {
    indices.setXYZ(used, count - 4, count - 3, count - 2)
    indices.setXYZ(used + 3, count - 2, count - 3, count - 1)
    used += 6
  }

  function line(x: number, z: number, angle: number, length: number, width: number, alpha = 1) {
    const dx = Math.sin(angle)
    const dz = Math.cos(angle)
    const steps = Math.max(1, Math.ceil(length))
    for (let i = 0; i <= steps && count + 2 <= capacity; i++) {
      const px = x + (dx * length * i) / steps
      const pz = z + (dz * length * i) / steps
      point(px - (dz * width) / 2, pz + (dx * width) / 2, alpha)
      point(px + (dz * width) / 2, pz - (dx * width) / 2, alpha)
      if (i) connect()
    }
  }

  function arc(
    x: number,
    z: number,
    angle: number,
    half: number,
    inner: number,
    outer: number,
    alpha = 1,
  ) {
    const steps = Math.max(24, Math.ceil(2 * half * outer))
    for (let i = 0; i <= steps && count + 2 <= capacity; i++) {
      const a = angle - half + (2 * half * i) / steps
      const dx = Math.sin(a)
      const dz = Math.cos(a)
      point(x + inner * dx, z + inner * dz, alpha)
      point(x + outer * dx, z + outer * dz, alpha)
      if (i) connect()
    }
  }

  return {
    draw(e: Effect, warning: boolean, progress: number) {
      const { x, z, origin, radius, kind } = e
      const angle = Math.atan2(x - origin.x, z - origin.z)
      const length = Math.hypot(x - origin.x, z - origin.z)
      tint.setHex(colors[kind])
      if (kind === "barrage") {
        if (warning) line(origin.x, origin.z, angle, length, 0.19)
        return
      }
      const alpha = warning ? 0.32 : 0.62
      if (kind === "sonic") {
        for (let r = 0; r < radius; r++)
          arc(origin.x, origin.z, angle, coneHalfAngle, r, Math.min(radius, r + 1), alpha)
        arc(origin.x, origin.z, angle, coneHalfAngle, radius * 0.97, radius)
        for (const side of [-1, 1])
          line(origin.x, origin.z, angle + side * coneHalfAngle, radius, 0.2)
        tint.setHex(0xfff4ca)
        const reach = radius * (warning ? 1 - 0.88 * progress : 0.12 + 0.85 * progress)
        arc(origin.x, origin.z, angle, coneHalfAngle, reach * 0.94, reach)
        return
      }
      // The sweep of a disc has two semicircular end caps, not a target disc alone.
      for (let offset = -radius; offset < radius; offset++) {
        const width = Math.min(1, radius - offset)
        const center = offset + width / 2
        line(
          origin.x + Math.cos(angle) * center,
          origin.z - Math.sin(angle) * center,
          angle,
          length,
          width,
          alpha,
        )
      }
      for (const side of [-1, 1]) {
        line(
          origin.x + Math.cos(angle) * radius * side,
          origin.z - Math.sin(angle) * radius * side,
          angle,
          length,
          0.15,
        )
        const center = side === 1 ? e : origin
        const facing = side === 1 ? angle : angle + Math.PI
        for (let r = 0; r < radius; r++)
          arc(center.x, center.z, facing, Math.PI / 2, r, Math.min(radius, r + 1), alpha)
        arc(center.x, center.z, facing, Math.PI / 2, radius * 0.92, radius)
      }
      if (warning) {
        tint.setHex(0xfff4ca)
        const at = progress * length
        line(
          origin.x + Math.sin(angle) * at,
          origin.z + Math.cos(angle) * at,
          angle,
          0.2,
          radius * 2,
        )
      }
    },
    finish() {
      mesh.visible = used > 0
      geometry.setDrawRange(0, used)
      if (used) {
        for (const attr of [points, tints, indices]) {
          attr.clearUpdateRanges()
          attr.addUpdateRange(0, attr === indices ? used : count * attr.itemSize)
          attr.needsUpdate = true
        }
      }
      count = used = 0
    },
    dispose() {
      geometry.dispose()
      mesh.material.dispose()
    },
  }
}

function redSky(scene: T.Scene, root: T.Group) {
  // Tint the existing sky dome without replacing its shader or texture.
  const dome = new T.Mesh(
    new T.SphereGeometry(350, 24, 12),
    new T.MeshBasicMaterial({
      color: 0x620819,
      transparent: true,
      depthWrite: false,
      side: T.BackSide,
      fog: false,
    }),
  )
  dome.name = "Red sky"
  dome.visible = false
  dome.renderOrder = -1
  root.add(dome)
  const previous = new Map<T.Color, T.Color>()
  const crimson = new T.Color(0x941727)
  function reset() {
    dome.visible = false
    for (const [color, saved] of previous) color.copy(saved)
    previous.clear()
  }
  return {
    update(boss: Enemy | undefined, camera: T.Camera) {
      if (!boss) {
        if (dome.visible) reset()
        return
      }
      if (!dome.visible) {
        if (scene.fog) previous.set(scene.fog.color, scene.fog.color.clone())
        for (const light of scene.children) {
          if (light instanceof T.HemisphereLight) previous.set(light.color, light.color.clone())
        }
      }
      const phase = boss.encounter?.phase ?? 1
      dome.visible = true
      dome.position.copy(camera.position)
      dome.material.opacity = 0.78 + phase * 0.045
      for (const [color, saved] of previous) color.copy(saved).lerp(crimson, 0.32 + phase * 0.1)
    },
    dispose() {
      reset()
      dome.geometry.dispose()
      dome.material.dispose()
    },
  }
}

type Batch = (
  name: string,
  geometry: T.BufferGeometry,
  material: T.Material,
  capacity: number,
) => Part
type Place = (x: number, y: number, z: number, scale?: number, yaw?: number) => T.Object3D

export function createBossEffects(
  scene: T.Scene,
  root: T.Group,
  batch: Batch,
  place: Place,
  rim: Part,
) {
  const paths = attackPaths(root)
  const sky = redSky(scene, root)
  const mark = batch("Attack markers", new T.BoxGeometry(), new T.MeshBasicMaterial(), 256)
  const ember = batch(
    "Ash & sparks",
    new T.IcosahedronGeometry(0.5, 1),
    new T.MeshBasicMaterial(),
    // Up to 96 ash flakes, the corona and twelve simultaneous book impacts.
    224,
  )
  const ghost = batch(
    "Decoys",
    new T.CapsuleGeometry(0.5, 1, 3, 10).scale(1, 0.5, 1),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
    384,
  )
  const beam = batch(
    "Spotlights",
    new T.ConeGeometry(1, 1, 32),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
    12,
  )
  const barrier = batch(
    "Barricades",
    new T.CylinderGeometry(1, 1, 1, 32),
    new T.MeshBasicMaterial(),
    36,
  )
  const orb = batch(
    "Smoke & glow",
    new T.SphereGeometry(1, 16, 10),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
    24,
  )
  const direction = new T.Vector3()

  function environment(run: Run, camera: T.Camera, still: boolean) {
    const boss = run.enemies.find((enemy) => enemy.boss === "redSun")
    sky.update(boss, camera)
    if (!boss) return
    const phase = boss.encounter?.phase ?? 1
    const time = still ? 0 : run.time
    camera.getWorldDirection(direction)
    // Keep the corona behind the body, including when seen straight down.
    const { x, z } = boss
    const height = groundAt(x, z, 0.3).height
    const radius = 3.5 + phase * 0.58
    const sun = place(
      x + direction.x * 5,
      height + 7 + direction.y * 6,
      z + direction.z * 5,
      radius,
    )
    sun.quaternion.copy(camera.quaternion)
    sun.rotateX(Math.PI / 2)
    sun.updateMatrix()
    ember(0xff2414, 0, 0, 0, 2, 0.25, 2)
    rim(0xffb133, 0, 0, 0, 1.04, 1, 1.04)
    rim(0xf53512, 0, 0, 0, 1.18, 1, 1.18)
    // Scatter about the view center, not the camera high above the plaza.
    const reach = Math.min(100, camera.position.y / Math.max(0.05, -direction.y))
    place(camera.position.x + direction.x * reach, 0, camera.position.z + direction.z * reach)
    const flakes = preferences.shared.effectQuality === "low" ? 32 : 96
    for (let i = 0; i < flakes; i++) {
      const drift = (i * 7.21 + time * 1.6) % 14
      const hot = i % 4 === 0
      ember(
        hot ? 0xff8118 : 0x634449,
        Math.sin(i * 123) * 25 + drift * 0.4,
        14 - drift,
        Math.cos(i * 65) * 25,
        0.1,
        hot ? 0.22 : 0.12,
        0.1,
      )
    }
  }

  function actor(enemy: Enemy, now: number, still: boolean) {
    const state = enemy.encounter
    if ((enemy.buffUntil ?? 0) > now) {
      rim(0xff1a38, 0, 0.05, 0, 0.95, 1, 0.95)
      rim(0xff3445, 0, 1.22, 0, 0.89, 1, 0.89)
    }
    if (!state) return
    if (enemy.boss === "duality")
      rim(state.phase === 1 ? 0x161326 : 0xfff9dc, 0, 0.05, 0, 1.32, 1, 1.32)
    if (state.transitionUntil <= now) return
    const color = enemy.boss === "redSun" ? 0xff3a17 : 0xffc232
    const t = still ? 0.5 : 1 - T.MathUtils.clamp((state.transitionUntil - now) / 1.6, 0, 1)
    const reach = 1.5 + 2 * t
    if (!still) orb(0xfff8bd, 0, 1.3, 0, 1.6 - t, 1.8 - t, 1.6 - t)
    rim(color, 0, 0.09, 0, reach, 1, reach)
    rim(0xfff6be, 0, 0.11, 0, reach - 0.23, 1, reach - 0.23)
    rim(0xfffcdd, 0, 0.2 + t * 2.6, 0, 1.52, 1, 1.52)
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6
      const h = (i % 2 ? 1.7 : 3.6) * (1 - t * 0.75)
      mark(
        i % 2 ? color : 0xfff6be,
        Math.sin(angle) * 1.5,
        h / 2,
        Math.cos(angle) * 1.5,
        0.12,
        h,
        0.12,
      )
    }
  }

  function draw(e: Effect, warning: boolean, progress: number, radius: number, still: boolean) {
    const { kind, x, z, origin, source } = e
    const color = colors[kind]
    const y = groundAt(x, z, 0.3).height
    const t = still ? 0.5 : progress
    const dx = x - origin.x
    const dz = z - origin.z
    const yaw = Math.atan2(dx, dz)
    if (kind === "sonic" || kind === "dash" || kind === "tongue" || kind === "barrage")
      paths.draw(e, warning, warning ? progress : t)
    if (kind === "sonic") return
    if (kind === "dash" || kind === "tongue") {
      const length = Math.hypot(dx, dz)
      for (let i = 1; i <= 4; i++) {
        const px = origin.x + (dx * i) / 5
        const pz = origin.z + (dz * i) / 5
        place(
          px,
          groundAt(px, pz, 0.4).height + 0.16,
          pz,
          Math.min(1, radius / 1.2, length / 8),
          yaw,
        )
        for (const side of [-1, 1])
          mark(0xfff2c9, side * 0.53, 0, 0, 1.44, 0.21, 0.074, Math.PI / 2, -side * 0.69)
      }
      if (kind === "tongue" && !warning) {
        const start = groundAt(origin.x, origin.z, 0.3).height + 1.8 * size(source)
        const rise = start - (y + 1)
        place(x - dx / 2, start - rise / 2, z - dz / 2, 1, yaw)
        mark(color, 0, 0, 0, 0.43, 0.35, Math.hypot(length, rise), Math.atan2(rise, length))
        ember(0xff92a2, 0, -rise / 2, length / 2, 1.1, 1, 1.3)
      }
      return
    }
    place(x, y, z)
    if (kind === "illusion" || kind === "clones") {
      if (warning) return
      place(x, y, z, size(source), Math.PI - source.heading)
      // Echo the visible joint pose, not the larger combat boxes. The torso
      // pivots at the hip; hands and heads use model scale, not dimensions.
      const silhouette: Anatomy = (shape, _, x, y, z, w, h, d, pitch = 0, roll = 0) => {
        if (shape === source.kind) {
          const dy = Math.cos(pitch) * h * 0.5
          const dz = Math.sin(pitch) * h * 0.5
          ghost(color, x, y + dy, z + dz, w, h * 1.37, d, pitch, roll)
          ghost(color, x, y + dy * 1.88, z + dz * 1.88, w * 1.28, 0.17, d, pitch, roll)
        } else if (shape === "face") {
          ghost(color, x, y, z, w * 0.245, h * 0.336, d * 0.282, pitch, roll)
        } else if (shape === "left" || shape === "right") {
          ghost(color, x, y - h * 0.054, z + d * 0.045, w * 0.142, h * 0.235, d * 0.1, pitch, roll)
        } else if (shape === "boot") {
          ghost(color, x, y + 0.092, z, w, 0.19, d, pitch, roll)
        } else if (!shape.endsWith("Cap")) {
          ghost(color, x, y, z, w, h, d, pitch, roll)
        }
      }
      const skip = () => {}
      drawEnemy(source, e.active, 0, skip, skip, skip, skip, 0, undefined, true, silhouette)
    } else if (kind === "spotlight") {
      beam(warning ? color : 0xff9f33, 0, 7, 0, radius, 14, radius)
      ember(0xffed96, 0, 14, 0, 1, 1, 1)
    } else if (kind === "barricade") {
      if (warning) {
        for (let i = -1; i <= 1; i++) mark(color, i * 1.3, 0.12, 0, 0.55, 0.08, 3.6)
        return
      }
      barrier(0x263044, 0, 1, 0, radius, 2, radius)
      for (const h of [0.42, 1.6]) barrier(color, 0, h, 0, radius + 0.02, 0.35, radius + 0.02)
      mark(color, 0, 2.02, 0, radius * 1.8, 0.05, 0.45)
    } else if (kind === "barrage" && warning) {
      const start = groundAt(origin.x, origin.z, 0.3).height + size(source) * 1.7
      place(
        origin.x + dx * progress,
        T.MathUtils.lerp(start, y + 0.2, progress),
        origin.z + dz * progress,
        1,
        yaw,
      )
      mark(0xffd98e, 0, 0, 0, 0.88, 0.26, 1.25)
      for (const side of [-1, 1]) mark(0xe0061b, 0, side * 0.16, 0, 1, 0.09, 1.36)
      mark(0xffcb45, 0, 0.21, -0.25, 0.65, 0.02, 0.12)
    } else if (kind === "airstrike" || kind === "wreck") {
      if (warning) {
        place(x, y + 0.11, z, radius / 5, yaw)
        mark(0x351e25, 0, 0, 0, 0.96, 0.04, 7)
        mark(0x351e25, 0, 0, 0.6, 8, 0.05, 1.32)
        mark(0x351e25, 0, 0, -2.5, 3, 0.05, 0.8)
      }
      place(x, y + (warning ? 1 + 19 * (1 - t) : 0.7), z, 1, yaw)
      if (kind === "wreck") {
        mark(0x362c37, 0, 0, 0, 5, 0.84, 2.1, 0.4, -0.3)
        mark(0xff4b14, 0, 0, 0, 1.7, 1.7, 3, 0.4)
        for (let i = -1; i <= 1; i++) ember(0xff9225, 1.6 * i, 1.2 - i * 0.4, 0, 1, 2.4, 1)
      } else if (warning) ember(0xffc942, 0, 0, 0, 0.95, 2.6, 0.95)
      if (!warning) {
        const burst = radius * (0.3 + 0.7 * Math.sin(t * Math.PI))
        orb(0xff700c, 0, 0, 0, burst, burst * 1.3, burst)
        orb(0xffe862, 0, 0, 0, burst * 0.7, burst * 0.9, burst * 0.7)
      }
    } else if (kind === "sunfall") {
      const r = radius * (warning ? 0.56 : 0.72)
      const lift = warning ? radius * (0.6 + 0.8 * (1 - t)) : 0.8
      // The player can be directly under the sun in overhead mode.
      orb(0xff3210, 0, lift, 0, r, r, r)
      rim(0xffbd32, 0, lift, 0, r * 1.2, 1, r * 1.2)
    } else if (kind === "croak") {
      const reach = radius * (warning ? 0.65 : 0.45 + t * 0.55)
      rim(color, 0, 0.81, 0, reach, 1, reach)
      rim(0x9bfffc, 0, 1.3, 0, reach * 0.72, 1, reach * 0.72)
    } else {
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4
        const at = radius * (kind === "domain" || kind === "lockdown" ? 0.96 : 0.68)
        const px = x + Math.sin(angle) * at
        const pz = z + Math.cos(angle) * at
        place(px, groundAt(px, pz, 0.3).height, pz, 1, angle)
        if (kind === "heal") {
          mark(color, 0, 0.7 + t, 0, 1, 0.35, 0.35)
          mark(color, 0, 0.7 + t, 0, 0.35, 1, 0.35)
          mark(color, 0, 0.7 + t, 0, 0.35, 0.35, 1)
        } else if (kind === "switchForm") {
          const black = warning ? source.encounter?.phase === 2 : source.encounter?.phase === 1
          const smoke = black ? 0x20172d : 0xfffafa
          orb(smoke, 0, 0.6 + t, 0, 2.1, 1.4, 1.8)
          orb(smoke, 0.8, 1.8 + t * 2, -0.7, 1.5, 1.8, 1.5)
        } else if (kind === "leap" && warning) {
          mark(color, 0, 0.15, 0, 0.34, 0.2, 2.1)
          mark(color, 0, 0.16, -1, 1.1, 0.2, 0.28)
        } else if (kind === "shockwave") {
          const height = warning ? 0.55 : 4.5 * (1 - t)
          mark(color, 0, height / 2, 0, 0.5, height, 0.55, 0.38)
        } else if (kind === "vanish") {
          mark(color, 0, 0.8 + t * 2, 0, 0.85, 1.2, 0.11, 0.65, angle)
        } else if (kind === "domain" || kind === "lockdown") {
          mark(color, 0, 0.5, 0, 0.19, 1, 0.19)
          mark(color, 0, 1, 0, 1.6, 0.2, 0.2)
        } else if (kind === "oil") {
          const h = warning ? 0.3 : 0.9 + Math.sin(t * Math.PI + i) * 0.6
          ember(0x231735, 0, h, 0, 1.1, h * 2, 1.1)
        } else if (kind === "rally" || kind === "frenzy" || kind === "sacrifice") {
          const h = kind === "frenzy" ? 3 : 1.6
          if (kind === "sacrifice") ember(color, 0, 1 + t, 0, 0.8, 1.6, 0.8)
          else
            for (const side of [-1, 1])
              mark(color, side * 0.32, h * t + 0.6, 0, 0.35, 1.2, 0.35, 0, side * 0.6)
        } else if (!warning) {
          ember(color, 0, 0.3 + Math.sin(t * Math.PI), 0, 0.62, 1.18, 0.62)
        }
      }
    }
  }
  return {
    environment,
    actor,
    draw,
    finish: paths.finish,
    dispose() {
      paths.dispose()
      sky.dispose()
    },
  }
}
