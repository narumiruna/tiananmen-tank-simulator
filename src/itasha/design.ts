import { context2D } from "../dom"

export type Face = "left" | "right" | "top"
export const faces: Face[] = ["left", "right", "top"]
export const dimensions: Record<Face, [number, number]> = {
  left: [1024, 192],
  right: [1024, 192],
  top: [1024, 608],
}

export type Sticker = {
  image: HTMLCanvasElement
  x: number
  y: number
  scale: number
  angle: number
}
export type Panel = { paint: HTMLCanvasElement; stickers: Sticker[] }
export type Design = { color: string; panels: Record<Face, Panel> }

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
  return { color: "#527882", panels }
}

// The editor, thumbnails and vehicle all composite the same printable rectangle.
export function compose(design: Design, face: Face, target: HTMLCanvasElement) {
  const { paint, stickers } = design.panels[face]
  const ctx = context2D(target)
  ctx.save()
  ctx.scale(target.width / paint.width, target.height / paint.height)
  ctx.fillStyle = design.color
  ctx.fillRect(0, 0, paint.width, paint.height)
  ctx.drawImage(paint, 0, 0)
  for (const { image, x, y, scale, angle } of stickers) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate((angle * Math.PI) / 180)
    ctx.scale(scale, scale)
    ctx.drawImage(image, -image.width / 2, -image.height / 2)
    ctx.restore()
  }
  ctx.restore()
}
