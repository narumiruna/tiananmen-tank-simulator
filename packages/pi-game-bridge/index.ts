import { readFile, realpath, stat } from "node:fs/promises"
import { isAbsolute, relative, resolve, sep } from "node:path"
import { StringEnum } from "@earendil-works/pi-ai"
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { Type } from "typebox"
import { faces } from "../../src/itasha/design.ts"
import { connectGame } from "./connection.ts"
import { endpointFile } from "./endpoint.ts"

const face = StringEnum([...faces])
const x = Type.Number({ minimum: 0, description: "Panel pixels from the left" })
const y = Type.Number({ minimum: 0, description: "Panel pixels from the top" })
const color = Type.String({ pattern: "^#[0-9a-fA-F]{6}$" })
const empty = Type.Object({})

const tools = {
  game_get_state: [
    "Read the open game's mode, progress, dialogs and recent runtime errors.",
    empty,
  ],
  game_get_render_stats: [
    "Inspect Three.js frame rate, draw calls, triangles and resource counts.",
    empty,
  ],
  game_capture_frame: ["Capture the current game or Itasha 3D canvas (no HTML overlays).", empty],
  itasha_get_design: ["Read draft color, panel sizes, sticker indices and undo state.", empty],
  itasha_set_color: [
    "Set the draft base color to #RRGGBB or stock.",
    Type.Object({
      color: Type.String({ pattern: "^(stock|#[0-9a-fA-F]{6})$" }),
    }),
  ],
  itasha_set_view: [
    "Orient the studio preview before capturing a frame.",
    Type.Object({
      view: StringEnum(["full", "detail", "side", "top"]),
    }),
  ],
  itasha_draw: [
    "Draw one undoable round stroke in panel pixels. Check itasha_get_design for dimensions.",
    Type.Object({
      face,
      color,
      size: Type.Number({ minimum: 1, maximum: 144 }),
      opacity: Type.Optional(Type.Number({ minimum: 0.01, maximum: 1 })),
      points: Type.Array(Type.Object({ x, y }), { minItems: 1, maxItems: 256 }),
    }),
  ],
  itasha_add_sticker: [
    "Add a project PNG, JPEG or WebP at the specified panel center point.",
    Type.Object({
      path: Type.String({ description: "Image path relative to the project root" }),
      face,
      x,
      y,
    }),
  ],
  itasha_transform_sticker: [
    "Adjust an existing sticker by face and zero-based index. Values are absolute.",
    Type.Object({
      face,
      index: Type.Integer({ minimum: 0, maximum: 31 }),
      x: Type.Optional(x),
      y: Type.Optional(y),
      scale: Type.Optional(Type.Number({ minimum: 0.01, maximum: 4, description: "1 = 100%" })),
      angle: Type.Optional(Type.Number({ minimum: -180, maximum: 180, description: "Degrees" })),
    }),
  ],
  itasha_undo: ["Undo the last draft edit, including manual edits.", empty],
  itasha_redo: ["Redo the last undone draft edit.", empty],
} as const

async function sticker(root: string, path: string) {
  const file = await realpath(resolve(root, path))
  const local = relative(await realpath(root), file)
  if (isAbsolute(local) || local.startsWith(`..${sep}`) || !/\.(png|jpe?g|webp)$/i.test(local)) {
    throw new Error("Choose a PNG, JPEG or WebP inside the project.")
  }
  const info = await stat(file)
  if (!info.isFile() || info.size > 12 * 1024 ** 2) throw new Error("Choose a file up to 12 MiB.")
  return readFile(file, "base64")
}

export default function game(pi: ExtensionAPI) {
  let connection: ReturnType<typeof connectGame> | undefined
  pi.on("session_start", (_event, ctx) => {
    connection = connectGame(endpointFile(ctx.cwd), (text, error) => {
      if (!ctx.hasUI) return
      ctx.ui.setStatus("game", text)
      if (error) ctx.ui.notify("Game runtime error. Inspect game_get_state for details.", "warning")
    })
  })
  pi.on("session_shutdown", () => {
    connection?.close()
    connection = undefined
  })

  for (const [name, [description, parameters]] of Object.entries(tools)) {
    pi.registerTool({
      name,
      label: name,
      description,
      parameters,
      executionMode: "sequential",
      async execute(_id, params, signal, _update, ctx) {
        if (!connection) throw new Error("No game connection.")
        const args =
          name === "itasha_add_sticker" && "path" in params
            ? {
                face: params.face,
                x: params.x,
                y: params.y,
                image: await sticker(ctx.cwd, params.path),
              }
            : params
        const result = await connection.call(name, args, signal)
        if (name === "game_capture_frame" && typeof result.jpeg === "string") {
          return {
            content: [{ type: "image", mimeType: "image/jpeg", data: result.jpeg }],
            details: undefined,
          }
        }
        return { content: [{ type: "text", text: JSON.stringify(result) }], details: result }
      },
    })
  }
}
