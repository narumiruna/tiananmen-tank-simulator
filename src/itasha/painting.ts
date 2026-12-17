import { context2D } from "../dom"
import { blankCanvas, type Design, type Face, faces, isShell, type Sticker } from "./design"
import { createHistory, type Snapshot } from "./history"
import { readSticker } from "./images"
import { type Brush, createStroke } from "./stroke"
import type { SurfacePoint } from "./wrap"

type Gesture = {
  id: number
  start: Face
  before: Snapshot
  index?: number
  last?: SurfacePoint
  stroke?: ReturnType<typeof createStroke>
}

export function createPainting(
  canvas: HTMLCanvasElement,
  design: Design,
  changed: (face: Face | "all", dirty: boolean) => void,
  preview: {
    canDraw(): boolean
    pick(x: number, y: number): SurfacePoint | undefined
  },
) {
  const history = createHistory(design)
  const listeners = new AbortController()
  const { signal } = listeners
  let face: Face = "left"
  let selection: { index: number; initial: number; before: Snapshot } | undefined
  let gesture: Gesture | undefined
  let loading = false

  function panel() {
    return design.panels[face]
  }

  function snapshot(): Snapshot {
    return { face, panels: { ...design.panels } }
  }

  function rollback(before: Snapshot) {
    face = before.face
    Object.assign(design.panels, before.panels)
  }

  function commit(before: Snapshot) {
    history.record(before)
    changed("all", true)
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
    const { width, height } = panel().paint
    replaceSticker({
      x: Math.max(0, Math.min(width, x)),
      y: face === "barrel" ? (y + height) % height : Math.max(0, Math.min(height, y)),
    })
  }

  function keydown(event: KeyboardEvent) {
    if (!selection || gesture || !preview.canDraw()) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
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
    changed(face, false)
  }

  function place(hit: SurfacePoint) {
    if (!selection) return
    const sticker = panel().stickers[selection.index]
    if (hit.face !== face) {
      design.panels[face] = { ...panel(), stickers: panel().stickers.toSpliced(selection.index, 1) }
      face = hit.face
      selection.index = face === selection.before.face ? selection.initial : panel().stickers.length
      design.panels[face] = {
        ...panel(),
        stickers: panel().stickers.toSpliced(selection.index, 0, sticker),
      }
    }
    replaceSticker({ x: hit.x, y: hit.y })
  }

  function down(event: PointerEvent) {
    if (loading || gesture || event.button !== 0 || !event.isPrimary) return
    if (!selection && painting.opacity === 0) return
    const start = preview.pick(event.clientX, event.clientY)
    if (!start) return
    const stroke = selection ? undefined : createStroke(design, painting)
    canvas.setPointerCapture(event.pointerId)
    gesture = {
      id: event.pointerId,
      start: start.face,
      last: start,
      before: snapshot(),
      stroke,
      index: selection?.index,
    }
    if (stroke) {
      face = start.face
      stroke.draw(start)
      stroke.render()
    } else {
      place(start)
    }
    changed(stroke ? face : "all", false)
  }

  function move(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return
    const { stroke, before, start } = gesture
    const samples = event.getCoalescedEvents?.()
    for (const sample of samples?.length ? samples : [event]) {
      const next = preview.pick(sample.clientX, sample.clientY)
      const { last } = gesture
      // A fresh press can transfer a sticker. Dragging over a joint must
      // not move it or carry a brush stroke onto another moving part.
      if (!next || (next.face !== start && !(isShell(start) && isShell(next.face)))) {
        gesture.last = undefined
        continue
      }
      if (last && next.face === last.face && next.x === last.x && next.y === last.y) continue
      if (stroke) {
        face = next.face
        stroke.draw(next, last)
      } else {
        place(next)
      }
      gesture.last = next
    }
    stroke?.render()
    if (event.type === "pointerup") {
      gesture = undefined
      if (stroke) return commit(before)
    }
    changed(isShell(start) ? "all" : start, false)
  }

  function interrupt(event?: PointerEvent) {
    if (!gesture || (event && event.pointerId !== gesture.id)) return
    const { id, before, index } = gesture
    gesture = undefined
    rollback(before)
    if (selection && index !== undefined) selection.index = index
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    if (!signal.aborted) changed("all", false)
  }

  function restore(direction: "undo" | "redo") {
    if (selection || loading) return
    interrupt()
    const target = history[direction]()
    if (!target) return
    if (target !== "all") face = target
    changed("all", true)
  }

  const painting = {
    get stroking() {
      return Boolean(gesture?.stroke)
    },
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
    setBase(color: string | null) {
      if (selection || loading || design.color === color) return
      interrupt()
      history.record({ face: "all", color: design.color })
      design.color = color
      changed("all", true)
    },
    ...(import.meta.hot && {
      position,
      draw(points: SurfacePoint[], brush: Brush) {
        if (!points.length || gesture || selection || loading) return
        const before = snapshot()
        face = points[0].face
        const stroke = createStroke(design, brush)
        for (const [i, point] of points.entries()) stroke.draw(point, points[i - 1])
        stroke.render()
        commit(before)
      },
    }),
    undo: () => restore("undo"),
    redo: () => restore("redo"),
    clear() {
      if (selection || loading) return
      interrupt()
      const occupied = faces.filter((region) => {
        const { paint, stickers } = design.panels[region]
        if (stickers.length) return true
        const { data } = context2D(paint).getImageData(0, 0, paint.width, paint.height)
        return data.some((value) => value !== 0)
      })
      if (!occupied.length) return
      const before = snapshot()
      for (const region of occupied) {
        const { width, height } = design.panels[region].paint
        design.panels[region] = { paint: blankCanvas(width, height), stickers: [] }
      }
      commit(before)
    },
    async addImage(file: File, initial?: SurfacePoint) {
      if (selection || loading) return
      interrupt()
      loading = true
      try {
        const image = await readSticker(file, design)
        if (signal.aborted) return
        if (initial) face = initial.face
        const { width, height } = panel().paint
        // Match the percent slider so rotating alone never changes the initial scale.
        const percent = Math.min(100, (width * 80) / image.width, (height * 80) / image.height)
        const scale = Math.floor(percent) / 100
        const sticker = {
          image,
          x: initial?.x ?? width / 2,
          y: initial?.y ?? height / 2,
          scale,
          angle: 0,
        }
        const before = panel()
        selection = {
          index: before.stickers.length,
          initial: before.stickers.length,
          before: snapshot(),
        }
        design.panels[face] = { ...before, stickers: [...before.stickers, sticker] }
      } finally {
        loading = false
      }
      changed(face, false)
    },
    select(region: Face, index: number) {
      if (loading || selection || !design.panels[region].stickers[index]) return
      interrupt()
      face = region
      selection = { index, initial: index, before: snapshot() }
      changed(face, false)
    },
    transform(scale: number, angle: number) {
      if (!selection || !Number.isFinite(scale) || !Number.isFinite(angle)) return
      replaceSticker({
        scale: Math.max(0.01, Math.min(4, scale)),
        angle: Math.max(-180, Math.min(180, angle)),
      })
      changed(face, false)
    },
    finish() {
      if (!selection) return
      interrupt()
      const { index, before } = selection
      selection = undefined
      const previous = face === before.face && before.panels[face].stickers[index]
      const { x, y, scale, angle } = panel().stickers[index]
      if (
        previous &&
        previous.x === x &&
        previous.y === y &&
        previous.scale === scale &&
        previous.angle === angle
      ) {
        rollback(before)
        changed(face, false)
      } else {
        commit(before)
      }
    },
    cancel() {
      if (!selection) return
      interrupt()
      rollback(selection.before)
      selection = undefined
      changed("all", false)
    },
    remove() {
      if (!selection) return
      interrupt()
      const { initial, before } = selection
      const original = before.panels[before.face]
      if (!original.stickers[initial]) return painting.cancel()
      selection = undefined
      rollback(before)
      design.panels[face] = { ...original, stickers: original.stickers.toSpliced(initial, 1) }
      commit(before)
    },
    dispose() {
      listeners.abort()
      interrupt()
      if (selection) rollback(selection.before)
      selection = undefined
      history.dispose()
    },
  }

  canvas.addEventListener("pointerdown", down, { signal })
  canvas.addEventListener("pointermove", move, { signal })
  canvas.addEventListener("pointerup", move, { signal })
  canvas.addEventListener("pointercancel", interrupt, { signal })
  canvas.addEventListener("lostpointercapture", interrupt, { signal })
  canvas.addEventListener("keydown", keydown, { signal, capture: true })
  window.addEventListener("blur", () => interrupt(), { signal })
  return painting
}
