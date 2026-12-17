import { context2D } from "../dom.ts"

export const shellFaces = ["left", "right", "top", "upper"] as const
// Match the sorted GLB nodes and the gameplay instance order, rear to front.
export const wheelFaces = [
  "wheelL0",
  "wheelL1",
  "wheelL2",
  "wheelL3",
  "wheelL4",
  "wheelL5",
  "wheelR0",
  "wheelR1",
  "wheelR2",
  "wheelR3",
  "wheelR4",
  "wheelR5",
] as const
export type WheelFace = (typeof wheelFaces)[number]
export const faces = [...shellFaces, "barrel", ...wheelFaces] as const
export type Face = (typeof faces)[number]
export function isShell(face: Face) {
  return shellFaces.some((part) => part === face)
}

export const wheelsPerSide = wheelFaces.length / 2
export const wheelSize = 160
export const dimensions: Record<Face, [number, number]> = {
  left: [1024, 192],
  right: [1024, 192],
  top: [1024, 608],
  upper: [768, 768],
  barrel: [768, 160],
  ...(Object.fromEntries(wheelFaces.map((face) => [face, [wheelSize, wheelSize]])) as Record<
    WheelFace,
    [number, number]
  >),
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

export function drawStickers(ctx: CanvasRenderingContext2D, stickers: Sticker[], wrapHeight = 0) {
  for (const { image, x, y, scale, angle } of stickers) {
    // On the barrel, show one turn of the image around its center, including
    // the portion that crosses the seam. Keep each sticker's stacking order.
    for (const offset of wrapHeight ? [-wrapHeight, 0, wrapHeight] : [0]) {
      ctx.save()
      ctx.translate(x, y + offset)
      if (wrapHeight) {
        ctx.beginPath()
        ctx.rect(-x, -wrapHeight / 2, dimensions.barrel[0], wrapHeight)
        ctx.clip()
      }
      ctx.rotate((angle * Math.PI) / 180)
      ctx.scale(scale, scale)
      ctx.drawImage(image, -image.width / 2, -image.height / 2)
      ctx.restore()
    }
  }
}

export function compose(design: Design, face: Face, target: HTMLCanvasElement) {
  const panel = design.panels[face]
  const ctx = context2D(target)
  ctx.save()
  ctx.scale(target.width / panel.paint.width, target.height / panel.paint.height)
  // Gallery thumbnails approximate the stock enamel; the model keeps its original materials.
  ctx.fillStyle = (isShell(face) ? design.color : null) ?? "#71764d"
  ctx.fillRect(0, 0, panel.paint.width, panel.paint.height)
  ctx.drawImage(panel.paint, 0, 0)
  drawStickers(ctx, panel.stickers, face === "barrel" ? panel.paint.height : 0)
  ctx.restore()
}
