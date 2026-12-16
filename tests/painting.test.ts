import { afterEach, expect, test, vi } from "vitest"
import { createDesign, dimensions } from "../src/itasha/design"
import { imageDimensions } from "../src/itasha/images"
import { createPainting } from "../src/itasha/painting"

afterEach(() => vi.unstubAllGlobals())

function studio() {
  const arc = vi.fn()
  const lineTo = vi.fn()
  function createElement() {
    const canvas = Object.assign(new EventTarget(), {
      getBoundingClientRect: () => ({ left: 20, top: 30, width: 512, height: 96 }),
      setPointerCapture() {},
      hasPointerCapture: () => false,
      getContext: () => ctx,
    })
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
      scale() {},
      rotate() {},
      translate() {},
      drawImage() {},
      fillRect() {},
      clearRect() {},
      createRadialGradient: () => ({ addColorStop() {} }),
    }
    return canvas as unknown as HTMLCanvasElement
  }
  vi.stubGlobal("window", new EventTarget())
  vi.stubGlobal("document", { createElement })
  const canvas = createElement()
  const changed = vi.fn()
  const design = createDesign()
  const editor = createPainting(canvas, design, changed)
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
  return { canvas, editor, panels: design.panels, changed, pointer, arc, lineTo }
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

test("a captured stroke uses panel coordinates, includes the release point and commits once", () => {
  const { editor, panels, pointer, changed, arc, lineTo } = studio()
  const before = panels.left
  expect(changed).not.toHaveBeenCalled()
  pointer("pointerdown")
  expect(arc).toHaveBeenCalledWith(160, 80, editor.size / 2, 0, Math.PI * 2)
  pointer("pointermove", 250)
  pointer("pointerup", 550, 2)
  expect(editor.canUndo).toBe(false)
  pointer("pointerup", 550)
  expect(lineTo).toHaveBeenLastCalledWith(1060, 80)
  expect(changed.mock.calls.filter(([, dirty]) => dirty)).toEqual([["left", true]])
  const painted = panels.left
  expect(painted.paint).not.toBe(before.paint)
  editor.setFace("top")
  editor.undo()
  expect(editor.face).toBe("left")
  expect(panels.left).toBe(before)
  expect(editor.canUndo).toBe(false)
  editor.redo()
  expect(panels.left).toBe(painted)
  editor.setBase("#112233")
  expect(changed).toHaveBeenLastCalledWith("all", true)
  expect(panels.left).toBe(painted)
})

test.each(["pointercancel", "lostpointercapture"])(
  "%s rolls back only the active stroke",
  (type) => {
    const { editor, panels, pointer } = studio()
    editor.tool = "spray"
    pointer("pointerdown")
    pointer("pointerup")
    const painted = panels.left
    editor.undo()
    pointer("pointerdown")
    pointer(type)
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
  const { editor, panels, pointer, canvas } = studio()
  const bitmap = { width: 2048, height: 1024, close: vi.fn() }
  vi.stubGlobal("createImageBitmap", async () => bitmap)
  const before = panels.left
  await editor.addImage(png(bitmap.width, bitmap.height))
  expect(bitmap.close).toHaveBeenCalledOnce()
  expect(editor.selected).toBe(0)
  const { image, scale } = panels.left.stickers[0]
  expect(image.width).toBe(1024)
  expect(image.height * scale).toBeLessThanOrEqual(canvas.height)
  editor.transform(1.25, 90)
  pointer("pointerdown")
  pointer("pointerup", 125)
  canvas.dispatchEvent(Object.assign(new Event("keydown"), { key: "ArrowLeft" }))
  expect(editor.canUndo).toBe(false)
  editor.finish()
  const saved = panels.left
  expect(saved.paint).toBe(before.paint)
  expect(saved.stickers[0]).toMatchObject({ x: 561, scale: 1.25, angle: 90 })
  expect(saved.stickers[0].image).toBe(image)
  editor.select(0)
  editor.transform(0.5, -45)
  editor.cancel()
  expect(panels.left).toBe(saved)
  editor.select(0)
  editor.transform(1, -45)
  editor.finish()
  expect(saved.stickers[0].angle).toBe(90)
  editor.undo()
  expect(panels.left).toBe(saved)
  editor.select(0)
  editor.remove()
  expect(editor.canRedo).toBe(false)
  expect(panels.left.stickers).toHaveLength(0)
  editor.undo()
  editor.clear()
  expect(panels.left.stickers).toHaveLength(0)
  expect(panels.left.paint).not.toBe(saved.paint)
  editor.undo()
  expect(panels.left).toBe(saved)
  editor.undo()
  expect(panels.left).toBe(before)
})

test("history drops old canvases at the byte limit and caps small edits separately", () => {
  const { editor, pointer } = studio()
  editor.setFace("top")
  for (let i = 0; i < 40; i++) {
    pointer("pointerdown")
    pointer("pointerup")
  }
  let steps = 0
  while (editor.canUndo) {
    editor.undo()
    steps++
  }
  const pixels = 1024 * (dimensions.top[1] * (steps + 1) + dimensions.left[1] * 2)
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
    editor.setFace(face)
    await editor.addImage(image)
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
