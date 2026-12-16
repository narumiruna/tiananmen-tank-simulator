import { context2D } from "../dom"
import { blankCanvas, compose, type Design, type Face, type Panel, type Sticker } from "./design"
import { createHistory } from "./history"
import { readSticker } from "./images"

type Point = { x: number; y: number }
type Brush = {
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
function startStroke(source: HTMLCanvasElement, { tool, color, size, opacity }: Brush) {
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

  function spray(image: HTMLCanvasElement, from: Point, to: Point) {
    const dx = to.x - from.x
    const dy = to.y - from.y
    const distance = Math.hypot(dx, dy)
    // Space the dabs by distance, not pointer event frequency.
    while (gap <= distance) {
      const t = distance ? gap / distance : 0
      const x = from.x + dx * t
      const y = from.y + dy * t
      mask.drawImage(image, x - image.width / 2, y - image.height / 2)
      gap += spacing
    }
    gap -= distance
  }

  let previous: Point | undefined
  return {
    paint: result.canvas,
    draw(point: Point) {
      if (dab) {
        spray(dab, previous ?? point, point)
      } else if (previous) {
        mask.beginPath()
        mask.moveTo(previous.x, previous.y)
        mask.lineTo(point.x, point.y)
        mask.stroke()
      } else if (marker) {
        const side = mask.lineWidth
        mask.fillRect(point.x - side / 2, point.y - side / 2, side, side)
      } else {
        mask.beginPath()
        mask.arc(point.x, point.y, size / 2, 0, Math.PI * 2)
        mask.fill()
      }
      previous = point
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

type Gesture = {
  id: number
  before: Panel
  start: Point
  last: Point
  stroke?: ReturnType<typeof startStroke>
}

export function createPainting(
  canvas: HTMLCanvasElement,
  design: Design,
  changed: (face: Face | "all", dirty: boolean) => void,
) {
  const history = createHistory(design)
  const listeners = new AbortController()
  const { signal } = listeners
  let face: Face = "left"
  let selection: { index: number; before: Panel } | undefined
  let gesture: Gesture | undefined
  let loading = false

  function panel() {
    return design.panels[face]
  }

  function draw() {
    const { width, height } = panel().paint
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    compose(design, face, canvas)
  }

  function refresh(dirty = false, target: Face | "all" = face) {
    draw()
    changed(target, dirty)
  }

  function commit(before: Panel) {
    history.record({ face, panel: before })
    refresh(true)
  }

  function replaceSticker(changes: Partial<Sticker>) {
    if (!selection) return
    const { index } = selection
    const { paint, stickers } = panel()
    design.panels[face] = {
      paint,
      stickers: stickers.with(index, { ...stickers[index], ...changes }),
    }
  }

  function position(x: number, y: number) {
    replaceSticker({
      x: Math.max(0, Math.min(canvas.width, x)),
      y: Math.max(0, Math.min(canvas.height, y)),
    })
  }

  function keydown(event: KeyboardEvent) {
    if (!selection || gesture || event.ctrlKey || event.metaKey || event.altKey) return
    const { x, y } = panel().stickers[selection.index]
    const step = event.shiftKey ? 10 : 1
    switch (event.key) {
      case "ArrowLeft":
        position(x - step, y)
        break
      case "ArrowRight":
        position(x + step, y)
        break
      case "ArrowUp":
        position(x, y - step)
        break
      case "ArrowDown":
        position(x, y + step)
        break
      default:
        return
    }
    event.preventDefault()
    refresh()
  }

  function point(event: PointerEvent, rect: DOMRect): Point {
    return {
      x: ((event.clientX - rect.left) * canvas.width) / rect.width,
      y: ((event.clientY - rect.top) * canvas.height) / rect.height,
    }
  }

  function down(event: PointerEvent) {
    if (loading || gesture || event.button !== 0 || !event.isPrimary) return
    if (!selection && painting.opacity === 0) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const start = point(event, rect)
    const before = panel()
    const stroke = selection ? undefined : startStroke(before.paint, painting)
    canvas.setPointerCapture(event.pointerId)
    gesture = { id: event.pointerId, start, last: start, before, stroke }
    if (stroke) {
      stroke.draw(start)
      stroke.render()
      design.panels[face] = { ...before, paint: stroke.paint }
      refresh()
    }
  }

  function move(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return
    const { start, stroke, before } = gesture
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const samples = event.getCoalescedEvents?.()
    for (const sample of samples?.length ? samples : [event]) {
      const next = point(sample, rect)
      if (next.x === gesture.last.x && next.y === gesture.last.y) continue
      if (selection) {
        const original = before.stickers[selection.index]
        position(original.x + next.x - start.x, original.y + next.y - start.y)
      } else {
        stroke?.draw(next)
      }
      gesture.last = next
    }
    if (event.type === "pointermove") {
      stroke?.render()
      refresh()
    }
  }

  function up(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return
    move(event)
    const { stroke, before, start, last } = gesture
    gesture = undefined
    if (stroke) {
      stroke.render()
      commit(before)
    } else {
      // Tapping also allows placement without a drag.
      if (last === start) position(start.x, start.y)
      refresh()
    }
  }

  function interrupt(event?: PointerEvent) {
    if (!gesture || (event && event.pointerId !== gesture.id)) return
    const { id, before } = gesture
    gesture = undefined
    design.panels[face] = before
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    if (!signal.aborted) refresh()
  }

  function restore(direction: "undo" | "redo") {
    if (selection || loading) return
    interrupt()
    const target = history[direction]()
    if (!target) return
    if (target !== "all") face = target
    refresh(true, target)
  }

  const painting = {
    tool: "round" as Brush["tool"],
    color: "#ffffff",
    size: 28,
    opacity: 1,
    get face() {
      return face
    },
    get selected() {
      return selection?.index ?? null
    },
    get canUndo() {
      return history.canUndo
    },
    get canRedo() {
      return history.canRedo
    },
    setFace(next: Face) {
      if (selection || loading) return
      interrupt()
      face = next
      refresh()
    },
    setBase(color: string) {
      if (selection || loading || design.color === color) return
      interrupt()
      history.record({ face: "all", color: design.color })
      design.color = color
      refresh(true, "all")
    },
    undo: () => restore("undo"),
    redo: () => restore("redo"),
    clear() {
      if (selection || loading) return
      interrupt()
      const before = panel()
      const { width, height } = before.paint
      if (!before.stickers.length) {
        const { data } = context2D(before.paint).getImageData(0, 0, width, height)
        if (!data.some((value) => value !== 0)) return
      }
      design.panels[face] = { paint: blankCanvas(width, height), stickers: [] }
      commit(before)
    },
    async addImage(file: File) {
      if (selection || loading) return
      interrupt()
      loading = true
      try {
        const image = await readSticker(file, design)
        if (signal.aborted) return
        const { width, height } = canvas
        // Match the percent slider so rotating alone never changes the initial scale.
        const percent = Math.min(100, (width * 80) / image.width, (height * 80) / image.height)
        const scale = Math.floor(percent) / 100
        const sticker = { image, x: width / 2, y: height / 2, scale, angle: 0 }
        const before = panel()
        selection = { index: before.stickers.length, before }
        design.panels[face] = { ...before, stickers: [...before.stickers, sticker] }
      } finally {
        loading = false
      }
      refresh()
    },
    select(index: number) {
      if (loading || selection || !panel().stickers[index]) return
      interrupt()
      selection = { index, before: panel() }
      refresh()
    },
    transform(scale: number, angle: number) {
      if (!selection || !Number.isFinite(scale) || !Number.isFinite(angle)) return
      replaceSticker({
        scale: Math.max(0.01, Math.min(4, scale)),
        angle: Math.max(-180, Math.min(180, angle)),
      })
      refresh()
    },
    finish() {
      if (!selection) return
      interrupt()
      const { index, before } = selection
      selection = undefined
      const previous = before.stickers[index]
      const { x, y, scale, angle } = panel().stickers[index]
      if (
        previous &&
        previous.x === x &&
        previous.y === y &&
        previous.scale === scale &&
        previous.angle === angle
      ) {
        design.panels[face] = before
        refresh()
      } else {
        commit(before)
      }
    },
    cancel() {
      if (!selection) return
      interrupt()
      design.panels[face] = selection.before
      selection = undefined
      refresh()
    },
    remove() {
      if (!selection) return
      interrupt()
      const { index, before } = selection
      if (!before.stickers[index]) return painting.cancel()
      selection = undefined
      design.panels[face] = { ...before, stickers: before.stickers.toSpliced(index, 1) }
      commit(before)
    },
    dispose() {
      listeners.abort()
      interrupt()
      if (selection) design.panels[face] = selection.before
      selection = undefined
      history.dispose()
    },
  }

  canvas.addEventListener("pointerdown", down, { signal })
  canvas.addEventListener("pointermove", move, { signal })
  canvas.addEventListener("pointerup", up, { signal })
  canvas.addEventListener("pointercancel", interrupt, { signal })
  canvas.addEventListener("lostpointercapture", interrupt, { signal })
  canvas.addEventListener("keydown", keydown, { signal })
  window.addEventListener("blur", () => interrupt(), { signal })
  draw()
  return painting
}
