import { context2D } from "../dom"
import { blankCanvas, type Design, dimensions, type Face } from "./design"
import { bodyFaces, origin, type SurfacePoint } from "./wrap"

type Point = { x: number; y: number }
export type Brush = {
  tool: "round" | "marker" | "spray" | "eraser"
  color: string
  size: number
  opacity: number
}

function sprayDab(size: number, color: string) {
  const ctx = context2D(blankCanvas(size, size))
  const r = size / 2
  const fade = ctx.createRadialGradient(r, r, 0, r, r, r)
  fade.addColorStop(0, color)
  // Fade the selected HEX color, not transparent black, to avoid a dark rim.
  fade.addColorStop(1, `${color}00`)
  ctx.fillStyle = fade
  ctx.globalAlpha = 0.55
  ctx.fillRect(0, 0, size, size)
  return ctx.canvas
}

// Build a mask for one gesture. Apply opacity just once, even where the
// brush overlaps itself, and never erase the base color or sticker pixels.
function startStroke(
  source: HTMLCanvasElement,
  { tool, color, size, opacity }: Brush,
  wrap: boolean,
) {
  const { width, height } = source
  const mask = context2D(blankCanvas(width, height))
  const result = context2D(blankCanvas(width, height))
  const marker = tool === "marker"
  mask.lineCap = marker ? "square" : "round"
  mask.lineWidth = marker ? size * 1.5 : size
  mask.strokeStyle = color
  mask.fillStyle = color
  const dab = tool === "spray" ? sprayDab(Math.max(2, size), mask.strokeStyle) : null
  const spacing = Math.max(1, size / 6)
  let gap = 0
  const offsets = wrap ? [-height, 0, height] : [0]

  function spray(image: HTMLCanvasElement, from: Point, to: Point) {
    const dx = to.x - from.x
    const dy = to.y - from.y
    const distance = Math.hypot(dx, dy)
    // Space the dabs by distance, not pointer event frequency.
    while (gap <= distance) {
      const t = distance ? gap / distance : 0
      const x = from.x + dx * t
      const y = from.y + dy * t
      for (const offset of offsets)
        mask.drawImage(image, x - image.width / 2, y + offset - image.height / 2)
      gap += spacing
    }
    gap -= distance
  }

  return {
    paint: result.canvas,
    draw(point: Point, previous?: Point) {
      if (wrap && previous) {
        // Unroll each short segment before drawing its copies at the seam.
        const turns = Math.round((previous.y - point.y) / height)
        point = { x: point.x, y: point.y + turns * height }
      }
      if (dab) return spray(dab, previous ?? point, point)
      for (const offset of offsets) {
        if (previous) {
          mask.beginPath()
          mask.moveTo(previous.x, previous.y + offset)
          mask.lineTo(point.x, point.y + offset)
          mask.stroke()
        } else if (marker) {
          const side = mask.lineWidth
          mask.fillRect(point.x - side / 2, point.y + offset - side / 2, side, side)
        } else {
          mask.beginPath()
          mask.arc(point.x, point.y + offset, size / 2, 0, Math.PI * 2)
          mask.fill()
        }
      }
    },
    render() {
      result.clearRect(0, 0, width, height)
      result.drawImage(source, 0, 0)
      result.save()
      result.globalAlpha = opacity
      if (tool === "eraser") result.globalCompositeOperation = "destination-out"
      result.drawImage(mask.canvas, 0, 0)
      result.restore()
    },
  }
}

function relative(point: SurfacePoint, face: Face) {
  if (point.face === face) return point
  const from = origin(point.face)
  const to = origin(face)
  return {
    x: (from.x - to.x + from.sign * point.x) * to.sign,
    y: (from.y - to.y + from.sign * point.y) * to.sign,
  }
}

export function createStroke(design: Design, brush: Brush) {
  const strokes = new Map<Face, ReturnType<typeof startStroke>>()
  return {
    draw(point: SurfacePoint, last?: SurfacePoint) {
      const body = bodyFaces.includes(point.face)
      // Split the same stroke at the sheet boundaries, including its radius.
      // A gap or a jump onto the independently moving shell starts a fresh path.
      const previous =
        last && (last.face === point.face || (body && bodyFaces.includes(last.face)))
          ? last
          : undefined
      for (const face of body ? bodyFaces : [point.face]) {
        const next = relative(point, face)
        const prev = previous && relative(previous, face)
        const height = dimensions[face][1]
        if (
          Math.max(prev?.y ?? next.y, next.y) < -brush.size ||
          Math.min(prev?.y ?? next.y, next.y) > height + brush.size
        )
          continue
        let stroke = strokes.get(face)
        if (!stroke) {
          const panel = design.panels[face]
          stroke = startStroke(panel.paint, brush, face === "barrel")
          design.panels[face] = { ...panel, paint: stroke.paint }
          strokes.set(face, stroke)
        }
        stroke.draw(next, prev)
      }
    },
    render() {
      for (const stroke of strokes.values()) stroke.render()
    },
  }
}
