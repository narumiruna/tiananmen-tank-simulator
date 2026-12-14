import * as T from "three"
import { context2D, get } from "./dom"
import type { Prop, Simulation } from "./game"

export const pulseCooldown = 0.65
export const feedbackDuration = 1.15

// Display envelopes only. They do not affect which prop is selected or when a cue can fire.
export function feedbackFrame(age: number, reduced: boolean) {
  const t = T.MathUtils.clamp(age / pulseCooldown, 0, 1)
  const tail = T.MathUtils.clamp(age / feedbackDuration, 0, 1)
  return {
    glowSize: reduced ? 0.95 : 4.2 + 4.5 * t,
    glowAlpha: (1 - Math.min(1, 3 * t)) ** 2 * (reduced ? 0.4 : 1),
    hitSize: reduced ? 1.35 : 4.9 + 5.5 * t,
    hitAlpha: (1 - t) ** 3 * (reduced ? 0.5 : 1),
    ringSize: reduced ? 1.4 : 0.95 + 4.65 * Math.sqrt(tail),
    ringAlpha: 0.9 * (1 - tail) ** 1.6,
    dustAlpha: reduced ? 0 : 0.57 * Math.min(1, 10 * tail) * (1 - tail) ** 1.45,
    tail,
  }
}

function gradientTexture(stops: ReadonlyArray<readonly [number, string]>) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 96
  const ctx = context2D(canvas)
  const fill = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  for (const [offset, color] of stops) fill.addColorStop(offset, color)
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 96, 96)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function createPulse(scene: T.Scene) {
  const reticle = get<SVGSVGElement>("#reticle")
  const map = gradientTexture([
    [0, "#fffbe1"],
    [0.18, "#ffdf73"],
    [0.43, "#ff872baa"],
    [1, "#ff511100"],
  ])
  const material = new T.SpriteMaterial({ map, depthWrite: false, blending: T.AdditiveBlending })
  const glow = new T.Sprite(material)
  const sparkle = new T.Sprite(material.clone())
  const ring = new T.Mesh(
    new T.RingGeometry(0.85, 1, 48),
    new T.MeshBasicMaterial({ color: 0xffcd73, transparent: true, depthWrite: false }),
  )
  ring.rotation.x = -Math.PI / 2
  const dustMap = gradientTexture([
    [0, "#9d8165"],
    [0.34, "#b09272dd"],
    [0.72, "#c6a47b62"],
    [1, "#d6b88b00"],
  ])
  const dust = Array.from({ length: 7 }, (_, i) => {
    const puff = new T.Sprite(new T.SpriteMaterial({ map: dustMap, depthWrite: false }))
    const angle = i * 2.39996
    return { puff, dx: Math.cos(angle), dz: Math.sin(angle), lift: 0.72 + (i % 3) * 0.35 }
  })
  const effect = new T.Group()
  effect.name = "Pulse"
  effect.add(glow, sparkle, ring, ...dust.map(({ puff }) => puff))
  effect.visible = false
  scene.add(effect)
  let began = -Infinity
  let hit = false
  const ready = (time: number) => time - began >= pulseCooldown
  function reset() {
    effect.visible = false
    began = -Infinity
    delete reticle.dataset.burst
  }
  return {
    ready,
    reset,
    start(time: number, car: Simulation, prop?: Prop) {
      began = time
      hit = !!prop
      effect.visible = true
      reticle.dataset.burst = prop ? "hit" : "miss"
      glow.position.set(car.x + 5 * Math.sin(car.azimuth), 2.1, car.z - 5 * Math.cos(car.azimuth))
      sparkle.visible = ring.visible = hit
      if (prop) {
        sparkle.position.set(prop.x, prop.practiceShed ? 1.45 : 0.8, prop.z)
        ring.position.set(prop.x, 0.055, prop.z)
      }
    },
    update(time: number, reduced: boolean) {
      if (!effect.visible) return
      const age = time - began
      if (age >= (hit ? feedbackDuration : pulseCooldown)) return reset()
      if (ready(time)) delete reticle.dataset.burst
      const frame = feedbackFrame(age, reduced)
      glow.scale.setScalar(frame.glowSize)
      glow.material.opacity = frame.glowAlpha
      sparkle.scale.setScalar(frame.hitSize)
      sparkle.material.opacity = frame.hitAlpha
      ring.scale.setScalar(frame.ringSize)
      ring.material.opacity = frame.ringAlpha
      for (const { puff, dx, dz, lift } of dust) {
        puff.visible = hit && frame.dustAlpha > 0
        if (!puff.visible) continue
        const spread = 0.5 + 3.2 * frame.tail
        puff.position.set(
          ring.position.x + dx * spread,
          0.42 + 1.72 * frame.tail * lift,
          ring.position.z + dz * spread,
        )
        puff.scale.setScalar(1.55 + 3.5 * frame.tail)
        puff.material.opacity = frame.dustAlpha
      }
    },
  }
}
