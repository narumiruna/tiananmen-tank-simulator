import * as T from "three"
import type { GameCamera } from "../camera"
import { preferences } from "../preferences"
import type { Contact } from "../pulse"
import { pickSurface, type Surface } from "../surfaces"
import { approachWidth, bridgeNorth, bridgeSouth, deckHeight, groundAt } from "../terrain"
import { colors, createBossEffects, leapHeight } from "./boss-effects"
import { createBossProps } from "./boss-props"
import { effectRadius } from "./encounters"
import { drawEnemy, type Part, reducedStrike, size, spitMouth } from "./figures"
import { rules, value } from "./rules"
import { burstDuration, type Effect, type Enemy, type Hit, type Run } from "./run"
import { maxShots, shotSpeed } from "./shots"
import { undeadHead } from "./undead-head"
import { type Anatomy, undeadModel } from "./undead-model"

const amber = 0xffd06e
const mint = 0x52f3b3
const dark = 0x14212d
const maxFalls = 12
const fallDuration = 0.72
function hidden(enemy: Enemy, time: number) {
  return (enemy.encounter?.hiddenUntil ?? 0) > time
}

// A seven-segment font shares the same camera-facing quads as health bars.
// No DOM nodes, font loading or new textures when many hits land at once.
const digits = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f]
const segments = [
  [0, 0.42],
  [0.24, 0.21],
  [0.24, -0.21],
  [0, -0.42],
  [-0.24, -0.21],
  [-0.24, 0.21],
  [0, 0],
]

function damageNumber(quad: Part, amount: number, color: number, rise: number) {
  const text = Math.round(amount).toString()
  quad(dark, 0, rise, 0, 0.78 * text.length + 0.26, 1.3, 1)
  for (let i = 0; i < text.length; i++) {
    const mask = digits[Number(text[i])]
    const center = (i - (text.length - 1) / 2) * 0.78
    for (let j = 0; j < segments.length; j++) {
      if (!(mask & (1 << j))) continue
      const [x, y] = segments[j]
      quad(color, center + x, rise + y, 0, x ? 0.14 : 0.56, x ? 0.46 : 0.14, 1)
    }
  }
}

function contactShadow() {
  const disc = new T.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
  const colors = new T.BufferAttribute(new Float32Array(disc.attributes.position.count * 4), 4)
  for (let i = 0; i < colors.count; i++) colors.setXYZW(i, 1, 1, 1, i ? 0 : 0.7)
  return disc.setAttribute("color", colors)
}

// Only warnings near the bridges need individual curved surfaces. Reuse each
// layer across frames, including when a different effect takes its place.
function bridgeLayers(root: T.Group, fill: boolean, large: boolean) {
  const layers: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>[] = []
  let used = 0
  return {
    clear() {
      while (used) layers[--used].visible = false
    },
    draw(x: number, z: number, radius: number, lift: number, color: number) {
      let mesh = layers[used++]
      if (!mesh) {
        // Keep triangles short across the crest without paying the 25 m
        // frenzy cost for every smaller splash in a barrage.
        const geometry = new T.RingGeometry(
          fill ? 0 : 0.94,
          1,
          large ? 128 : 72,
          fill ? (large ? 30 : 18) : 1,
        )
        geometry.rotateX(-Math.PI / 2)
        const material = new T.MeshBasicMaterial({
          transparent: fill,
          opacity: fill ? 0.36 : 1,
          depthWrite: !fill,
        })
        mesh = new T.Mesh(geometry, material)
        mesh.name = fill ? "Hazards" : "Boundaries"
        layers.push(mesh)
        root.add(mesh)
      }
      if (mesh.position.z !== z || mesh.scale.x !== radius) {
        const vertices = mesh.geometry.attributes.position
        for (let i = 0; i < vertices.count; i++) {
          vertices.setY(i, deckHeight(z + radius * vertices.getZ(i)))
        }
        vertices.needsUpdate = true
        mesh.geometry.boundingSphere = null
      }
      mesh.position.set(x, lift, z)
      mesh.scale.set(radius, 1, radius)
      mesh.material.color.setHex(color)
      mesh.visible = true
    },
    dispose() {
      for (const mesh of layers) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}

export function createHorde(scene: T.Scene, tuning = rules, face?: T.Texture) {
  const crowd = tuning.maxEnemies + 1
  const { maxSupplies } = tuning
  const shots = Math.ceil(value("rate", tuning.maxRank, tuning))
  const root = new T.Group()
  root.name = "Horde"
  scene.add(root)
  const frame = new T.Object3D()
  const piece = new T.Object3D()
  const palette = new Map<number, T.Color>()
  const batches: T.InstancedMesh<T.BufferGeometry, T.Material>[] = []
  const offsets = new WeakMap<Enemy, number>()
  let serial = 0
  let still = false
  let skipFallsThrough = -1
  let hold = 0
  const fallOffsets = new WeakMap<Hit, number>()

  function tint(color: number) {
    let cached = palette.get(color)
    if (!cached) {
      cached = new T.Color(color)
      palette.set(color, cached)
    }
    return cached
  }

  function transform(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    pitch = 0,
    roll = 0,
  ) {
    piece.position.set(x, y, z)
    piece.scale.set(w, h, d)
    piece.rotation.set(pitch, 0, roll)
    piece.updateMatrix()
    return piece.matrix.premultiply(frame.matrix)
  }

  function batch(name: string, geometry: T.BufferGeometry, material: T.Material, capacity: number) {
    const mesh = new T.InstancedMesh(geometry, material, capacity)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batches.push(mesh)
    root.add(mesh)
    const draw: Part = (color, x, y, z, w, h, d, pitch = 0, roll = 0) => {
      if (mesh.count === capacity) return
      mesh.setColorAt(mesh.count, tint(color))
      mesh.setMatrixAt(mesh.count++, transform(x, y, z, w, h, d, pitch, roll))
    }
    return draw
  }

  const profile = new T.LatheGeometry(
    [
      new T.Vector2(0, -0.5),
      new T.Vector2(0.4, -0.41),
      new T.Vector2(0.5, -0.22),
      new T.Vector2(0.5, 0.27),
      new T.Vector2(0.39, 0.445),
      new T.Vector2(0, 0.5),
    ],
    8,
  )
  // CPU-only combat rig. Raycasts never touch cloth folds, fingers or the
  // high-resolution head, even if input arrives before the first render.
  const solid = batch("Figures", profile, new T.MeshBasicMaterial(), (crowd + maxFalls) * 29)
  const panel = batch(
    "Uniforms",
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    (crowd + maxFalls) * 3,
  )
  const spike = batch(
    "Fangs & crests",
    new T.ConeGeometry(0.5, 1, 6),
    new T.MeshLambertMaterial(),
    crowd * 2 + 12 + maxFalls * 12,
  )
  const targets = batches.slice()
  for (const mesh of targets) mesh.visible = false
  const model = undeadModel(root, crowd + maxFalls)
  function portraits(detailed: boolean) {
    const draw = batch(
      detailed ? "Undead faces" : "Distant faces",
      undeadHead(!!face, detailed),
      new T.MeshStandardMaterial({ vertexColors: true, map: face ?? null, roughness: 0.69 }),
      crowd + maxFalls + 1,
    )
    const faces = batches[batches.length - 1]
    faces.castShadow = faces.receiveShadow = true
    return draw
  }
  const head = portraits(true)
  const distantHead = portraits(false)
  let fine = false
  const anatomy: Anatomy = (shape, dye, x, y, z, w, h, d, pitch, roll) => {
    if (shape === "face") {
      const portrait = fine ? head : distantHead
      portrait(dye, x, y, z, w, h, d, pitch, roll)
      return
    }
    model.draw(shape, fine, tint(dye), transform(x, y, z, w, h, d, pitch, roll))
  }
  const light = batch(
    "Eyes & markings",
    new T.IcosahedronGeometry(0.5, 1),
    new T.MeshStandardMaterial({ roughness: 0.29, emissive: 0x524e3c }),
    (crowd + maxFalls) * 4 + 1,
  )
  const skip: Part = () => {}

  const shade = batch(
    "Contact shadows",
    contactShadow(),
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    crowd + maxSupplies,
  )
  const rim = batch(
    "Boundaries",
    new T.RingGeometry(0.94, 1, 48).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial(),
    crowd * 6 + maxSupplies + 48,
  )
  const pool = batch(
    "Hazards",
    new T.CircleGeometry(1, 36).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.36 }),
    crowd * 2 + 24,
  )
  const props = createBossProps(root)
  const bossEffects = createBossEffects(scene, root, batch, place, rim)
  const bridges = [false, true].map((large) => ({
    pools: bridgeLayers(root, true, large),
    rims: bridgeLayers(root, false, large),
  }))
  const drop = batch(
    "Spores",
    new T.IcosahedronGeometry(0.5),
    new T.MeshBasicMaterial(),
    // Spit and boss effects may outlive their sources during a wave of bursts.
    crowd * (12 + 8),
  )
  const mark = batch("Indicators", new T.BoxGeometry(), new T.MeshBasicMaterial(), maxSupplies * 12)
  const box = batch("Supplies", new T.BoxGeometry(), new T.MeshLambertMaterial(), maxSupplies * 24)
  const streak = batch(
    "Overhead shots",
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    maxShots * 2,
  )
  const quad = batch(
    "Health & damage",
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false }),
    // One bar, cannon hits, one book and up to three contacts per second.
    crowd * (2 + (shots + 4) * (1 + 3 * 7)),
  )

  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  const bounds = new T.Sphere()
  const local = new T.Vector3()
  const aimRay = new T.Raycaster()
  const centre = new T.Vector2()

  function place(x: number, y: number, z: number, scale = 1, yaw = 0, tilt = 0) {
    frame.position.set(x, y, z)
    frame.rotation.set(tilt, yaw, 0)
    frame.scale.setScalar(scale)
    frame.updateMatrix()
    return frame
  }

  // Switch below ~74 pixels of body height at 720p, in either projection.
  function close(camera: GameCamera, scale: number) {
    const depth =
      camera instanceof T.OrthographicCamera ? 1 : camera.position.distanceTo(bounds.center)
    return camera.projectionMatrix.elements[5] * scale > 0.103 * depth
  }

  function figures(
    run: Run,
    camera: GameCamera,
    aim?: T.Vector2,
    feet?: Map<T.Object3D, T.Vector3[]>,
  ) {
    camera.updateMatrixWorld()
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection)
    if (aim) aimRay.setFromCamera(aim, camera)
    for (const mesh of targets) mesh.count = 0
    for (const enemy of run.enemies) {
      if (hidden(enemy, run.time)) continue
      const { x, z } = enemy
      const scale = size(enemy)
      const { height } = groundAt(x, z, 0.3)
      const lift = leapHeight(enemy, run, still)
      bounds.center.set(x, height + lift + 1.5 * scale, z)
      bounds.radius = 2.2 * scale
      if (!frustum.intersectsSphere(bounds)) continue
      let offset = offsets.get(enemy)
      if (offset === undefined) {
        offset = serial++ * 2.4
        offsets.set(enemy, offset)
      }
      // Assign offsets in render order, even on pre-render input. Only pose
      // actors whose whole-body bounds intersect the shot or book ray.
      if (aim && !aimRay.ray.intersectsSphere(bounds)) continue
      place(x, height + lift, z, scale, Math.PI - enemy.heading)
      fine = !aim && close(camera, scale)
      drawEnemy(
        enemy,
        run.time,
        offset,
        solid,
        panel,
        spike,
        aim ? skip : light,
        0,
        run.stances.get(enemy),
        still,
        aim ? undefined : anatomy,
      )
      if (feet) {
        // A ray can hit any limb. Map each batch's instance IDs to the same fixed landing point.
        const point = new T.Vector3(x, height, z)
        for (const mesh of targets) {
          const positions = feet.get(mesh) ?? []
          while (positions.length < mesh.count) positions.push(point)
          feet.set(mesh, positions)
        }
      }
    }
  }

  // Append only for rendering. Picking rebuilds the batches from living enemies.
  function falls(run: Run, camera: GameCamera, fallTime: number) {
    // The upgrade reveal runs with combat frozen. Retain those extra seconds
    // only on existing falls, including offscreen victims, when play resumes.
    const delay = fallTime - run.time
    if (delay > hold) {
      for (const hit of run.hits) {
        if (hit.blastHeading === undefined && hit.crushHeading === undefined) continue
        fallOffsets.set(hit, (fallOffsets.get(hit) ?? 0) + (delay - hold))
      }
    }
    hold = delay
    let count = 0
    for (let i = run.hits.length - 1; i >= 0 && count < maxFalls; i--) {
      const { enemy, time, crushHeading, blastHeading, x, z } = run.hits[i]
      const age = run.time - time + (fallOffsets.get(run.hits[i]) ?? 0)
      if (age >= fallDuration || time <= skipFallsThrough) break
      const heading = blastHeading ?? crushHeading
      if (heading === undefined) continue

      const scale = size(enemy)
      const blasted = blastHeading !== undefined
      const fall = T.MathUtils.smoothstep(age, 0, blasted ? 0.36 : 0.49)
      const sink = T.MathUtils.smoothstep(age, 0.56, fallDuration)
      // Cannon victims arc away from the blast. Tracks push along the ground,
      // with an outward glance on off-centre contacts.
      const flight = blasted ? Math.min(1, age / 0.44) : 0
      const lift = 3.6 * flight * (1 - flight)
      const facing = Math.PI - enemy.heading
      const relative = facing + heading
      const across = Math.sin(relative)
      const glance = blasted ? 0 : T.MathUtils.clamp(across * 1.5, -0.6, 0.6)
      const turn = Math.atan2(across, Math.cos(relative))
      const yaw = facing + (glance - turn) * fall
      const slide = (blasted ? 3 : 1.9) * (1 - (1 - age / fallDuration) ** 3)
      const px = x + Math.sin(heading - glance) * slide
      const pz = z - Math.cos(heading - glance) * slide
      const { height, tilt } = groundAt(px, pz, 0.3)
      bounds.center.set(px, height + lift + scale, pz)
      bounds.radius = 3.2 * scale
      if (!frustum.intersectsSphere(bounds)) continue
      count++
      place(px, height + lift - sink * scale * 1.4, pz, scale, yaw, tilt * fall)
      fine = close(camera, scale)
      drawEnemy(
        enemy,
        time,
        offsets.get(enemy) ?? 0,
        solid,
        panel,
        spike,
        light,
        fall,
        undefined,
        false,
        anatomy,
      )
      place(px, height + 0.017, pz, scale * (1 - sink), yaw, tilt)
      shade(0x2a2025, 0, 0, -0.12, 1.11, 1, 0.9 + 0.85 * fall)
    }
  }

  function supply(x: number, z: number, repair: boolean, camera: T.Camera, time: number) {
    const color = repair ? mint : amber
    const { height, tilt } = groundAt(x, z, 0.8)
    place(x, height + 0.028, z, 1, 0, tilt)
    shade(0x2a2025, 0, 0, 0, 2.3, 1, 1.9)
    rim(color, 0, 0.012, 0, 1.57, 1, 1.57)
    box(dark, 0, 0.6, 0, 1.84, 1.2, 1.4)
    box(color, 0, 0.56, 0, 1.88, 0.78, 1.44)
    box(color, 0, 1.18, 0, 1.96, 0.22, 1.53)
    box(dark, 0, 1.46, 0, 0.68, 0.11, 0.16)
    function icon(y: number, z: number, scale: number) {
      if (repair) {
        mark(color, 0, y, z, 0.8 * scale, 0.26 * scale, 0.07)
        mark(color, 0, y, z, 0.26 * scale, 0.8 * scale, 0.08)
      } else {
        for (let i = -1; i <= 1; i++)
          mark(color, i * 0.25 * scale, y, z, 0.15 * scale, 0.69 * scale, 0.07, 0, -0.12)
      }
    }
    for (let side = -1; side <= 1; side += 2) {
      box(dark, side * 0.28, 1.38, 0, 0.12, 0.22, 0.16)
      box(dark, side * 0.67, 0.69, 0, 0.15, 1.27, 1.57)
      box(dark, 0, 0.59, side * 0.73, 0.91, 0.86, 0.07)
      box(color, side * 0.67, 0.97, 0, 0.18, 0.22, 1.62)
      icon(0.59, side * 0.79, 0.78)
    }
    // The raised badge stays legible from either camera, even across the plaza.
    frame.quaternion.copy(camera.quaternion)
    frame.position.y += 2.37 + 0.085 * Math.sin(time * 3.2)
    frame.scale.setScalar(Math.max(1, frame.position.distanceTo(camera.position) * 0.024))
    frame.updateMatrix()
    mark(dark, 0, 0, 0, 1.27, 1.27, 0.08)
    mark(color, 0, 0, 0.05, 1.15, 1.15, 0.04)
    mark(dark, 0, 0, 0.08, 1.02, 1.02, 0.04)
    icon(0, 0.13, 1)
  }

  function effect(e: Effect, now: number) {
    if (now < e.start || now >= e.end) return
    const { x, z, kind, origin } = e
    const radius = effectRadius(e, now)
    const color = colors[kind]
    const warning = now < e.active
    const progress = warning
      ? (now - e.start) / (e.active - e.start)
      : (now - e.active) / (e.end - e.active)
    if (kind === "sonic" || kind === "tongue" || kind === "dash") {
      bossEffects.draw(e, warning, progress, radius, still)
      return
    }
    const { height, tilt } = groundAt(x, z, 0.4)
    place(x, height + 0.047, z, 1, 0, tilt)
    const r = radius * (warning ? 1 - 0.88 * progress : still ? 0.84 : 0.12 + 0.85 * progress)
    const inner = warning ? 0xfff6dc : color
    if (
      z - radius < bridgeSouth &&
      z + radius > bridgeNorth &&
      Math.abs(x) - radius < approachWidth / 2
    ) {
      const { pools, rims } = bridges[e.radius > 14 ? 1 : 0]
      pools.draw(x, z, radius, 0.047, color)
      rims.draw(x, z, radius, 0.058, color)
      rims.draw(x, z, r, 0.07, inner)
    } else {
      pool(color, 0, 0, 0, radius, 1, radius)
      rim(color, 0, 0.011, 0, radius, 1, radius)
      rim(inner, 0, 0.023, 0, r, 1, r)
    }

    if (
      kind !== "spit" &&
      kind !== "acid" &&
      kind !== "summon" &&
      kind !== "blast" &&
      kind !== "quake"
    ) {
      bossEffects.draw(e, warning, progress, radius, still)
    } else if (kind === "spit" && warning) {
      const start = groundAt(origin.x, origin.z, 0.3).height + 1.77 * size(e.source)
      // Join the existing arc just beyond the mouth. The locked endpoints keep
      // the launch direction stable even if the shooter turns, moves or dies.
      const mouth = e.source.boss ? { y: 1.77, z: 0 } : spitMouth(still ? reducedStrike : 1)
      const dx = x - origin.x
      const dz = z - origin.z
      const distance = Math.hypot(dx, dz)
      const join = distance ? Math.min(1, (2 * mouth.z) / distance) : 1
      const offsetX = distance ? (dx / distance) * mouth.z : 0
      const offsetZ = distance ? (dz / distance) * mouth.z : -mouth.z
      for (let i = 0; i < 4; i++) {
        const t = Math.max(0, progress - i * 0.022)
        const d = 0.64 - i * 0.13
        const blend = join ? 1 - T.MathUtils.smoothstep(t, 0, join) : 0
        place(
          origin.x + dx * t + offsetX * blend,
          start + (height - start) * t + 11 * t * (1 - t) + (mouth.y - 1.77) * blend,
          origin.z + dz * t + offsetZ * blend,
        )
        drop(i ? color : 0xd9ff4d, 0, 0, 0, d, d, d)
      }
    } else if (!warning) {
      for (let i = 0; i < 7; i++) {
        const angle = (i * 2 * Math.PI) / 7
        const bubble = kind === "acid" || kind === "spit"
        const distance = bubble ? radius * (0.24 + 0.1 * i) : r
        const lift = still ? 0 : Math.sin(bubble ? now * 3 + i : progress * Math.PI)
        const d = bubble ? 0.44 : 0.69
        drop(
          color,
          Math.cos(angle) * distance,
          bubble ? 0.23 + lift * 0.18 : 1.16 * lift,
          Math.sin(angle) * distance,
          d,
          d * 1.4,
          d,
        )
      }
    }
  }

  function bursts(run: Run) {
    for (const { x, z, time } of run.bursts) {
      const age = (run.time - time) / burstDuration
      const reach = still ? 0.85 : 0.48 + 1.45 * age
      const d = still ? 0.23 : 0.51 * (1 - age)
      place(x, groundAt(x, z, 0.3).height + 0.9, z)
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4
        drop(
          i % 2 ? 0xff641f : 0xffef60,
          Math.cos(angle) * reach,
          (i % 2 ? 1 : -1) * reach * 0.35,
          Math.sin(angle) * reach,
          d,
          d,
          d,
        )
      }
    }
  }

  function labels(run: Run, camera: GameCamera) {
    const { bars, numbers } = preferences[run.overhead ? "overhead" : "survival"]
    if (!bars && numbers === "off") return
    const screen = typeof window === "undefined" ? 720 : window.innerHeight
    const unit =
      (2 * T.MathUtils.clamp(screen * 0.023, 13, 22)) /
      (camera.projectionMatrix.elements[5] * screen)
    function above(enemy: Enemy) {
      if (hidden(enemy, run.time)) return false
      const { x, z, boss } = enemy
      frame.position.set(
        x,
        groundAt(x, z, 0.3).height +
          leapHeight(enemy, run, still) +
          (boss ? 3.25 : 2.64) * size(enemy),
        z,
      )
      // At 90° a vertical lift alone would draw the bar on the enemy's head.
      if (run.overhead) frame.position.z -= size(enemy)
      const depth = -local.copy(frame.position).applyMatrix4(camera.matrixWorldInverse).z
      if (depth < camera.near || !frustum.containsPoint(frame.position)) return false
      frame.quaternion.copy(camera.quaternion)
      frame.scale.setScalar(unit * (camera instanceof T.OrthographicCamera ? 1 : depth))
      frame.updateMatrix()
      return true
    }
    if (bars) {
      for (const enemy of run.enemies) {
        if (enemy.boss || !above(enemy)) continue
        const hp = enemy.hp / enemy.maxHp
        quad(dark, 0, 0.26, 0, 2.56, 0.34, 1)
        quad(0xff5151, (hp - 1) * 1.2, 0.26, 0, 2.4 * hp, 0.19, 1)
      }
    }
    if (numbers === "off" || !run.hits.length) return
    // Reserve vertical space for simultaneous hits, newest nearest the head.
    const next = new Map<Enemy, number>()
    for (let i = run.hits.length - 1; i >= 0; i--) {
      const { enemy, amount, time } = run.hits[i]
      if (numbers === "boss" && !enemy.boss) continue
      if (!above(enemy)) continue
      const rise = Math.max(next.get(enemy) ?? 0, 1.28 + (still ? 0 : (run.time - time) * 2.6))
      damageNumber(quad, amount, enemy.boss ? amber : 0xffffff, rise)
      next.set(enemy, rise + 1.45)
    }
  }

  return {
    update(run: Run, camera: GameCamera, reduced: boolean, fallTime = run.time) {
      still = reduced
      for (const mesh of batches) mesh.count = 0
      figures(run, camera)
      const boss = run.boss
      props.update(
        boss,
        run.time,
        boss ? leapHeight(boss, run, reduced) : 0,
        boss ? offsets.get(boss) : undefined,
        boss ? run.stances.get(boss) : undefined,
        reduced,
      )
      bossEffects.environment(run, camera, reduced)
      for (const enemy of run.enemies) {
        if (hidden(enemy, run.time)) continue
        const { x, z } = enemy
        const { height, tilt } = groundAt(x, z, 0.3)
        place(x, height + 0.017, z, size(enemy), 0, tilt)
        shade(0x2a2025, 0.16, 0, -0.12, 1.11, 1, 0.9)
        if (enemy.boss) rim(0xff395c, 0, 0.02, 0, 1.18, 1, 1.18)
        bossEffects.actor(enemy, run.time, reduced)
      }
      for (const shot of run.shots) {
        if (shot.age * shotSpeed < 4.8) continue
        place(shot.x, groundAt(shot.x, shot.z, 0.3).height + 2.2, shot.z, 1, -shot.angle)
        streak(0xff7615, 0, 0, 0.35, 0.19, 0.19, 1.1)
        streak(0xfff2a0, 0, 0, -0.1, 0.22, 0.22, 0.55)
      }
      for (const item of run.progress.supplies)
        supply(item.x, item.z, item.kind === "repair", camera, reduced ? 0 : run.time)
      for (const { pools, rims } of bridges) {
        pools.clear()
        rims.clear()
      }
      for (const e of run.effects) effect(e, run.time)
      bossEffects.finish()
      bursts(run)
      // Fallen figures can use spare shadow slots after all live actors and supplies.
      if (reduced) {
        skipFallsThrough = run.time
        hold = 0
      } else falls(run, camera, fallTime)
      model.finish()
      labels(run, camera)
      for (const mesh of batches) {
        mesh.visible = mesh.count > 0 && !targets.includes(mesh)
        if (!mesh.visible) continue
        for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
          if (!attribute) continue
          attribute.clearUpdateRanges()
          attribute.addUpdateRange(0, attribute.itemSize * mesh.count)
          attribute.needsUpdate = true
        }
      }
    },
    pick(run: Run, camera: GameCamera, hit?: Surface, bookAim?: T.Vector2): Contact | undefined {
      // Input can precede the first render. Raycast only live, currently posed
      // bodies, not labels, floor markings, pickups or airborne effects.
      const feet = bookAim && new Map<T.Object3D, T.Vector3[]>()
      figures(run, camera, bookAim ?? centre, feet)
      for (const mesh of targets) {
        mesh.visible = mesh.count > 0
        mesh.computeBoundingSphere()
      }
      const body = pickSurface(camera, targets, bookAim)
      for (const mesh of targets) mesh.visible = false
      if (!body || (hit && hit.distance <= body.distance)) return hit
      const point =
        body.instanceId === undefined ? undefined : feet?.get(body.object)?.[body.instanceId]
      return { ...body, point: point ?? body.point, kind: "enemy" }
    },
    dispose() {
      root.removeFromParent()
      props.dispose()
      model.dispose()
      bossEffects.dispose()
      for (const { pools, rims } of bridges) {
        pools.dispose()
        rims.dispose()
      }
      for (const mesh of batches) {
        mesh.dispose()
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}
