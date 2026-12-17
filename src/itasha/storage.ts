import { context2D } from "../dom"
import {
  blankCanvas,
  compose,
  createDesign,
  type Design,
  dimensions,
  type Face,
  faces,
  type Sticker,
  shellFaces,
  wheelFaces,
  wheelsPerSide,
} from "./design"
import { imageDimensions, stickerCount, stickerEdge, stickerPixels } from "./images"
import { winnieDesign, winnieId } from "./winnie"

export type GarageView = "ring" | "strip" | "wall"
export type Summary = { id: string; name: string; thumbnail: Blob; poster?: Blob }
type LayerSticker<T> = Omit<Sticker, "image"> & { image: T }
type Layers<T> = {
  color: Design["color"]
  panels: Record<Face, { paint: T; stickers: LayerSticker<T>[] }>
}

function databaseName() {
  const path = location.pathname.replace(/\/index\.html$/, "/").replace(/\/+$/, "")
  return `tiananmen-tank-simulator.itasha.v1:${path || "/"}`
}

function openDatabase(name: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => {
      for (const store of ["designs", "summaries", "settings"]) {
        request.result.createObjectStore(store)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(new Error("Storage blocked"))
    }
  })
}

// Queue requests synchronously. Even a successful put can still be rolled back at commit.
async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  queue: (tx: IDBTransaction) => T,
  name = databaseName(),
) {
  const db = await openDatabase(name)
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode)
      tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted"))
      try {
        const result = queue(tx)
        tx.oncomplete = () => resolve(result)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  } finally {
    db.close()
  }
}

function isGarageView(value: unknown): value is GarageView {
  return value === "ring" || value === "strip" || value === "wall"
}

// Preserve selection order even if opening a connection is slow. Never queue design saves here.
let viewWrite = Promise.resolve()

export async function garageView(): Promise<GarageView> {
  try {
    const name = databaseName()
    await viewWrite
    const request = await transaction(
      ["settings"],
      "readonly",
      (tx) => tx.objectStore("settings").get("garageView"),
      name,
    )
    return isGarageView(request.result) ? request.result : "ring"
  } catch {
    return "ring"
  }
}

export async function saveGarageView(view: GarageView): Promise<void> {
  if (!isGarageView(view)) return
  const name = databaseName()
  viewWrite = viewWrite.then(async () => {
    try {
      await transaction(
        ["settings"],
        "readwrite",
        (tx) => tx.objectStore("settings").put(view, "garageView"),
        name,
      )
    } catch {
      // Preferences are optional. A failed write must not block the next choice.
    }
  })
  return viewWrite
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))))
  })
}

async function thumbnail(design: Design) {
  const width = dimensions.left[0] / 4
  const height = (face: Face) => (dimensions[face][1] * width) / dimensions[face][0]
  const size = Math.floor(width / wheelsPerSide)
  const panels = [...shellFaces, "barrel"] as const
  const canvas = blankCanvas(width, panels.reduce((sum, face) => sum + height(face), 0) + 2 * size)
  const ctx = context2D(canvas)
  let y = 0
  for (const face of panels) {
    const panel = blankCanvas(width, height(face))
    compose(design, face, panel)
    ctx.drawImage(panel, 0, y)
    y += panel.height
  }
  for (const [index, face] of wheelFaces.entries()) {
    const panel = blankCanvas(size, size)
    compose(design, face, panel)
    ctx.drawImage(
      panel,
      (index % wheelsPerSide) * size,
      y + Math.floor(index / wheelsPerSide) * size,
    )
  }
  return png(canvas)
}

// Only the image representation changes between an editable design and a saved record.
async function mapLayers<From, To>(
  design: Layers<From>,
  convert: (image: From, face?: Face) => Promise<To>,
  blank?: (face: Face) => To,
): Promise<Layers<To>> {
  const { color } = design
  if (color !== null && (typeof color !== "string" || !/^#[\da-f]{6}$/i.test(color))) {
    throw new Error("Invalid color")
  }
  const panels = {} as Layers<To>["panels"]
  let count = 0
  async function convertSticker({ image, x, y, scale, angle }: LayerSticker<From>) {
    if (
      ![x, y, scale, angle].every(Number.isFinite) ||
      scale < 0.01 ||
      scale > 4 ||
      Math.abs(angle) > 180
    ) {
      throw new Error("Invalid transform")
    }
    return { image: await convert(image), x, y, scale, angle }
  }
  await Promise.all(
    faces.map(async (face) => {
      const panel = design.panels[face]
      // Only the three original panels are mandatory in older saves.
      if (panel === undefined && blank && face !== "left" && face !== "right" && face !== "top") {
        panels[face] = { paint: blank(face), stickers: [] }
        return
      }
      if (!Array.isArray(panel.stickers)) throw new Error("Invalid stickers")
      count += panel.stickers.length
      if (count > stickerCount) throw new Error("Too many stickers")
      const [paint, stickers] = await Promise.all([
        convert(panel.paint, face),
        Promise.all(Array.from(panel.stickers, convertSticker)),
      ])
      panels[face] = { paint, stickers }
    }),
  )
  return { color, panels }
}

function summary(id: string, name: string, thumbnail: Blob, poster?: Blob | null): Summary {
  return poster instanceof Blob ? { id, name, thumbnail, poster } : { id, name, thumbnail }
}

export async function saveDesign(
  id: string | null,
  name: string,
  design: Design,
  apply: boolean,
  poster?: Blob | null,
) {
  if (id === winnieId) throw new Error("Cannot overwrite a built-in design")
  const database = databaseName()
  const key = id ?? crypto.getRandomValues(new Uint32Array(4)).join("-")
  const [data, preview] = await Promise.all([mapLayers(design, png), thumbnail(design)])
  let triedPoster = false
  function commit(image?: Blob | null) {
    return transaction(
      ["designs", "summaries", "settings"],
      "readwrite",
      (tx) => {
        const designs = tx.objectStore("designs")
        if (id === null) designs.add(data, key)
        else designs.put(data, key)
        const summaries = tx.objectStore("summaries")
        triedPoster = image instanceof Blob
        summaries.put(summary(key, name, preview, image), key)
        if (apply) tx.objectStore("settings").put(key, "active")
      },
      database,
    )
  }
  try {
    await commit(poster)
  } catch (error) {
    if (!triedPoster || !(error instanceof DOMException) || error.name !== "QuotaExceededError") {
      throw error
    }
    // Quota can fail at commit. Retry the same atomic save once without the optional image.
    await commit()
  }
  return key
}

export async function gallery() {
  const { summaries, selected } = await transaction(
    ["summaries", "settings"],
    "readonly",
    (tx) => ({
      summaries: tx.objectStore("summaries").getAll(),
      selected: tx.objectStore("settings").get("active"),
    }),
  )
  const items: Summary[] = []
  for (const item of summaries.result) {
    if (
      typeof item?.id === "string" &&
      item.id !== winnieId &&
      typeof item.name === "string" &&
      item.thumbnail instanceof Blob
    ) {
      items.push(summary(item.id, item.name, item.thumbnail, item.poster))
    }
  }
  const active =
    selected.result === winnieId
      ? winnieId
      : (items.find(({ id }) => id === selected.result)?.id ?? null)
  return { items, active }
}

export async function activate(id: string | null) {
  // Validate the saved layers, then recheck the key in case another tab deleted it during decode.
  if (id !== null) await loadDesign(id)
  await transaction(["designs", "settings"], "readwrite", (tx) => {
    const settings = tx.objectStore("settings")
    if (id === null) {
      settings.delete("active")
      return
    }
    if (id === winnieId) {
      settings.put(id, "active")
      return
    }
    const key = tx.objectStore("designs").getKey(id)
    key.onsuccess = () => {
      if (key.result === undefined) tx.abort()
      else settings.put(id, "active")
    }
  })
}

export async function deleteDesign(id: string) {
  if (id === winnieId) throw new Error("Cannot delete a built-in design")
  await transaction(["designs", "summaries", "settings"], "readwrite", (tx) => {
    tx.objectStore("designs").delete(id)
    tx.objectStore("summaries").delete(id)
    const settings = tx.objectStore("settings")
    const selected = settings.get("active")
    selected.onsuccess = () => {
      if (selected.result === id) settings.delete("active")
    }
  })
}

async function decode(data: Layers<Blob>): Promise<Design> {
  let pixels = 0
  async function decodeImage(blob: Blob, face?: Face) {
    if (!(blob instanceof Blob) || blob.type !== "image/png") throw new Error("Invalid image")
    const header = new DataView(await blob.slice(0, 24).arrayBuffer())
    const [width, height] = imageDimensions(header, blob.type)
    if (face) {
      const [w, h] = dimensions[face]
      if (width !== w || height !== h) throw new Error("Invalid paint dimensions")
    } else {
      pixels += width * height
      if (width > stickerEdge || height > stickerEdge || pixels > stickerPixels) {
        throw new Error("Oversized sticker")
      }
    }
    const bitmap = await createImageBitmap(blob)
    try {
      if (bitmap.width !== width || bitmap.height !== height) throw new Error("Invalid image")
      const image = blankCanvas(width, height)
      context2D(image).drawImage(bitmap, 0, 0)
      return image
    } finally {
      bitmap.close()
    }
  }
  return mapLayers(data, decodeImage, (face) => blankCanvas(...dimensions[face]))
}

export async function loadDesign(id: string | null): Promise<Design> {
  if (id === null) return createDesign()
  if (id === winnieId) return winnieDesign()
  const data = await transaction(["designs"], "readonly", (tx) => tx.objectStore("designs").get(id))
  return decode(data.result)
}

export async function activeDesign(): Promise<Design | null> {
  try {
    // Resolve the selected ID and its payload in one snapshot, even across tabs.
    let request: IDBRequest<Layers<Blob>> | undefined
    const active = await transaction(["settings", "designs"], "readonly", (tx) => {
      const selected = tx.objectStore("settings").get("active")
      selected.onsuccess = () => {
        if (typeof selected.result === "string" && selected.result !== winnieId) {
          request = tx.objectStore("designs").get(selected.result)
        }
      }
      return selected
    })
    if (active.result === winnieId) return await winnieDesign()
    const saved = request?.result
    return saved ? await decode(saved) : null
  } catch {
    return null
  }
}
