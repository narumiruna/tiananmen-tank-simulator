import { afterEach, expect, test, vi } from "vitest"
import { createDesign, dimensions } from "../src/itasha/design"
import { imageDimensions } from "../src/itasha/images"
import { createPainting } from "../src/itasha/painting"
import type { SurfacePoint } from "../src/itasha/wrap"

afterEach(() => vi.unstubAllGlobals())

function studio(
  pick: (x: number, y: number) => SurfacePoint | undefined = (x, y) => ({ face: "left", x, y }),
  canDraw = () => true,
) {
  const arc = vi.fn()
  const lineTo = vi.fn()
  function createElement() {
    const canvas = { getContext: () => ctx }
    let painted = false
    const ctx = {
      canvas,
      arc,
      lineTo,
      beginPath() {},
      moveTo() {},
      stroke() {},
      fill() {},
      save() {},
      restore() {},
      drawImage() {
        painted = true
      },
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, painted ? 255 : 0]) }),
      fillRect() {},
      clearRect() {},
      createRadialGradient: () => ({ addColorStop() {} }),
    }
    return canvas
  }
  vi.stubGlobal("window", new EventTarget())
  vi.stubGlobal("document", { createElement })
  const canvas = Object.assign(new EventTarget() as HTMLCanvasElement, {
    width: 320,
    height: 240,
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => true,
    releasePointerCapture: vi.fn(),
  })
  const changed = vi.fn()
  const design = createDesign()
  const editor = createPainting(canvas, design, changed, { pick, canDraw })
  function pointer(type: string, clientX = 100, pointerId = 1) {
    canvas.dispatchEvent(
      Object.assign(new Event(type), {
        clientX,
        clientY: 70,
        pointerId,
        button: 0,
        isPrimary: true,
      }),
    )
  }
  function keydown(key: string, shiftKey = false) {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key, shiftKey })
    canvas.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { canvas, editor, design, panels: design.panels, changed, pointer, keydown, arc, lineTo }
}

function png(width: number, height: number) {
  const data = new DataView(new ArrayBuffer(24))
  data.setUint32(0, 0x89504e47)
  data.setUint32(4, 0x0d0a1a0a)
  data.setUint32(8, 13)
  data.setUint32(12, 0x49484452)
  data.setUint32(16, width)
  data.setUint32(20, height)
  return new File([data], "test.png", { type: "image/png" })
}

test("a captured stroke uses picked coordinates, includes the release point and commits once", () => {
  const { canvas, editor, panels, pointer, changed, arc, lineTo } = studio((x, y) => ({
    face: "left",
    x: x + 60,
    y: y + 10,
  }))
  const before = panels.left
  expect(changed).not.toHaveBeenCalled()
  pointer("pointerdown")
  expect(canvas.setPointerCapture).toHaveBeenCalledWith(1)
  expect(editor.stroking).toBe(true)
  expect(arc).toHaveBeenCalledWith(160, 80, editor.size / 2, 0, Math.PI * 2)
  pointer("pointermove", 250)
  pointer("pointerup", 550, 2)
  expect(editor.canUndo).toBe(false)
  pointer("pointerup", 550)
  expect(editor.stroking).toBe(false)
  expect(lineTo).toHaveBeenLastCalledWith(610, 80)
  expect(changed.mock.calls.filter(([, dirty]) => dirty)).toEqual([["all", true]])
  expect([canvas.width, canvas.height]).toEqual([320, 240])
  const painted = panels.left
  expect(painted.paint).not.toBe(before.paint)
  editor.undo()
  expect(editor.face).toBe("left")
  expect(panels.left).toBe(before)
  expect(editor.canUndo).toBe(false)
  editor.redo()
  expect(panels.left).toBe(painted)
})

test("restoring the original base is undoable without changing the artwork", () => {
  const { editor, design, panels, pointer, changed } = studio()
  pointer("pointerdown")
  pointer("pointerup")
  const painted = panels.left
  editor.setBase("#112233")
  editor.setBase(null)
  expect(design.color).toBeNull()
  expect(changed).toHaveBeenLastCalledWith("all", true)
  editor.setBase(null)
  editor.undo()
  expect(design.color).toBe("#112233")
  editor.redo()
  expect(design.color).toBeNull()
  expect(panels.left).toBe(painted)
})

test("clear removes paint and stickers across regions in one edit and keeps the base", async () => {
  const { editor, design, panels, pointer, changed } = studio((x, y) => ({ face: "left", x, y }))
  vi.stubGlobal("createImageBitmap", async () => ({ width: 64, height: 64, close() {} }))
  editor.setBase("#112233")
  pointer("pointerdown")
  pointer("pointerup")
  for (const face of ["right", "upper"] as const) {
    await editor.addImage(png(64, 64), { face, x: 50, y: 60 })
    editor.finish()
  }
  const before = { ...panels }
  changed.mockClear()
  editor.clear()
  expect(design.color).toBe("#112233")
  expect(panels.left.paint).not.toBe(before.left.paint)
  expect(panels.right.stickers).toHaveLength(0)
  expect(panels.upper.stickers).toHaveLength(0)
  const cleared = { ...panels }
  editor.clear()
  expect(changed.mock.calls).toEqual([["all", true]])
  editor.undo()
  expect(panels).toEqual(before)
  editor.redo()
  expect(panels).toEqual(cleared)
  expect(design.color).toBe("#112233")
})

test.each(["pointercancel", "lostpointercapture", "blur"])(
  "%s rolls back only the active stroke",
  (type) => {
    const { canvas, editor, panels, pointer } = studio()
    editor.tool = "spray"
    pointer("pointerdown")
    pointer("pointerup")
    const painted = panels.left
    editor.undo()
    pointer("pointerdown")
    if (type === "blur") window.dispatchEvent(new Event("blur"))
    else pointer(type)
    expect(canvas.releasePointerCapture).toHaveBeenCalledWith(1)
    expect(editor.stroking).toBe(false)
    pointer("pointerup")
    expect(editor.canUndo).toBe(false)
    editor.redo()
    expect(panels.left).toBe(painted)
    editor.dispose()
    pointer("pointerdown")
    expect(panels.left).toBe(painted)
  },
)

test("sticker edits are provisional, share image pixels and preserve the previous panel", async () => {
  const { editor, panels, pointer, keydown } = studio()
  const bitmap = { width: 2048, height: 1024, close: vi.fn() }
  vi.stubGlobal("createImageBitmap", async () => bitmap)
  const before = panels.left
  await editor.addImage(png(bitmap.width, bitmap.height))
  expect(bitmap.close).toHaveBeenCalledOnce()
  expect(editor.selected).toBe(0)
  const { image, scale } = panels.left.stickers[0]
  expect(image.width).toBe(1024)
  expect(image.height * scale).toBeLessThanOrEqual(dimensions.left[1])
  expect(panels.left.stickers[0]).toMatchObject({ x: 512, y: 96 })
  editor.transform(1.25, 90)
  pointer("pointerdown")
  pointer("pointerup", 125)
  expect(keydown("ArrowLeft")).toBe(true)
  expect(editor.canUndo).toBe(false)
  editor.finish()
  const saved = panels.left
  expect(saved.paint).toBe(before.paint)
  expect(saved.stickers[0]).toMatchObject({ x: 124, y: 70, scale: 1.25, angle: 90 })
  expect(saved.stickers[0].image).toBe(image)
  expect(keydown("ArrowLeft")).toBe(false)
  editor.select("left", 0)
  editor.transform(0.5, -45)
  editor.cancel()
  expect(panels.left).toBe(saved)
  editor.select("left", 0)
  editor.transform(1, -45)
  editor.finish()
  expect(saved.stickers[0].angle).toBe(90)
  editor.undo()
  expect(panels.left).toBe(saved)
  editor.select("left", 0)
  editor.remove()
  expect(editor.canRedo).toBe(false)
  expect(panels.left.stickers).toHaveLength(0)
  editor.undo()
  expect(panels.left).toBe(saved)
  editor.undo()
  expect(panels.left).toBe(before)
})

test("sticker placement, sizing and arrow nudges use the picked region, not the viewport", async () => {
  const { editor, panels, keydown, changed } = studio()
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1024, height: 1024, close() {} }))
  await editor.addImage(png(1024, 1024), { face: "upper", x: 0, y: 765 })
  expect(editor.face).toBe("upper")
  expect(panels.upper.stickers[0]).toMatchObject({ x: 0, y: 765, scale: 0.6 })
  expect(keydown("ArrowRight", true)).toBe(true)
  expect(keydown("ArrowDown", true)).toBe(true)
  expect(panels.upper.stickers[0]).toMatchObject({ x: 10, y: 768 })
  editor.cancel()
  expect(panels.upper.stickers).toHaveLength(0)
  expect(editor.canUndo).toBe(false)
  expect(changed.mock.calls.every(([, dirty]) => !dirty)).toBe(true)
})

test("canvas arrows nudge only while the preview accepts placement", async () => {
  let drawing = false
  const { editor, panels, keydown } = studio(undefined, () => drawing)
  vi.stubGlobal("createImageBitmap", async () => ({ width: 64, height: 64, close() {} }))
  await editor.addImage(png(64, 64), { face: "upper", x: 384, y: 0.5 })
  const original = panels.upper
  expect(keydown("ArrowRight")).toBe(false)
  expect(keydown("ArrowDown", true)).toBe(false)
  expect(panels.upper).toBe(original)
  drawing = true
  expect(keydown("ArrowRight")).toBe(true)
  expect(keydown("ArrowUp", true)).toBe(true)
  expect(panels.upper.stickers[0]).toMatchObject({ x: 385, y: 0 })
})

test("a 3D stroke wraps onto the deck, breaks across gaps and undoes as one edit", () => {
  const { pointer, panels, editor, lineTo } = studio((x) => {
    if (x === 0) return
    if (x === 1) return { face: "left", x: 112, y: 4 }
    if (x === 2) return { face: "top", x: 117, y: 604 }
    return { face: "upper", x: 410, y: 221 }
  })
  const original = { ...panels }
  pointer("pointerdown", 0)
  expect(editor.canUndo).toBe(false)
  pointer("pointerdown", 1)
  pointer("pointermove", 2)
  expect(lineTo).toHaveBeenCalledWith(117, -4)
  expect(lineTo).toHaveBeenCalledWith(117, 604)
  lineTo.mockClear()
  pointer("pointermove", 0)
  pointer("pointerup", 3)
  expect(lineTo).not.toHaveBeenCalled()
  expect(panels.right).toBe(original.right)
  for (const face of ["left", "top", "upper"] as const)
    expect(panels[face].paint).not.toBe(original[face].paint)
  const painted = { ...panels }
  editor.undo()
  expect(panels).toEqual(original)
  expect(editor.canUndo).toBe(false)
  editor.redo()
  expect(panels).toEqual(painted)
})

test("moving a sticker between surfaces preserves its image, selection and history", async () => {
  const { pointer, panels, editor } = studio((x) => ({
    face: x === 1 ? "right" : "upper",
    x: 155,
    y: 80,
  }))
  vi.stubGlobal("createImageBitmap", async () => ({ width: 64, height: 64, close() {} }))
  await editor.addImage(png(64, 64))
  editor.finish()
  const sticker = panels.left.stickers[0]
  await editor.addImage(png(64, 64), { face: "right", x: 50, y: 80 })
  editor.finish()
  const other = panels.right.stickers[0]
  editor.select("left", 0)
  expect(editor.face).toBe("left")
  pointer("pointerdown", 1)
  expect(editor.selected).toBe(1)
  pointer("pointermove", 2)
  pointer("pointercancel", 2)
  expect(editor.face).toBe("left")
  expect(editor.selected).toBe(0)
  expect(panels.left.stickers[0]).toBe(sticker)
  expect(panels.upper.stickers).toHaveLength(0)
  pointer("pointerdown", 1)
  pointer("pointerup", 2)
  editor.finish()
  expect(panels.left.stickers).toHaveLength(0)
  expect(panels.right.stickers).toEqual([other])
  expect(panels.upper.stickers[0].image).toBe(sticker.image)
  editor.undo()
  expect(panels.left.stickers[0]).toBe(sticker)
  expect(panels.upper.stickers).toHaveLength(0)
})

test("a wheel gesture cannot spill onto another wheel or its surroundings", async () => {
  const { pointer, panels, editor } = studio((x, y) => ({
    face: x === 1 ? "wheelL2" : x === 2 ? "wheelL3" : "left",
    x: 80,
    y,
  }))
  const before = { ...panels }
  pointer("pointerdown", 1)
  pointer("pointermove", 2)
  pointer("pointerup", 3)
  expect(panels.wheelL2).not.toBe(before.wheelL2)
  expect(panels.wheelL3).toBe(before.wheelL3)
  expect(panels.left).toBe(before.left)
  editor.undo()
  expect(panels).toEqual(before)
  editor.redo()
  expect(panels.wheelL2).not.toBe(before.wheelL2)
  vi.stubGlobal("createImageBitmap", async () => ({ width: 64, height: 64, close() {} }))
  await editor.addImage(png(64, 64))
  pointer("pointerdown", 1)
  pointer("pointerup", 2)
  editor.transform(0.5, 45)
  editor.finish()
  expect(panels.wheelL2.stickers[0]).toMatchObject({ x: 80, y: 70, scale: 0.5, angle: 45 })
  expect(panels.wheelL3).toBe(before.wheelL3)
  editor.undo()
  expect(panels.wheelL2.stickers).toHaveLength(0)
  editor.redo()
  expect(panels.wheelL2.stickers[0].angle).toBe(45)
})

test("barrel strokes cross the short way over the seam and stop at the turret", () => {
  const height = dimensions.barrel[1]
  const { pointer, panels, lineTo } = studio((x) => ({
    face: x === 3 ? "upper" : "barrel",
    x: 80,
    y: x === 1 ? height - 2 : 2,
  }))
  const before = panels.upper
  pointer("pointerdown", 1)
  pointer("pointermove", 2)
  pointer("pointerup", 3)
  expect(lineTo).toHaveBeenCalledWith(80, height + 2)
  expect(lineTo).toHaveBeenCalledWith(80, 2)
  expect(panels.upper).toBe(before)
})

test("history drops old canvases at the byte limit and caps small edits separately", () => {
  const { editor, pointer } = studio((x, y) => ({ face: "top", x, y }))
  for (let i = 0; i < 40; i++) {
    pointer("pointerdown")
    pointer("pointerup")
  }
  let steps = 0
  while (editor.canUndo) {
    editor.undo()
    steps++
  }
  const pixels =
    1024 * (dimensions.top[1] * (steps + 1) + dimensions.left[1] * 2) +
    dimensions.upper[0] * dimensions.upper[1] +
    dimensions.barrel[0] * dimensions.barrel[1] +
    12 * dimensions.wheelL0[0] * dimensions.wheelL0[1]
  expect(steps).toBeGreaterThan(0)
  expect(pixels * 4).toBeLessThanOrEqual(32 * 1024 ** 2)
  for (let i = 0; i < 40; i++) editor.setBase(i % 2 ? "#112233" : "#445566")
  for (let i = 0; i < 32; i++) editor.undo()
  expect(editor.canUndo).toBe(false)
})

test("image preflight skips JPEG metadata and reads packed WebP dimensions", () => {
  const jpeg = new Uint8Array([255, 216, 255, 225, 0, 4, 0, 0, 255, 194, 0, 17, 8, 1, 44, 2, 0])
  expect(imageDimensions(new DataView(jpeg.buffer), "image/jpeg")).toEqual([512, 300])
  const webp = new DataView(new ArrayBuffer(30))
  webp.setUint32(0, 0x52494646)
  webp.setUint32(8, 0x57454250)
  webp.setUint32(12, 0x5650384c)
  webp.setUint32(21, (299 << 14) | 511, true)
  expect(imageDimensions(webp, "image/webp")).toEqual([512, 300])
})

test("invalid and oversized files do not replace the draft or start an unsafe decode", async () => {
  const { editor, panels, changed } = studio()
  const decode = vi.fn().mockRejectedValue(new Error("decoder failed"))
  vi.stubGlobal("createImageBitmap", decode)
  const original = panels.left
  await expect(editor.addImage(new File(["not png"], "bad.png"))).rejects.toThrow("invalidImage")
  await expect(editor.addImage(png(4096, 4097))).rejects.toThrow("largeImage")
  expect(decode).not.toHaveBeenCalled()
  await expect(editor.addImage(png(4096, 4096))).rejects.toThrow("invalidImage")
  expect(decode).toHaveBeenCalledOnce()
  expect(panels.left).toBe(original)
  expect(changed).not.toHaveBeenCalled()
})

test("sticker limits apply to the entire design, and cancelling an import frees its space", async () => {
  const { editor, panels } = studio()
  const decode = vi.fn(async () => ({ width: 4096, height: 4096, close() {} }))
  vi.stubGlobal("createImageBitmap", decode)
  const image = png(4096, 4096)
  for (const face of ["left", "right", "top"] as const) {
    await editor.addImage(image, { face, x: 100, y: 80 })
    editor.finish()
  }
  await editor.addImage(image)
  editor.cancel()
  await editor.addImage(image)
  editor.finish()
  await expect(editor.addImage(png(1, 1))).rejects.toThrow("largeImage")
  expect(decode).toHaveBeenCalledTimes(5)
  expect(panels.top.stickers).toHaveLength(2)
})
