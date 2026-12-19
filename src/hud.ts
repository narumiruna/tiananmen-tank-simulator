import { bookCooldown as cooldownDuration } from "./book"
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
import { messages } from "./i18n"
import { preferences } from "./preferences"
import type { Run } from "./survival/run"
import { bridgeLength, bridgeNorth, bridges, hallSteps } from "./terrain"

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
    const { start, depth, z, length } = hallSteps
    block(side * (start + depth / 2), z, depth, length, "#d6cebd")
    for (let i = 0; i < 34; i++) {
      const treeZ = i * 6 - 70
      if (Math.abs(treeZ - z) > length / 2 + 3.2) circle(ctx, side * 90, treeZ, 3.2, "#5a6949")
    }
    for (let i = 0; i < 10; i++) circle(ctx, side * (51 + 6 * i), -89, 4, "#84905c")
  }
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

function clipMap(c: CanvasRenderingContext2D) {
  c.beginPath()
  c.arc(0, 0, 181, 0, 2 * Math.PI)
  c.clip()
}

function zombieDots(c: CanvasRenderingContext2D, car: Simulation, run: Run) {
  let overlap = false
  c.save()
  c.translate(0, -13 * 1.17)
  for (const enemy of run.enemies) {
    if (enemy.boss) continue
    const dx = enemy.x - car.x
    const dz = enemy.z - car.z
    const squared = dx * dx + dz * dz
    if (squared > 45 ** 2) continue
    if (!squared) {
      overlap = true
      continue
    }
    // Leave room for the 19px player arrow and the 6px dot on the same bearing.
    const scale = Math.max(1.17, 26 / Math.sqrt(squared))
    const x = car.x * 1.17 + dx * scale
    const y = car.z * 1.17 + dz * scale
    circle(c, x, y, 6, "#45111b")
    circle(c, x, y, 4, "#ff654c")
  }
  c.restore()
  return overlap
}

function markers(c: CanvasRenderingContext2D, run: Run) {
  c.save()
  c.translate(0, -13 * 1.17)
  c.strokeStyle = "#182023"
  for (const box of run.progress.supplies) {
    const x = box.x * 1.17
    const y = box.z * 1.17
    c.lineWidth = 4
    if (box.kind === "ammo") {
      c.fillStyle = gold
      c.fillRect(x - 10, y - 9, 20, 18)
      c.strokeRect(x - 10, y - 9, 20, 18)
      c.fillStyle = "#182023"
      c.fillRect(x - 2, y - 6, 4, 12)
    } else {
      c.strokeRect(x - 5, y - 12, 10, 24)
      c.strokeRect(x - 12, y - 5, 24, 10)
      c.fillStyle = "#52f3b3"
      c.fillRect(x - 5, y - 12, 10, 24)
      c.fillRect(x - 12, y - 5, 24, 10)
    }
  }
  const boss = run.boss
  if (boss && (boss.encounter?.hiddenUntil ?? 0) <= run.time) {
    c.translate(boss.x * 1.17, boss.z * 1.17)
    c.rotate(Math.PI / 4)
    c.fillStyle = "#d30c39"
    c.fillRect(-10, -10, 20, 20)
    c.lineWidth = 4
    c.strokeRect(-11, -11, 22, 22)
    c.strokeStyle = "white"
    c.lineWidth = 2
    c.strokeRect(-9, -9, 18, 18)
  }
  c.restore()
}

export function frameRate() {
  const fps = get("#fps")
  let start: number | undefined
  let frames = 0
  // Sample animation timestamps, not simulation time (which caps long frames).
  return (now?: number) => {
    if (now === undefined || !preferences.shared.showFps) {
      if (start === undefined) return
      fps.hidden = true
      start = undefined
      frames = 0
      return
    }
    if (start === undefined) {
      start = now
      return
    }
    frames++
    const elapsed = now - start
    if (elapsed < 500) return
    const label = `${Math.round((frames * 1000) / elapsed)} FPS`
    if (fps.textContent !== label) fps.textContent = label
    if (fps.hidden) fps.hidden = false
    start = now
    frames = 0
  }
}

export function instruments() {
  let base: HTMLCanvasElement
  let lastLabels: string[]
  const c = context2D(get<HTMLCanvasElement>("#map"))
  const compass = context2D(get<HTMLCanvasElement>("#compass"))
  const gear = get("#gear")
  const speed = get("#speed")
  const bar = get<HTMLElement>("#meter")
  const book = get("#bookHud")
  const progress = get<HTMLProgressElement>("#bookProgress")
  const state = get("#bookState")
  let lastAngle = Number.NaN
  return (car: Simulation, angle: number, labels: string[], run?: Run, bookCooldown = 0) => {
    const charge = 100 - Math.ceil((bookCooldown * 100) / cooldownDuration)
    if (progress.value !== charge) {
      progress.value = charge
      progress.style.setProperty("--charge", `${charge}%`)
    }
    const seconds = Math.ceil(bookCooldown)
    if (book.dataset.cooldown !== String(seconds) || lastLabels !== labels) {
      book.dataset.cooldown = String(seconds)
      state.textContent = seconds ? String(seconds) : ""
      progress.ariaValueText = seconds
        ? messages.bookSeconds.replace("{n}", String(seconds))
        : messages.bookReady
    }
    const kmh = Math.round(Math.abs(car.speed) * 3.6)
    const direction = !kmh ? "N" : car.speed > 0 ? "D" : "R"
    if (gear.textContent !== direction) gear.textContent = direction
    if (speed.textContent !== String(kmh)) {
      speed.textContent = String(kmh)
      const ticks = Math.round((kmh / (maxSpeed * 3.6)) * 20)
      bar.style.width = `${Math.min(20, Math.max(1, ticks)) * 5}%`
    }
    if (lastLabels !== labels) {
      base = mapBase(labels[0])
      lastLabels = labels
      lastAngle = Number.NaN
    }
    if (!run && lastAngle !== angle) {
      drawCompass(compass, angle, labels)
      lastAngle = angle
    }
    c.clearRect(0, 0, 420, 420)
    c.drawImage(base, 0, 0)
    c.save()
    c.translate(210, 210)
    if (!run) clipMap(c)
    c.save()
    if (run) clipMap(c)
    lamps.forEach(({ x, z }, i) => {
      if (!car.brokenLamps.has(i)) circle(c, x * 1.17, (z - 13) * 1.17, 1.5 * 1.17, "#565a50")
    })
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
    c.restore()
    // Close dots can extend past the terrain into the map rim at a corner.
    const overlap = run && zombieDots(c, car, run)
    if (run) {
      clipMap(c)
      markers(c, run)
    }
    c.translate(car.x * 1.17, (car.z - 13) * 1.17)
    c.rotate(car.heading)
    if (run) c.scale(0.62, 0.62)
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
    if (overlap) circle(c, 0, 0, 6, "#ff654c")
    c.restore()
  }
}
