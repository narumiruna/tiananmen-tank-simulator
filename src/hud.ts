import { context2D, get } from "./dom"
import {
  flagZ,
  gardenPaths,
  gardens,
  gardenZ,
  lamps,
  limits,
  maxSpeed,
  monumentZ,
  type Simulation,
} from "./game"
import { bridgeLength, bridgeNorth, bridges } from "./terrain"

const gold = "#ffd06e"
function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, 2 * Math.PI)
  c.fill()
}
function mapBase(north: string) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 420
  const ctx = context2D(canvas)
  ctx.translate(210, 210)
  circle(ctx, 0, 0, 209, "#fffb")
  circle(ctx, 0, 0, 206, "#21292d")
  ctx.save()
  circle(ctx, 0, 0, 181, "#586357")
  ctx.clip()
  ctx.scale(1.17, 1.17)
  ctx.translate(0, -13)
  function block(x: number, z: number, w: number, h: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(x - w / 2, z - h / 2, w, h)
  }
  block(0, 22, 210, 238, "#424b4b")
  block(0, 29, 174, 204, "#aca796")
  block(0, -65, 300, 20, "#656c67")
  block(0, -65, 300, 1, "#d9c8a8")
  block(0, -86, 200, 11, "#58818c")
  block(0, 145, 71, 25, "#d4ae6c")
  for (const { x, width } of bridges)
    block(x, bridgeNorth + bridgeLength / 2, width, bridgeLength, "#dfd2bb")
  block(0, -100, 262, 10, "#773e30")
  block(0, -104, 82, 22, "#d4ae6c")
  block(0, -104, 72, 17, "#af4930")
  block(0, -104, 64, 3, "#eca86c")
  for (const side of [-1, 1]) {
    block(side * 117, 26, 31, 201, "#b1b3a4")
    block(side * 112, 31, 34, 91, "#d8caae")
    block(side * 112, 31, 23, 84, "#888372")
    block(side * 48, 29, 2, 202, "#dad4bb")
    for (let i = 0; i < 34; i++) circle(ctx, side * 90, i * 6 - 70, 3.2, "#5a6949")
    for (let i = 0; i < 10; i++) circle(ctx, side * (51 + 6 * i), -89, 4, "#84905c")
  }
  for (const p of lamps) circle(ctx, p.x, p.z, 1.5, "#565a50")
  for (let i = 0; i < 16; i++) {
    block(0, limits.north + 15 * i, 168, 1, "#3f3e3917")
    block(15 * (i - 7), 26, 1, 199, "#3f3e3917")
  }
  for (const x of gardenPaths) block(x, gardenZ, 3, 56, "#e0daca")
  for (const x of gardens) {
    block(x, gardenZ, 9, 56, "#e0daca")
    block(x, gardenZ, 7, 54, "#536c36")
  }
  block(0, flagZ, 11, 11, "#e0daca")
  circle(ctx, 0, flagZ, 3, "#b24631")
  block(0, monumentZ, 27, 27, "#d6cebd")
  block(0, monumentZ, 18, 18, "#8b8776")
  block(0, monumentZ, 11, 11, "#e0daca")
  ctx.restore()
  for (let i = 0; i < 72; i++) {
    ctx.rotate(Math.PI / 36)
    block(0, -190, i % 9 ? 1 : 3, i % 9 ? 6 : 12, i % 9 ? "#ffffff70" : "white")
  }
  circle(ctx, 0, -187, 18, "#20292b")
  ctx.fillStyle = "#fffbee"
  ctx.textAlign = "center"
  ctx.font = "bold 24px Arial"
  ctx.fillText(north, 0, -178)
  return canvas
}

function drawCompass(c: CanvasRenderingContext2D, angle: number, labels: string[]) {
  const deg = (angle * 180) / Math.PI
  c.clearRect(0, 0, 900, 104)
  c.textAlign = "center"
  const center = Math.round(deg / 5)
  for (let i = center - 18; i <= center + 18; i++) {
    const x = 450 + (i * 5 - deg) * 5
    c.globalAlpha = Math.min(1, Math.max(0, 1.75 - Math.abs(x - 450) / 240))
    const major = i % 9 === 0
    c.fillStyle = major && i % 72 === 0 ? gold : "white"
    if (major || i % 3 === 0) {
      c.font = major ? "bold 30px Arial" : "21px Arial"
      c.fillText(
        major ? labels[(((i / 9) % 8) + 8) % 8] : String((((i * 5) % 360) + 360) % 360),
        x,
        39,
      )
    }
    c.fillRect(x, 56, major ? 4 : 2, major ? 19 : i % 3 ? 8 : 14)
  }
  c.globalAlpha = 1
  c.fillStyle = gold
  c.beginPath()
  c.moveTo(450, 79)
  c.lineTo(461, 96)
  c.lineTo(439, 96)
  c.fill()
}

export function instruments() {
  let base: HTMLCanvasElement
  let lastLabels: string[]
  const c = context2D(get<HTMLCanvasElement>("#map"))
  const compass = context2D(get<HTMLCanvasElement>("#compass"))
  const gear = get("#gear")
  const speed = get("#speed")
  const bar = get<HTMLElement>("#meter")
  let lastAngle = Number.NaN
  return (car: Simulation, angle: number, labels: string[]) => {
    const kmh = Math.round(Math.abs(car.speed) * 3.6)
    if (speed.textContent !== String(kmh)) {
      speed.textContent = String(kmh)
      gear.textContent = !kmh ? "N" : car.speed > 0 ? "D" : "R"
      bar.style.width = `${Math.max(1, Math.round((kmh / (maxSpeed * 3.6)) * 20)) * 5}%`
    }
    if (lastLabels !== labels) {
      base = mapBase(labels[0])
      lastLabels = labels
      lastAngle = Number.NaN
    }
    if (lastAngle !== angle) {
      drawCompass(compass, angle, labels)
      lastAngle = angle
    }
    c.clearRect(0, 0, 420, 420)
    c.drawImage(base, 0, 0)
    c.save()
    c.translate(210, 210)
    c.beginPath()
    c.arc(0, 0, 181, 0, 2 * Math.PI)
    c.clip()
    c.translate(car.x * 1.17, (car.z - 13) * 1.17)
    c.rotate(angle)
    const glow = c.createLinearGradient(0, 0, 0, -100)
    glow.addColorStop(0, "#fff8d0cf")
    glow.addColorStop(1, "#fff9e000")
    c.fillStyle = glow
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(-81, -100)
    c.lineTo(81, -100)
    c.fill()
    c.rotate(car.heading - angle)
    c.fillStyle = gold
    c.strokeStyle = "#292921"
    c.lineWidth = 4
    c.beginPath()
    c.moveTo(0, -25)
    c.lineTo(-17, 17)
    c.lineTo(0, 10)
    c.lineTo(17, 17)
    c.closePath()
    c.fill()
    c.stroke()
    c.restore()
  }
}
