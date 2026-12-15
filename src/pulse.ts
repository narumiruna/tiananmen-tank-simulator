import * as T from "three"
import { burstTextures } from "./burst-textures"
import { get } from "./dom"
import type { Surface } from "./surfaces"

export const pulseCooldown = 0.65
export const feedbackDuration = 1.25

export function feedbackFrame(age: number, reduced: boolean) {
  const t = T.MathUtils.clamp(age / pulseCooldown, 0, 1)
  const tail = T.MathUtils.clamp(age / feedbackDuration, 0, 1)
  return {
    glowSize: reduced ? 0.95 : 5.8 + 4.5 * Math.min(1, age * 11),
    glowAlpha: (1 - T.MathUtils.smoothstep(age, 0.035, 0.15)) * (reduced ? 0.4 : 1),
    hitSize: reduced ? 1.35 : 3.5 + 5 * Math.sqrt(t),
    hitAlpha: (1 - T.MathUtils.smoothstep(age, 0.19, 0.42)) * (reduced ? 0.5 : 1),
    ringSize: reduced ? 1.4 : 0.95 + 4.65 * Math.sqrt(tail),
    ringAlpha: 0.75 * (1 - tail) ** 2,
    dustAlpha: reduced ? 0 : 0.8 * Math.min(1, 10 * tail) * (1 - tail) ** 1.45,
    sparks: reduced ? 0 : 1 - T.MathUtils.smoothstep(age, 0.21, 0.52),
    kick: reduced ? 0 : Math.cos(age * 24) * Math.exp(-age * 10) * (1 - t),
    tail,
  }
}

function sparks() {
  const material = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false })
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), material, 32)
  mesh.frustumCulled = false
  const streak = new T.Object3D()
  const rays = Array.from({ length: mesh.count }, (_, i) => {
    const angle = i * 2.39996
    const direction = new T.Vector3(Math.cos(angle), Math.sin(angle), 0.2 + (i % 7) * 0.16)
    streak.lookAt(direction)
    mesh.setColorAt(i, new T.Color(i % 3 ? 0xffba52 : 0xfff3c5))
    return { direction, rotation: streak.quaternion.clone(), reach: 3.7 + 1.8 * Math.sin(25.6 * i) }
  })
  return {
    mesh,
    update(age: number, alpha: number) {
      mesh.visible = alpha > 0
      if (!mesh.visible) return
      material.opacity = alpha
      const spread = 1 - Math.exp(-Math.max(0, age - 0.07) * 9)
      rays.forEach(({ direction, rotation, reach }, i) => {
        streak.position.copy(direction).multiplyScalar(0.3 + reach * spread)
        streak.quaternion.copy(rotation)
        streak.scale.set(0.066, 0.066, reach * 0.25 * alpha)
        streak.updateMatrix()
        mesh.setMatrixAt(i, streak.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

const forward = new T.Vector3(0, 0, 1)

function createBurst(scene: T.Scene, maps: ReturnType<typeof burstTextures>) {
  const launch = new T.Group()
  const impact = new T.Group()
  scene.add(launch, impact)
  function sprite(parent: T.Group, map: T.Texture, color = 0xffffff) {
    const puff = new T.Sprite(
      new T.SpriteMaterial({ map, color, depthWrite: false, fog: map !== maps.fire }),
    )
    parent.add(puff)
    return puff
  }
  const flash = sprite(launch, maps.fire)
  flash.position.z = -1.2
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
  const clouds = Array.from({ length: 8 }, (_, i) => {
    const vapor = sprite(launch, maps.smoke, i < 4 ? 0xf4f7fc : 0xffdeb0)
    const dust = sprite(impact, maps.smoke, 0xc4af95)
    const angle = i * 2.39996
    vapor.material.rotation = angle
    dust.material.rotation = -angle
    return { vapor, dust, x: Math.cos(angle), y: Math.sin(angle) }
  })
  let began = -Infinity
  function reset() {
    launch.visible = impact.visible = false
    began = -Infinity
  }
  reset()
  return {
    reset,
    start(time: number, origin: T.Object3D, hit?: Surface) {
      began = time
      launch.visible = true
      flash.material.rotation = Math.random() * 2 * Math.PI
      origin.getWorldPosition(launch.position)
      origin.getWorldQuaternion(launch.quaternion)
      impact.visible = !!hit
      if (!hit) return
      impact.position.copy(hit.point).addScaledVector(hit.normal, 0.035)
      flare.material.rotation = Math.random() * 2 * Math.PI
      impact.quaternion.setFromUnitVectors(forward, hit.normal)
      impact.rotateZ(Math.random() * 2 * Math.PI)
      impact.scale.setScalar(T.MathUtils.clamp(hit.distance / 36, 0.65, 5))
      up.set(0, 1, 0).applyQuaternion(impact.quaternion.clone().invert())
    },
    update(time: number, reduced: boolean) {
      if (!launch.visible) return
      const age = time - began
      if (age >= feedbackDuration) return reset()
      const frame = feedbackFrame(age, reduced)
      flash.visible = frame.glowAlpha > 0
      flash.scale.set(frame.glowSize * 1.32, frame.glowSize, 1)
      flash.material.opacity = frame.glowAlpha
      if (impact.visible) {
        flare.visible = frame.hitAlpha > 0
        flare.scale.setScalar(frame.hitSize)
        flare.material.opacity = frame.hitAlpha
        bloom.visible = !reduced && flare.visible
        bloom.scale.setScalar(frame.hitSize * 1.45)
        bloom.material.opacity = frame.hitAlpha * 0.85
        ring.scale.setScalar(frame.ringSize)
        ring.material.opacity = frame.ringAlpha
        spray.update(age, frame.sparks)
      }
      const spread = Math.sqrt(frame.tail)
      clouds.forEach(({ vapor, dust, x, y }, i) => {
        vapor.visible = frame.dustAlpha > 0
        dust.visible = impact.visible && vapor.visible
        if (!vapor.visible) return
        const side = i % 2 ? 1 : -1
        const low = i >= 4
        vapor.position.set(
          side * (0.55 + spread * (low ? 8.8 : 5.7) + 0.5 * x),
          low ? -1.85 + spread * 0.55 : spread * (2.3 + y),
          -1.2 - spread * (1.5 + 2 * y),
        )
        vapor.scale.setScalar(2.8 + spread * (5 + x))
        vapor.material.opacity = frame.dustAlpha * (low ? 0.68 : 1)
        if (!dust.visible) return
        dust.position.set(x, y, 0.45 + (i % 3) * 0.3).multiplyScalar(0.4 + spread * 2.9)
        dust.position.addScaledVector(up, frame.tail * 2.2)
        dust.scale.setScalar(1.8 + spread * (3.4 + y))
        dust.material.opacity = frame.dustAlpha * T.MathUtils.smoothstep(age, 0.1, 0.32)
      })
      return frame
    },
  }
}

export function createPulse(scene: T.Scene) {
  const reticle = get<SVGSVGElement>("#reticle")
  const maps = burstTextures()
  // A second burst can start while the previous smoke is still fading.
  const bursts = Array.from({ length: Math.ceil(feedbackDuration / pulseCooldown) }, () =>
    createBurst(scene, maps),
  )
  const light = new T.PointLight(0xffa445, 0, 13)
  scene.add(light)
  let current = 0
  let began = -Infinity
  const ready = (time: number) => time - began >= pulseCooldown
  return {
    ready,
    reset() {
      for (const burst of bursts) burst.reset()
      began = -Infinity
      light.intensity = 0
      delete reticle.dataset.burst
    },
    start(time: number, origin: T.Object3D, hit?: Surface) {
      began = time
      current = (current + 1) % bursts.length
      bursts[current].start(time, origin, hit)
      origin.getWorldPosition(light.position)
      reticle.dataset.burst = hit ? "hit" : "miss"
    },
    update(time: number, reduced: boolean) {
      if (began === -Infinity) return 0
      if (ready(time) && reticle.dataset.burst) delete reticle.dataset.burst
      let kick = 0
      for (const burst of bursts) {
        const frame = burst.update(time, reduced)
        if (burst !== bursts[current]) continue
        light.intensity = !reduced && frame ? 185 * frame.glowAlpha : 0
        kick = frame?.kick ?? 0
      }
      if (time - began >= feedbackDuration) began = -Infinity
      return kick
    },
  }
}
