import { type Design, dimensions, type Face, faces } from "../itasha/design"
import type { createPainting } from "../itasha/painting"
import type { createPreview } from "../itasha/preview"

type Painting = ReturnType<typeof createPainting>
type Args = Record<string, unknown>

function number(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Expected a number from ${min} to ${max}.`)
  }
  return value
}

function color(value: unknown) {
  if (typeof value !== "string" || !/^#[\da-f]{6}$/i.test(value)) throw new Error("Use #RRGGBB.")
  return value.toLowerCase()
}

function faceOf(args: Args) {
  const face = faces.find((face) => face === args.face)
  if (!face) throw new Error(`Choose one of: ${faces.join(", ")}.`)
  return face
}

function point(face: Face, { x, y }: Args) {
  const [width, height] = dimensions[face]
  return { face, x: number(x, 0, width), y: number(y, 0, height) }
}

function describe(design: Design, painting: Painting) {
  return {
    color: design.color,
    dimensions,
    canUndo: painting.canUndo,
    canRedo: painting.canRedo,
    editingSticker: painting.selected,
    stickers: faces.flatMap((face) =>
      design.panels[face].stickers.map(({ image, ...placement }, index) => ({
        face,
        index,
        width: image.width,
        height: image.height,
        ...placement,
      })),
    ),
  }
}

export async function editDesign(
  tool: string,
  args: Args,
  root: HTMLElement,
  preview: Awaited<ReturnType<typeof createPreview>>,
  design: Design,
  painting: Painting,
) {
  if (tool === "itasha_get_design") return describe(design, painting)
  if (
    !painting.draw ||
    !painting.position ||
    root.inert ||
    root.querySelector("dialog[open]") ||
    painting.stroking ||
    painting.selected !== null
  ) {
    throw new Error("Finish the current gesture, sticker edit or dialog first.")
  }
  switch (tool) {
    case "itasha_set_color":
      painting.setBase(args.color === "stock" ? null : color(args.color))
      break
    case "itasha_set_view": {
      const view = args.view
      if (view !== "full" && view !== "detail" && view !== "side" && view !== "top") {
        throw new Error("Unknown view.")
      }
      preview.orient(view)
      break
    }
    case "itasha_undo":
      if (!painting.canUndo) throw new Error("Nothing to undo.")
      painting.undo()
      break
    case "itasha_redo":
      if (!painting.canRedo) throw new Error("Nothing to redo.")
      painting.redo()
      break
    case "itasha_draw": {
      const face = faceOf(args)
      if (!Array.isArray(args.points) || !args.points.length || args.points.length > 256) {
        throw new Error("Use 1–256 points.")
      }
      const points = args.points.map((p) => point(face, p))
      painting.draw(points, {
        tool: "round",
        color: color(args.color),
        size: number(args.size, 1, 144),
        opacity: number(args.opacity ?? 1, 0.01, 1),
      })
      break
    }
    case "itasha_add_sticker": {
      const initial = point(faceOf(args), args)
      if (typeof args.image !== "string") throw new Error("Missing image.")
      const bytes = Uint8Array.from(atob(args.image), (char) => char.charCodeAt(0))
      root.inert = true
      try {
        await painting.addImage(new File([bytes], "sticker"), initial)
        painting.finish()
      } finally {
        root.inert = false
      }
      break
    }
    case "itasha_transform_sticker": {
      const face = faceOf(args)
      const index = number(args.index, 0, 31)
      const sticker = design.panels[face].stickers[index]
      if (!sticker) throw new Error("Sticker not found. Refresh itasha_get_design.")
      const { x, y } = point(face, { ...sticker, ...args })
      const scale = number(args.scale ?? sticker.scale, 0.01, 4)
      const angle = number(args.angle ?? sticker.angle, -180, 180)
      painting.select(face, index)
      painting.position(x, y)
      painting.transform(scale, angle)
      painting.finish()
      break
    }
    default:
      throw new Error("Unknown game tool.")
  }
  return describe(design, painting)
}
