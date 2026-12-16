import type { Design, Face, Panel } from "./design"

type Entry = { face: Face; panel: Panel } | { face: "all"; color: string }

// Each edit replaces a panel or the base color. Count shared, immutable canvases
// once, even when every entry transforms the same set of stickers.
function retainedBytes(entries: Entry[], design: Design) {
  const images = new Set<HTMLCanvasElement>()
  function include(panel: Panel) {
    images.add(panel.paint)
    for (const sticker of panel.stickers) images.add(sticker.image)
  }
  for (const panel of Object.values(design.panels)) include(panel)
  for (const entry of entries) if (entry.face !== "all") include(entry.panel)
  let bytes = 0
  for (const image of images) bytes += image.width * image.height * 4
  return bytes
}

export function createHistory(design: Design) {
  const past: Entry[] = []
  const future: Entry[] = []

  // Moving an entry between stacks only swaps snapshots, so it cannot grow the budget.
  function move(from: Entry[], to: Entry[]) {
    const entry = from.pop()
    if (!entry) return
    const { face } = entry
    if (face === "all") {
      to.push({ face, color: design.color })
      design.color = entry.color
    } else {
      to.push({ face, panel: design.panels[face] })
      design.panels[face] = entry.panel
    }
    return face
  }

  return {
    get canUndo() {
      return past.length > 0
    },
    get canRedo() {
      return future.length > 0
    },
    record(entry: Entry) {
      future.length = 0
      past.push(entry)
      while (past.length > 32 || retainedBytes(past, design) > 32 * 1024 ** 2) past.shift()
    },
    undo: () => move(past, future),
    redo: () => move(future, past),
    dispose() {
      past.length = 0
      future.length = 0
    },
  }
}
