import { context2D } from "../dom"
import { blankCanvas, createDesign, dimensions } from "./design"

export const winnieId = "builtin:winnie"

type Face = "top" | "upper"
const sources: Partial<Record<Face, HTMLImageElement>> = {}

export async function winnieDesign() {
  const design = createDesign()
  design.color = "#ffbb3d"
  async function addSticker(face: Face) {
    let source = sources[face]
    if (!source) {
      source = new Image()
      source.src = `${import.meta.env.BASE_URL}textures/winnie-${face}.webp`
      await source.decode()
      sources[face] = source
    }
    const image = blankCanvas(source.naturalWidth, source.naturalHeight)
    context2D(image).drawImage(source, 0, 0)
    const [width, height] = dimensions[face]
    design.panels[face].stickers.push({ image, x: width / 2, y: height / 2, scale: 1, angle: 0 })
  }
  // The full-width top sticker wraps over both sides of the hull.
  await Promise.all([addSticker("top"), addSticker("upper")])
  return design
}
