import * as T from "three"
import { burstTextures, muzzleTexture } from "./burst-textures"
import { get } from "./dom"
import { type GameMode, preferences } from "./preferences"
import type { Surface } from "./surfaces"
import { limits } from "./survival/rules"
import type { Hit } from "./survival/run"

export type Contact = Surface | (Omit<Surface, "kind" | "index"> & { kind: "enemy" })
export type CombatCue = "hit" | "kill" | "multi" | "crush"

export const pulseCooldown = 0.65
export const feedbackDuration = 1.25
export const contactDelay = 0.115

// Compare game time at microsecond precision, not the rounding error of accumulated seconds.
function elapsed(time: number, start: number) {
  return Math.round((time - start) * 1_000_000) / 1_000_000
}

const finishes = {
  enemy: { color: 0xff8257, dust: 0xc57858, width: 0.09, length: 0.17, size: 0.58 },
  masonry: { color: 0xffbe60, dust: 0xc4af95, width: 0.066, length: 0.25, size: 1 },
  pavement: { color: 0xffdc93, dust: 0xe0d6c9, width: 0.11, length: 0.12, size: 0.82 },
  wood: { color: 0xc88043, dust: 0xe0aa69, width: 0.15, length: 0.24, size: 0.72 },
  foliage: { color: 0x93c147, dust: 0xafc67a, width: 0.24, length: 0.09, size: 0.46 },
  plastic: { color: 0xff7128, dust: 0xffd2a6, width: 0.12, length: 0.1, size: 0.5 },
}

type Finish = (typeof finishes)[Contact["kind"]]

export function feedbackFrame(age: number, reduced: boolean) {
  const t = T.MathUtils.clamp(age / pulseCooldown, 0, 1)
  const tail = T.MathUtils.clamp(age / feedbackDuration, 0, 1)
  const contactAge = Math.max(0, age - contactDelay)
  const contactTail = Math.min(1, contactAge / (feedbackDuration - contactDelay))
  const active = age >= contactDelay
  return {
    glowSize: reduced ? 0.95 : 5.8 + 4.5 * Math.min(1, age * 11),
    glowAlpha: (1 - T.MathUtils.smoothstep(age, 0.035, 0.15)) * (reduced ? 0.4 : 1),
    contactAge,
    contactTail,
    hitSize: reduced ? 1.35 : 3.5 + 5 * Math.sqrt(contactAge / pulseCooldown),
    hitAlpha: active
      ? (1 - T.MathUtils.smoothstep(contactAge, 0.19, 0.42)) * (reduced ? 0.5 : 1)
      : 0,
    ringSize: reduced ? 2.05 : 0.95 + 4.65 * Math.sqrt(contactTail),
    ringAlpha: active ? 0.75 * (1 - contactTail) ** 2 : 0,
    dustAlpha: reduced ? 0 : 0.8 * Math.min(1, 10 * tail) * (1 - tail) ** 1.45,
    sparks: reduced || !active ? 0 : 1 - T.MathUtils.smoothstep(contactAge, 0.21, 0.52),
    kick: reduced ? 0 : Math.cos(age * 24) * Math.exp(-age * 10) * (1 - t),
    tail,
  }
}

const budgets = {
  low: { clouds: 4, sparks: 16 },
  medium: { clouds: 8, sparks: 32 },
  high: { clouds: 12, sparks: 48 },
}

function sparks() {
  const material = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: T.AdditiveBlending,
  })
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), material, budgets.high.sparks)
  mesh.frustumCulled = false
  const streak = new T.Object3D()
  const rays = Array.from({ length: mesh.count }, (_, i) => {
    const angle = i * 2.39996
    const direction = new T.Vector3(Math.cos(angle), Math.sin(angle), 0.2 + (i % 7) * 0.16)
    streak.lookAt(direction)
    mesh.setColorAt(i, new T.Color(i % 3 ? 0xffffff : 0xffe0b9))
    return { direction, rotation: streak.quaternion.clone(), reach: 3.7 + 1.8 * Math.sin(25.6 * i) }
  })
  return {
    mesh,
    update(age: number, alpha: number, finish: Finish, count: number, up: T.Vector3) {
      mesh.visible = alpha > 0
      if (!mesh.visible) return
      mesh.count = count
      material.opacity = alpha
      const spread = 1 - Math.exp(-Math.max(0, age - 0.07) * 9)
      for (let i = 0; i < count; i++) {
        const { direction, rotation, reach } = rays[i]
        streak.position.copy(direction).multiplyScalar(0.3 + reach * spread)
        streak.position.addScaledVector(up, -4.9 * age * age)
        streak.quaternion.copy(rotation)
        const width = finish.width * (0.24 + (i % 3) * 0.09)
        streak.scale.set(width, width, reach * finish.length * alpha * (1 - spread * 0.72))
        streak.updateMatrix()
        mesh.setMatrixAt(i, streak.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

const forward = new T.Vector3(0, 0, 1)

function createBurst(scene: T.Scene, maps: ReturnType<typeof burstTextures>, muzzle: T.Texture) {
  const launch = new T.Group()
  const impact = new T.Group()
  scene.add(launch, impact)
  function sprite(parent: T.Group, map: T.Texture, color = 0xffffff) {
    const puff = new T.Sprite(
      new T.SpriteMaterial({ map, color, depthWrite: false, fog: map === maps.smoke }),
    )
    parent.add(puff)
    return puff
  }
  const flash = sprite(launch, muzzle)
  flash.position.z = -0.22
  flash.material.blending = T.AdditiveBlending
  const plume = sprite(launch, maps.fire, 0xffb770)
  plume.material.blending = T.AdditiveBlending
  const flare = sprite(impact, maps.fire)
  flare.position.z = 0.55
  const bloom = sprite(impact, maps.smoke, 0xff9839)
  bloom.material.blending = T.AdditiveBlending
  bloom.position.z = 0.6
  const ring = new T.Mesh(
    new T.RingGeometry(0.95, 1, 64),
    new T.MeshBasicMaterial({ color: 0xffda89, transparent: true, depthWrite: false }),
  )
  const spray = sparks()
  impact.add(ring, spray.mesh)
  const up = new T.Vector3()
  const clouds = Array.from({ length: budgets.high.clouds }, (_, i) => {
    const vapor = sprite(launch, maps.smoke, i < 4 ? 0xa3afbc : 0x867c70)
    const dust = sprite(impact, maps.smoke, 0xc4af95)
    const angle = i * 2.39996
    dust.material.rotation = -angle
    return { vapor, dust, angle, x: Math.cos(angle), y: Math.sin(angle) }
  })
  let strength = 1
  let finish: Finish = finishes.masonry
  let began = -Infinity
  function reset() {
    launch.visible = impact.visible = false
    began = -Infinity
  }
  reset()
  return {
    reset,
    start(time: number, origin: T.Object3D, intensity: number) {
      strength = intensity
      began = time
      launch.visible = true
      impact.visible = false
      flash.material.rotation = Math.random() * 2 * Math.PI
      plume.material.rotation = -flash.material.rotation
      origin.getWorldPosition(launch.position)
      origin.getWorldQuaternion(launch.quaternion)
    },
    contact(hit: Contact) {
      impact.visible = true
      finish = finishes[hit.kind]
      ring.material.color.setHex(finish.color)
      spray.mesh.material.color.setHex(finish.color)
      bloom.material.color.setHex(finish.color)
      for (const { dust } of clouds) dust.material.color.setHex(finish.dust)
      impact.position.copy(hit.point).addScaledVector(hit.normal, 0.035)
      flare.material.rotation = Math.random() * 2 * Math.PI
      impact.quaternion.setFromUnitVectors(forward, hit.normal)
      impact.rotateZ(Math.random() * 2 * Math.PI)
      impact.scale.setScalar(T.MathUtils.clamp(hit.distance / 36, 0.65, 5))
      up.set(0, 1, 0).applyQuaternion(impact.quaternion.clone().invert())
    },
    update(time: number, reduced: boolean) {
      if (!launch.visible) return
      const age = elapsed(time, began)
      if (age >= feedbackDuration) return reset()
      const frame = feedbackFrame(age, reduced)
      const budget = budgets[preferences.shared.effectQuality]
      frame.glowAlpha *= strength
      frame.dustAlpha *= strength
      frame.kick *= strength
      flash.visible = frame.glowAlpha > 0
      // The core stays at the lip while gases move down the bore axis, not along the camera.
      const expansion = T.MathUtils.smoothstep(age, 0, 0.15)
      flash.scale.setScalar(frame.glowSize * (reduced ? 1 : 0.56))
      flash.material.opacity = frame.glowAlpha
      plume.visible = flash.visible && !reduced
      plume.position.z = -0.65 - 1.6 * expansion
      plume.scale.setScalar(frame.glowSize * 0.37)
      plume.material.opacity = frame.glowAlpha * 0.66
      if (impact.visible) {
        flare.visible = frame.hitAlpha > 0
        flare.scale.setScalar(frame.hitSize * (reduced ? 1 : finish.size))
        flare.material.opacity = frame.hitAlpha
        bloom.visible = !reduced && flare.visible
        bloom.scale.setScalar(frame.hitSize * finish.size * 1.45)
        bloom.material.opacity = frame.hitAlpha * 0.85
        ring.scale.setScalar(frame.ringSize)
        ring.material.opacity = frame.ringAlpha
        spray.update(frame.contactAge, frame.sparks, finish, budget.sparks, up)
      }
      const spread = Math.sqrt(frame.tail)
      const contactSpread = Math.sqrt(frame.contactTail)
      clouds.forEach(({ vapor, dust, angle, x, y }, i) => {
        vapor.visible = i < budget.clouds * strength && frame.dustAlpha > 0
        dust.visible = impact.visible && vapor.visible
        if (!vapor.visible) return
        const side = i % 2 ? 1 : -1
        const low = i >= 4
        vapor.position.set(
          side * (0.2 + spread * (low ? 6.8 : 3.5) + 0.45 * x),
          low ? -1.95 + spread * 0.29 : spread * (1.55 + y) + frame.tail,
          -0.65 - spread * (2.4 + 2.1 * y),
        )
        const size = 1.45 + spread * (4.9 + x)
        vapor.scale.set(size, size * (low ? 0.42 : 0.93), 1)
        vapor.material.rotation = low ? 0.08 * y : angle + side * spread
        vapor.material.opacity = frame.dustAlpha * (low ? 0.39 : 0.75)
        if (!dust.visible) return
        dust.position.set(x, y, 0.45 + (i % 3) * 0.3).multiplyScalar(0.4 + contactSpread * 2.9)
        dust.position.addScaledVector(up, frame.contactTail * 2.2)
        dust.scale.setScalar(1.8 + contactSpread * (3.4 + y))
        // A body hit throws less dust than ground contact. Keep the fall visible.
        const density = finish === finishes.enemy ? 0.26 : 0.65
        dust.material.opacity =
          density * frame.dustAlpha * T.MathUtils.smoothstep(frame.contactAge, 0.05, 0.22)
      })
      return frame
    },
  }
}

// Run retains damage labels for one second and can split a frame into several ticks.
// Compare the last hit by identity, since even zero-time steps can add contacts.
function combatCue(hits: Hit[], previous?: Hit) {
  let cannon = false
  let ram = false
  let kills = 0
  let crushed = 0
  for (let i = hits.length - 1; i >= 0 && hits[i] !== previous; i--) {
    const hit = hits[i]
    if (hit.book) continue
    if (hit.crushed) {
      ram = true
      if (hit.crushHeading !== undefined) crushed++
    } else {
      cannon = true
      if (hit.blastHeading !== undefined) kills++
    }
  }
  if (!ram && !cannon) return
  const kind: CombatCue = kills > 1 ? "multi" : kills ? "kill" : ram ? "crush" : "hit"
  return { kind, kills: kills || crushed }
}

export function createPulse(scene: T.Scene, onContact: (hit: Contact) => void) {
  const reticle = get<SVGSVGElement>("#reticle")
  const game = get("#game")
  const maps = burstTextures()
  const muzzle = muzzleTexture()
  // A shorter frame after a long one can advance a shot by up to one frame.
  const capacity = Math.ceil(feedbackDuration * limits.rate.max) + 1
  const bursts = Array.from({ length: capacity }, () => createBurst(scene, maps, muzzle))
  const light = new T.PointLight(0xffa445, 0, 13)
  scene.add(light)
  let current = 0
  let began = -Infinity
  let pending: Contact | undefined
  let markerUntil = -Infinity
  function clearMarker() {
    delete game.dataset.contact
    delete game.dataset.kills
    markerUntil = -Infinity
  }
  const ready = (time: number) => elapsed(time, began) >= pulseCooldown
  return {
    ready,
    reset() {
      pending = undefined
      for (const burst of bursts) burst.reset()
      began = -Infinity
      light.intensity = 0
      delete reticle.dataset.burst
      clearMarker()
    },
    start(time: number, origin: T.Object3D, hit?: Contact) {
      // Avoid stacking full clouds, muzzle flashes and recoil at short intervals.
      const strength = T.MathUtils.clamp(elapsed(time, began) / pulseCooldown, 0.45, 1)
      began = time
      current = (current + 1) % bursts.length
      pending = hit
      bursts[current].start(time, origin, strength)
      origin.getWorldPosition(light.position)
      reticle.dataset.burst = hit ? "pending" : "miss"
    },
    confirm(time: number, hits: Hit[], previous?: Hit) {
      const cue = combatCue(hits, previous)
      if (!cue) return
      const { kind, kills } = cue
      if (kind !== "crush" && reticle.dataset.burst === "contact") reticle.dataset.burst = kind
      // Do not let automatic fire immediately erase a kill count.
      const last = game.dataset.contact
      const keep = last === "multi" ? kind !== "multi" : last !== "hit" && kind === "hit"
      if (time >= markerUntil || !keep) {
        game.dataset.contact = kind
        game.dataset.kills = String(kills)
        markerUntil = time + (kind === "multi" ? 0.52 : kind === "hit" ? 0.16 : 0.32)
      }
      return kind
    },
    update(time: number, reduced: boolean, mode: GameMode = "free") {
      if (markerUntil !== -Infinity && time >= markerUntil) clearMarker()
      if (began === -Infinity) return 0
      const age = elapsed(time, began)
      if (pending && age >= contactDelay) {
        bursts[current].contact(pending)
        reticle.dataset.burst = mode === "free" ? "hit" : "contact"
        onContact(pending)
        pending = undefined
      }
      if (ready(time) && reticle.dataset.burst) delete reticle.dataset.burst
      let kick = 0
      for (const burst of bursts) {
        const frame = burst.update(time, reduced)
        if (burst !== bursts[current]) continue
        light.intensity = !reduced && frame ? 185 * frame.glowAlpha : 0
        kick = frame?.kick ?? 0
      }
      if (age >= feedbackDuration) began = -Infinity
      return preferences[mode].screenShake ? kick : 0
    },
  }
}
