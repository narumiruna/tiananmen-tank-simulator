import * as T from "three"
import { context2D, get } from "./dom"
import type { Prop, Simulation } from "./game"

// The arcade burst is visual only. Prop selection happens once, on the frame of the click.
export function createPulse(scene: T.Scene) {
  const reticle = get<SVGSVGElement>("#reticle")
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 96
  const ctx = context2D(canvas)
  const halo = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  halo.addColorStop(0, "#fffbe1")
  halo.addColorStop(0.18, "#ffdf73")
  halo.addColorStop(0.43, "#ff872baa")
  halo.addColorStop(1, "#ff511100")
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, 96, 96)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const material = new T.SpriteMaterial({ map, depthWrite: false, blending: T.AdditiveBlending })
  const glow = new T.Sprite(material)
  const sparkle = new T.Sprite(material.clone())
  const ring = new T.Mesh(
    new T.RingGeometry(0.94, 1, 48),
    new T.MeshBasicMaterial({ color: 0xffda80, transparent: true, depthWrite: false }),
  )
  ring.rotation.x = -Math.PI / 2
  const effect = new T.Group()
  effect.name = "Pulse"
  effect.add(glow, sparkle, ring)
  effect.visible = false
  scene.add(effect)
  let began = -Infinity
  const ready = (time: number) => time - began >= 0.65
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
      effect.visible = true
      reticle.dataset.burst = prop ? "hit" : "miss"
      glow.position.set(car.x + 5 * Math.sin(car.azimuth), 2.1, car.z - 5 * Math.cos(car.azimuth))
      sparkle.visible = ring.visible = !!prop
      if (prop) {
        sparkle.position.set(prop.x, prop.practiceShed ? 1.45 : 0.8, prop.z)
        ring.position.set(prop.x, 0.055, prop.z)
      }
    },
    update(time: number, reduced: boolean) {
      if (!effect.visible) return
      if (ready(time)) return reset()
      const age = time - began
      const t = age / 0.65
      glow.scale.setScalar(reduced ? 0.95 : 3.5 + age * 6)
      glow.material.opacity = Math.max(0, 1 - age * 3.5) * (reduced ? 0.5 : 1)
      sparkle.scale.setScalar(reduced ? 1 : 3.8 + 7.2 * t)
      sparkle.material.opacity = (1 - t) ** 2
      ring.scale.setScalar(reduced ? 1 : 0.85 + 3.45 * Math.sqrt(t))
      ring.material.opacity = 1 - t
    },
  }
}
