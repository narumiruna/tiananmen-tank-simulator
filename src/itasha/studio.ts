import { observe } from "../dev/bridge"
import { editDesign } from "../dev/studio"
import { context2D, get } from "../dom"
import { messages, translate } from "../i18n"
import { blankCanvas, type Design, type Face, faces } from "./design"
import { type StudioDesign, setupLibrary } from "./library"
import { createPainting } from "./painting"
import { setupPalette } from "./palette"
import { createPreview } from "./preview"
import markup from "./studio.html?raw"
import "./studio.css"

const colors = [
  "#ff477d",
  "#ff693d",
  "#ffdb38",
  "#2aca87",
  "#25dfcf",
  "#29a4ff",
  "#a66bff",
  "#ffffff",
  "#231b43",
  "#ffa8c8",
  "#ffcba8",
  "#ffd278",
  "#a3eacb",
  "#a5d4ff",
  "#dcc3ff",
  "#9eacbc",
  "#527882",
  "#31516b",
]
const baseColors = ["#7055d1", "#34436d", "#ed709b", "#54b7b4", "#f5f0ef", "#3f444d"]

export async function openStudio(back: (id: string | null) => void, initial?: StudioDesign) {
  const root = get("#studio")
  const listeners = new AbortController()

  function dispose() {
    listeners.abort()
    root.hidden = true
    root.replaceChildren()
  }
  function leave(id: string | null) {
    dispose()
    back(id)
  }

  try {
    await setupStudio(root, listeners.signal, leave, initial)
  } catch (error) {
    dispose()
    throw error
  }
}

async function setupStudio(
  root: HTMLElement,
  signal: AbortSignal,
  leave: (id: string | null) => void,
  initial?: StudioDesign,
) {
  root.innerHTML = markup
  translate(root)
  for (const button of root.querySelectorAll<HTMLButtonElement>("button[data-label]")) {
    button.title = button.ariaLabel ?? ""
  }
  const model = get<HTMLCanvasElement>("#modelPreview")
  const views = root.querySelectorAll<HTMLButtonElement>("[data-view]")
  const preview = await createPreview(model, (view) => {
    for (const button of views) button.ariaPressed = String(view === button.dataset.view)
  })
  signal.addEventListener("abort", () => preview.dispose())
  const palette = setupPalette(root, signal)
  const notice = get("#studioNotice")
  const ink = get<HTMLInputElement>("#ink")
  const base = get<HTMLInputElement>("#baseInk")
  const hex = get<HTMLInputElement>("#hex")
  const size = get<HTMLInputElement>("#brushSize")
  const opacity = get<HTMLInputElement>("#brushOpacity")
  const scale = get<HTMLInputElement>("#scaleSticker")
  const angle = get<HTMLInputElement>("#rotateSticker")
  const file = get<HTMLInputElement>("#imageFile")
  const recent = get("#recent")
  const stickers = get("#stickers")
  const brushes = root.querySelectorAll<HTMLButtonElement>("[data-tool]")
  const actions = root.querySelectorAll<HTMLButtonElement>("#studioTools button:not(#currentInk)")
  let painting: ReturnType<typeof createPainting>
  let design: Design
  let brush: "round" | "spray" | "marker" = "round"

  signal.addEventListener("abort", () => painting?.dispose())

  function use(
    action: "paintModel" | "eraser" | "openStickers" | "rotateModel" | "bodyColor",
    open = true,
  ) {
    const rotating = action === "rotateModel"
    const editing = painting.selected !== null
    painting.tool = action === "eraser" ? "eraser" : brush
    for (const button of actions) button.ariaPressed = String(button.id === action)
    for (const button of brushes) button.ariaPressed = String(button.dataset.tool === painting.tool)
    preview.setDrawing(!rotating)
    get("#previewHint").textContent = rotating
      ? messages.previewHint
      : editing
        ? messages.placeHint
        : messages.paintHint
    const panel = action === "openStickers" ? "images" : action === "bodyColor" ? "base" : "brush"
    palette.show(editing ? "edit" : panel, editing || (open && !rotating))
  }
  get("#paintModel").onclick = get("#currentInk").onclick = () => use("paintModel")
  get("#eraser").onclick = () => use("eraser")
  get("#rotateModel").onclick = () => use("rotateModel")
  get("#openStickers").onclick = () => use("openStickers")
  get("#bodyColor").onclick = () => use("bodyColor")
  get("#zoomIn").onclick = () => preview.zoom(0.8)
  get("#zoomOut").onclick = () => preview.zoom(1.25)
  get("#resetPreview").onclick = () => preview.orient("full")
  for (const view of ["full", "detail", "side", "top"] as const) {
    get(`[data-view="${view}"]`, root).onclick = () => preview.orient(view)
  }

  function choose(color: string) {
    painting.color = ink.value = color
    root.style.setProperty("--ink", color)
    hex.value = color.toUpperCase()
    for (const item of root.querySelectorAll<HTMLButtonElement>("#brushTools .swatch")) {
      item.ariaPressed = String(item.dataset.color === color)
    }
    if (painting.tool === "eraser" || get("#paintModel").ariaPressed !== "true") use("paintModel")
  }
  function swatch(color: string, apply = choose) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "swatch"
    button.dataset.color = color
    button.ariaLabel = button.title = color.toUpperCase()
    button.style.setProperty("--swatch", color)
    button.onclick = () => apply(color)
    return button
  }
  function remember() {
    const color = ink.value
    recent.hidden = false
    recent.querySelector(`[data-color="${color}"]`)?.remove()
    const item = swatch(color)
    item.ariaPressed = "true"
    recent.firstElementChild?.after(item)
    if (recent.childElementCount > 7) recent.lastElementChild?.remove()
  }
  get("#swatches").append(...colors.map((color) => swatch(color)))
  ink.oninput = () => choose(ink.value)
  hex.oninput = () => {
    if (/^#?[\da-f]{6}$/i.test(hex.value)) choose(`#${hex.value.slice(-6).toLowerCase()}`)
  }
  hex.onblur = () => {
    hex.value = ink.value.toUpperCase()
  }
  get("#setBody").onclick = () => {
    painting.setBase(ink.value)
    remember()
  }
  base.before(...baseColors.map((color) => swatch(color, (value) => painting.setBase(value))))
  base.onchange = () => painting.setBase(base.value)
  get("#stockPaint").onclick = () => painting.setBase(null)
  model.addEventListener(
    "pointerup",
    () => {
      if (painting.stroking && painting.tool !== "eraser") remember()
    },
    { signal },
  )
  function adjustBrush() {
    painting.size = size.valueAsNumber
    painting.opacity = opacity.valueAsNumber / 100
    get('output[for="brushSize"]').textContent = `${size.value} px`
    get('output[for="brushOpacity"]').textContent = `${opacity.value}%`
  }
  size.oninput = opacity.oninput = adjustBrush
  for (const button of brushes) {
    button.onclick = () => {
      brush = button.dataset.tool as typeof brush
      use("paintModel")
    }
  }
  get("#undo").onclick = () => painting.undo()
  get("#redo").onclick = () => painting.redo()
  get("#clearPaint").onclick = () => painting.clear()

  async function addImage(image: File) {
    if (root.inert || painting.selected !== null) return
    root.inert = true
    notice.textContent = ""
    try {
      await painting.addImage(image, preview.center())
    } catch (error) {
      notice.textContent =
        error instanceof Error && error.message === "largeImage"
          ? messages.largeImage
          : messages.invalidImage
    } finally {
      root.inert = false
      model.focus({ preventScroll: true })
    }
  }
  get("#addImage").onclick = () => file.click()
  file.onchange = () => {
    const image = file.files?.[0]
    file.value = ""
    if (image) void addImage(image)
  }
  document.addEventListener(
    "paste",
    (event) => {
      if (event.target instanceof HTMLInputElement && event.target.type === "text") return
      if (root.querySelector("dialog[open]")) return
      const image = event.clipboardData?.files[0]
      if (!image) return
      event.preventDefault()
      void addImage(image)
    },
    { signal },
  )
  scale.oninput = angle.oninput = () =>
    painting.transform(scale.valueAsNumber / 100, angle.valueAsNumber)
  get("#finishSticker").onclick = () => painting.finish()
  get("#cancelSticker").onclick = () => painting.cancel()
  get("#deleteSticker").onclick = () => painting.remove()

  function showStickers() {
    stickers.replaceChildren()
    for (const face of faces) {
      design.panels[face].stickers.forEach(({ image }, index) => {
        const button = document.createElement("button")
        const thumbnail = blankCanvas(72, 72)
        const ratio = 72 / Math.max(image.width, image.height)
        const w = image.width * ratio
        const h = image.height * ratio
        context2D(thumbnail).drawImage(image, (72 - w) / 2, (72 - h) / 2, w, h)
        button.append(thumbnail)
        button.ariaLabel = `${messages.sticker} ${stickers.childElementCount + 1}`
        button.onclick = () => {
          painting.select(face, index)
          model.focus({ preventScroll: true })
        }
        stickers.append(button)
      })
    }
  }
  function update(target: Face | "all", dirty: boolean) {
    preview.update(design, target)
    if (dirty) library.changed()
    const selected = painting.selected
    const editing = selected !== null
    if (root.hasAttribute("data-sticker") !== editing) {
      root.toggleAttribute("data-sticker", editing)
      get("#libraryActions").inert = get("#openSave").inert = editing
      use(editing ? "openStickers" : "paintModel", editing)
    }
    get<HTMLButtonElement>("#undo").disabled = editing || !painting.canUndo
    get<HTMLButtonElement>("#redo").disabled = editing || !painting.canRedo
    if (editing) {
      const sticker = design.panels[painting.face].stickers[selected]
      scale.value = String(Math.round(sticker.scale * 100))
      angle.value = String(sticker.angle)
      get('output[for="scaleSticker"]').textContent = `${scale.value}%`
      get('output[for="rotateSticker"]').textContent = `${angle.value}°`
    } else if (dirty) {
      refreshTools()
    }
  }
  function refreshTools() {
    base.value = design.color ?? "#71764d"
    get("#stockPaint").ariaPressed = String(design.color === null)
    for (const item of root.querySelectorAll<HTMLButtonElement>("#bodySwatches .swatch")) {
      item.ariaPressed = String(item.dataset.color === design.color)
    }
    showStickers()
  }
  const library = setupLibrary(
    root,
    (next) => {
      painting?.dispose()
      design = next
      painting = createPainting(model, design, update, preview.pick)
      use("paintModel", root.dataset.layout === "b")
      choose(ink.value)
      adjustBrush()
      refreshTools()
      update("all", false)
      preview.orient("full")
    },
    leave,
    preview.poster,
    initial,
  )
  window.addEventListener(
    "beforeunload",
    (event) => {
      if (library.unsaved() || painting.selected !== null) {
        event.preventDefault()
        event.returnValue = true
      }
    },
    { signal },
  )
  root.hidden = false
  if (import.meta.hot && preview.debug) {
    observe({
      mode: "itasha",
      ...preview.debug,
      state: () => ({ unsaved: library.unsaved(), editingSticker: painting.selected }),
      edit: (tool, args) => editDesign(tool, args, root, preview, design, painting),
    })
    signal.addEventListener("abort", () => observe())
  }
  const exit = get("#leaveStudio")
  exit.onkeydown = (event) => {
    if (event.key === "Enter" && event.repeat) event.preventDefault()
  }
  exit.focus()
}
