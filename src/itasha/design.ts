import { context2D } from "../dom"

export type Face = "left" | "right" | "top" | "upper"
export const faces: Face[] = ["left", "right", "top", "upper"]
export const dimensions: Record<Face, [number, number]> = {
  left: [1024, 192],
  right: [1024, 192],
  top: [1024, 608],
  upper: [768, 768],
}

export type Sticker = {
  image: HTMLCanvasElement
  x: number
  y: number
  scale: number
  angle: number
}
export type Panel = { paint: HTMLCanvasElement; stickers: Sticker[] }
export type Design = { color: string | null; panels: Record<Face, Panel> }

export function blankCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  return canvas
}

export function createDesign(): Design {
  const panels = {} as Record<Face, Panel>
  for (const face of faces) {
    panels[face] = { paint: blankCanvas(...dimensions[face]), stickers: [] }
  }
  return { color: null, panels }
}

export function drawStickers(ctx: CanvasRenderingContext2D, stickers: Sticker[]) {
  for (const { image, x, y, scale, angle } of stickers) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate((angle * Math.PI) / 180)
    ctx.scale(scale, scale)
    ctx.drawImage(image, -image.width / 2, -image.height / 2)
    ctx.restore()
  }
}

export function compose(design: Design, face: Face, target: HTMLCanvasElement) {
  const panel = design.panels[face]
  const ctx = context2D(target)
  ctx.save()
  ctx.scale(target.width / panel.paint.width, target.height / panel.paint.height)
  // Gallery thumbnails approximate the stock enamel; the model keeps its original materials.
  ctx.fillStyle = design.color ?? "#71764d"
  ctx.fillRect(0, 0, panel.paint.width, panel.paint.height)
  ctx.drawImage(panel.paint, 0, 0)
  drawStickers(ctx, panel.stickers)
  ctx.restore()
}
