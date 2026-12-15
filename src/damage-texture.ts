import * as T from "three"
import { context2D } from "./dom"

// A single transparent imprint, rotated independently at each damaged spot.
export function damageTexture() {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 512
  const ctx = context2D(canvas)
  ctx.translate(256, 256)
  const soot = ctx.createRadialGradient(0, 0, 72, 0, 0, 205)
  soot.addColorStop(0, "#201815da")
  soot.addColorStop(1, "#352b2000")
  ctx.fillStyle = soot
  ctx.fillRect(-256, -256, 512, 512)

  function crack(x: number, y: number, angle: number, length: number, width: number) {
    const path = new Path2D()
    path.moveTo(x, y)
    for (let i = 0; i < 8; i++) {
      const a = angle + (Math.random() - 0.5) * 1.4
      x += (Math.cos(a) * length) / 8
      y += (Math.sin(a) * length) / 8
      path.lineTo(x, y)
      if (i === 4 && width > 2) crack(x, y, angle + 0.85, length * 0.37, 1.7)
    }
    ctx.lineWidth = width + 2
    ctx.strokeStyle = "#ffebc569"
    ctx.stroke(path)
    ctx.lineWidth = width
    ctx.strokeStyle = "#211a18"
    ctx.stroke(path)
  }
  for (let i = 0; i < 17; i++) {
    const angle = i * 2.4
    crack(
      70 * Math.cos(angle),
      70 * Math.sin(angle),
      angle,
      60 + Math.random() * 120,
      2 + Math.random() * 4,
    )
  }

  // Broken edges catch light around the dark, recessed center.
  const edge = Array.from({ length: 55 }, (_, i) => {
    const a = (i * Math.PI * 2) / 55
    const r = 99 + 13 * Math.sin(5 * a) + 32 * Math.random()
    return { x: r * Math.cos(a), y: r * Math.sin(a) }
  })
  for (const scale of [1, 0.8, 0.61]) {
    ctx.fillStyle = scale === 1 ? "#847060" : scale === 0.8 ? "#4a3b32" : "#1e1918"
    ctx.beginPath()
    for (const { x, y } of edge) ctx.lineTo(x * scale, y * scale)
    ctx.closePath()
    ctx.fill()
    edge.forEach(({ x, y }, i) => {
      const next = edge[(i + 1) % edge.length]
      ctx.beginPath()
      ctx.moveTo(x * scale, y * scale)
      ctx.lineTo(next.x * scale, next.y * scale)
      ctx.lineTo(x * scale * (0.6 + Math.random() * 0.35), y * scale * 0.76)
      ctx.fillStyle = i % 3 ? `rgba(255,233,200,${Math.random() * scale * 0.8})` : "#120e0b8c"
      ctx.fill()
    })
  }
  for (let i = 0; i < 700; i++) {
    const r = 55 + 147 * Math.random() ** 2
    const w = 2 + Math.random() * 6
    ctx.fillStyle = i % 3 ? "#190f0b88" : "#e2cfb888"
    ctx.fillRect(Math.cos(i) * r, Math.sin(i) * r, w, w * 0.7)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
