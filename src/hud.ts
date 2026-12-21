import { bookCooldown as cooldownDuration } from "./book"
import { cityBounds, roads } from "./city"
import { context2D, get } from "./dom"
import {
  flagZ,
  gardenPaths,
  gardens,
  gardenZ,
  lamps,
  maxSpeed,
  monumentZ,
  type Position,
  type Simulation,
} from "./game"
import { messages } from "./i18n"
import { preferences } from "./preferences"
import type { Run } from "./survival/run"
import {
  approachWidth,
  bridgeLength,
  bridgeNorth,
  bridgeSouth,
  bridges,
  hallSteps,
  halls,
  qianmenSite,
  terrace,
} from "./terrain"

const gold = "#ffd06e"
const mapScale = 1.17
const mapRadius = 181
const tileSize = 512

function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, 2 * Math.PI)
  c.fill()
}

function drawStreets(ctx: CanvasRenderingContext2D, x: number, z: number) {
  ctx.fillStyle = "#192630"
  ctx.fillRect(0, 0, tileSize, tileSize)
  ctx.save()
  ctx.translate(tileSize / 2, tileSize / 2)
  ctx.scale(mapScale, mapScale)
  ctx.translate(-x, -z)
  const { west, east, north, south } = cityBounds
  ctx.beginPath()
  ctx.rect(west, north, east - west, south - north)
  ctx.clip()
  function block(x: number, z: number, w: number, h: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(x - w / 2, z - h / 2, w, h)
  }
  const plaza = "#596970"
  const stone = "#bfc6ba"
  const { start, depth, z: hallZ, length } = hallSteps
  ctx.fillStyle = plaza
  ctx.fillRect(-start, -70.6, start * 2, 784 + 70.6)
  for (const hall of halls) {
    const x = hall.side * (start + depth + hall.width / 2)
    block(hall.side * (start + depth / 2), hallZ, depth, length, stone)
    block(x, hallZ, hall.width, hall.length, "#36434b")
    block(x, hallZ, hall.width - 20, hall.length - 20, "#253039")
  }
  // Draw the same round-ended corridors as the street index. Finish all
  // borders before the interiors so intersecting roads have open junctions.
  ctx.lineCap = ctx.lineJoin = "round"
  for (const layer of ["border", "asphalt", "divider"]) {
    ctx.strokeStyle = layer === "border" ? "#9babae" : layer === "asphalt" ? "#718591" : "#cebc8f"
    for (const { width, points } of roads) {
      if (layer === "divider" && width < 24) continue
      ctx.lineWidth = layer === "divider" ? 1.25 : layer === "border" ? width : width - 3
      ctx.beginPath()
      ctx.moveTo(...points[0])
      for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i])
      ctx.stroke()
    }
  }
  // A faint 25 m grid gives a reference for motion on open paving.
  const radius = tileSize / (2 * mapScale)
  ctx.fillStyle = "#c6e0e811"
  for (let col = Math.ceil((x - radius) / 25) * 25; col <= x + radius; col += 25)
    ctx.fillRect(col, z - radius, 1, radius * 2)
  for (let row = Math.ceil((z - radius) / 25) * 25; row <= z + radius; row += 25)
    ctx.fillRect(x - radius, row, radius * 2, 1)
  block(0, bridgeSouth + 5, approachWidth, 10, plaza)
  block(0, bridgeNorth + bridgeLength / 2, start * 2, bridgeLength, "#264c60")
  for (const { x, width } of bridges)
    block(x, bridgeNorth + bridgeLength / 2, width, bridgeLength, stone)
  block(0, -146, start * 2, 10, "#773e30")
  block(0, -161, 82, 40, "#d4ae6c")
  block(0, -161, 72, 32, "#983f30")
  block(0, -161, 64, 3, "#eca86c")
  for (const x of gardenPaths) block(x, gardenZ, 3, 56, stone)
  for (const x of gardens) {
    block(x, gardenZ, 9, 56, stone)
    block(x, gardenZ, 7, 54, "#334d43")
  }
  block(0, flagZ, 11, 11, stone)
  circle(ctx, 0, flagZ, 3, "#b24631")
  block(0, monumentZ, terrace.width, terrace.length - 2 * terrace.inset, "#8f9993")
  block(0, monumentZ, terrace.width - 2 * terrace.inset, terrace.length, "#8f9993")
  block(0, monumentZ, 20, 20, stone)
  block(0, monumentZ, 13, 13, "#38444a")
  block(0, monumentZ, 7, 7, stone)
  block(0, 530.5, 106, 121, "#27363d")
  block(0, 530.5, 86, 101, "#495151")
  block(0, qianmenSite.z, qianmenSite.width, qianmenSite.length, "#27363d")
  block(0, qianmenSite.z, 41, 21, "#985542")
  ctx.restore()
}

// Keep just one neighborhood in memory. Panning does not redraw the roads
// until the circular viewport reaches the edge of the cached tile.
function neighborhood() {
  const tile = document.createElement("canvas")
  tile.width = tile.height = tileSize
  const ctx = context2D(tile)
  let x = Infinity
  let z = Infinity
  return (c: CanvasRenderingContext2D, car: Position) => {
    const shift = Math.max(Math.abs(x - car.x), Math.abs(z - car.z)) * mapScale
    if (shift + mapRadius > tileSize / 2) {
      x = car.x
      z = car.z
      drawStreets(ctx, x, z)
    }
    c.drawImage(tile, (x - car.x) * mapScale - tileSize / 2, (z - car.z) * mapScale - tileSize / 2)
  }
}

function mapRim(north: string) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 420
  const ctx = context2D(canvas)
  ctx.translate(210, 210)
  circle(ctx, 0, 0, 209, "#fffb")
  circle(ctx, 0, 0, 206, "#21292d")
  ctx.globalCompositeOperation = "destination-out"
  circle(ctx, 0, 0, mapRadius, "#000")
  ctx.globalCompositeOperation = "source-over"
  for (let i = 0; i < 72; i++) {
    ctx.rotate(Math.PI / 36)
    ctx.fillStyle = i % 9 ? "#ffffff70" : "white"
    ctx.fillRect(i % 9 ? -0.5 : -1.5, i % 9 ? -193 : -196, i % 9 ? 1 : 3, i % 9 ? 6 : 12)
  }
  circle(ctx, 0, -193, 12, "#20292b")
  ctx.fillStyle = "#fffbee"
  ctx.textAlign = "center"
  ctx.font = "bold 24px Arial"
  ctx.fillText(north, 0, -184)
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
  c.arc(0, 0, mapRadius, 0, 2 * Math.PI)
  c.clip()
}

function zombieDots(c: CanvasRenderingContext2D, car: Simulation, run: Run) {
  let overlap = false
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
    const scale = Math.max(mapScale, 26 / Math.sqrt(squared))
    const x = dx * scale
    const y = dz * scale
    circle(c, x, y, 6, "#45111b")
    circle(c, x, y, 4, "#ff654c")
  }
  return overlap
}

function markers(c: CanvasRenderingContext2D, car: Position, run: Run) {
  function location(item: Position) {
    const x = (item.x - car.x) * mapScale
    const y = (item.z - car.z) * mapScale
    const distance = Math.hypot(x, y)
    const edge = mapRadius - 24
    if (distance <= edge) return { x, y }
    // An outward notch distinguishes a distant contact from one on the map.
    c.save()
    c.rotate(Math.atan2(x, -y))
    c.fillStyle = "#fffbee"
    c.beginPath()
    c.moveTo(0, -mapRadius)
    c.lineTo(-8, -mapRadius + 10)
    c.lineTo(8, -mapRadius + 10)
    c.fill()
    c.restore()
    return { x: (x * edge) / distance, y: (y * edge) / distance }
  }
  c.save()
  c.strokeStyle = "#182023"
  for (const box of run.progress.supplies) {
    const { x, y } = location(box)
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
    const { x, y } = location(boss)
    c.translate(x, y)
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
  const drawNeighborhood = neighborhood()
  let rim: HTMLCanvasElement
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
      rim = mapRim(labels[0])
      lastLabels = labels
      lastAngle = Number.NaN
    }
    if (!run && lastAngle !== angle) {
      drawCompass(compass, angle, labels)
      lastAngle = angle
    }
    c.clearRect(0, 0, 420, 420)
    c.save()
    c.translate(210, 210)
    clipMap(c)
    drawNeighborhood(c, car)
    lamps.forEach(({ x, z }, i) => {
      if (car.brokenLamps.has(i)) return
      const px = (x - car.x) * mapScale
      const py = (z - car.z) * mapScale
      if (px * px + py * py <= mapRadius ** 2) circle(c, px, py, 1.5 * mapScale, "#d6cdac")
    })
    c.save()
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
    const overlap = run && zombieDots(c, car, run)
    if (run) markers(c, car, run)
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
    c.drawImage(rim, 0, 0)
  }
}
