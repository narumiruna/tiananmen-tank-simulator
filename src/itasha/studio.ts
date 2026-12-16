import { context2D, get } from "../dom"
import { messages, translate } from "../i18n"
import { blankCanvas, type Design, type Face } from "./design"
import { setupLibrary } from "./library"
import { createPainting } from "./painting"
import { createPreview } from "./preview"
import markup from "./studio.html?raw"
import "./studio.css"

const colors = [
  "#ff4859",
  "#ff863c",
  "#ffda39",
  "#2aca87",
  "#29a4ff",
  "#a66bff",
  "#ffa8c8",
  "#ffcba8",
  "#ffd278",
  "#a3eacb",
  "#a5d4ff",
  "#dcc3ff",
  "#ffffff",
  "#9eacbc",
  "#527882",
  "#31516b",
  "#5c345e",
  "#151923",
]

export async function openStudio(back: () => void) {
  const root = get("#studio")
  root.innerHTML = markup
  translate(root)
  const model = get<HTMLCanvasElement>("#modelPreview")
  const preview = await createPreview(model)
  const artboard = get<HTMLCanvasElement>("#artboard")
  const notice = get("#studioNotice")
  const ink = get<HTMLInputElement>("#ink")
  const hex = get<HTMLInputElement>("#hex")
  const size = get<HTMLInputElement>("#brushSize")
  const opacity = get<HTMLInputElement>("#brushOpacity")
  const scale = get<HTMLInputElement>("#scaleSticker")
  const angle = get<HTMLInputElement>("#rotateSticker")
  const file = get<HTMLInputElement>("#imageFile")
  const recent = get("#recent")
  const stickers = get("#stickers")
  const controls = root.querySelectorAll<HTMLButtonElement>("[data-face]")
  const tools = root.querySelectorAll<HTMLButtonElement>("[data-tool]")
  const listeners = new AbortController()
  const { signal } = listeners
  let painting: ReturnType<typeof createPainting>
  let face: Face | undefined
  let design: Design
  let lastSelected: number | null = null

  function leave() {
    listeners.abort()
    painting.dispose()
    preview.dispose()
    root.hidden = true
    root.removeAttribute("data-preview")
    root.replaceChildren()
    back()
  }
  function view(preview: boolean) {
    root.toggleAttribute("data-preview", preview)
    get("#drawView").setAttribute("aria-pressed", String(!preview))
    get("#previewView").setAttribute("aria-pressed", String(preview))
  }
  get("#drawView").onclick = () => view(false)
  get("#previewView").onclick = () => view(true)
  get("#zoomIn").onclick = () => preview.zoom(0.8)
  get("#zoomOut").onclick = () => preview.zoom(1.25)
  get("#resetPreview").onclick = () => preview.orient(painting.face)

  function choose(color: string) {
    painting.color = ink.value = color
    hex.value = color.toUpperCase()
    for (const item of root.querySelectorAll<HTMLButtonElement>(".swatch")) {
      item.setAttribute("aria-pressed", String(item.dataset.color === color))
    }
  }
  function swatch(color: string) {
    const button = document.createElement("button")
    button.className = "swatch"
    button.dataset.color = color
    button.title = color.toUpperCase()
    button.setAttribute("aria-label", button.title)
    button.style.setProperty("--swatch", color)
    button.onclick = () => choose(color)
    return button
  }
  function remember() {
    const color = ink.value
    recent.hidden = false
    recent.querySelector(`[data-color="${color}"]`)?.remove()
    const item = swatch(color)
    item.setAttribute("aria-pressed", "true")
    recent.firstElementChild?.after(item)
    if (recent.childElementCount > 7) recent.lastElementChild?.remove()
  }
  get("#swatches").append(...colors.map(swatch))
  ink.oninput = () => choose(ink.value)
  hex.oninput = () => {
    if (/^#?[\da-f]{6}$/i.test(hex.value)) choose(`#${hex.value.slice(-6).toLowerCase()}`)
  }
  hex.onblur = () => choose(ink.value)
  get("#setBody").onclick = () => {
    painting.setBase(ink.value)
    remember()
  }
  artboard.addEventListener("pointerup", () => {
    if (painting.selected === null && painting.tool !== "eraser") remember()
  })
  function brush() {
    painting.size = size.valueAsNumber
    painting.opacity = opacity.valueAsNumber / 100
    get('output[for="brushSize"]').textContent = `${size.value} px`
    get('output[for="brushOpacity"]').textContent = `${opacity.value}%`
    for (const button of tools) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === painting.tool))
    }
  }
  size.oninput = opacity.oninput = brush
  for (const button of tools) {
    button.onclick = () => {
      painting.tool = button.dataset.tool as typeof painting.tool
      brush()
    }
  }
  for (const button of controls) {
    button.onclick = () => painting.setFace(button.dataset.face as Face)
  }
  get("#undo").onclick = () => painting.undo()
  get("#redo").onclick = () => painting.redo()
  get("#clearPanel").onclick = () => painting.clear()

  async function addImage(image: File) {
    if (root.inert || painting.selected !== null) return
    root.inert = true
    notice.textContent = ""
    view(false)
    try {
      await painting.addImage(image)
    } catch (error) {
      notice.textContent =
        error instanceof Error && error.message === "largeImage"
          ? messages.largeImage
          : messages.invalidImage
    } finally {
      root.inert = false
      artboard.focus()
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
    design.panels[painting.face].stickers.forEach(({ image }, index) => {
      const button = document.createElement("button")
      const thumbnail = blankCanvas(72, 72)
      const ratio = 72 / Math.max(image.width, image.height)
      const w = image.width * ratio
      const h = image.height * ratio
      context2D(thumbnail).drawImage(image, (72 - w) / 2, (72 - h) / 2, w, h)
      button.append(thumbnail)
      button.setAttribute("aria-label", `${messages.sticker} ${index + 1}`)
      button.onclick = () => {
        painting.select(index)
        artboard.focus()
      }
      stickers.append(button)
    })
  }
  function update(target: Face | "all", dirty: boolean) {
    preview.update(design, target)
    if (dirty) library.changed()
    const selected = painting.selected
    const editing = selected !== null
    const switched = face !== painting.face
    if (switched) {
      face = painting.face
      preview.orient(face)
    }
    if (switched || dirty || lastSelected !== selected) {
      root.toggleAttribute("data-sticker", editing)
      get("#brushTools").hidden = editing
      get("#stickerTools").hidden = !editing
      get(".studioHead").inert = get(".studioFoot").inert = editing
      for (const button of controls) {
        button.disabled = editing
        button.setAttribute("aria-pressed", String(button.dataset.face === face))
      }
      get<HTMLButtonElement>("#undo").disabled = editing || !painting.canUndo
      get<HTMLButtonElement>("#redo").disabled = editing || !painting.canRedo
      if (!editing) showStickers()
      lastSelected = selected
    }
    if (editing) {
      const sticker = design.panels[painting.face].stickers[selected]
      scale.value = String(Math.round(sticker.scale * 100))
      angle.value = String(sticker.angle)
      get('output[for="scaleSticker"]').textContent = `${scale.value}%`
      get('output[for="rotateSticker"]').textContent = `${angle.value}°`
    }
  }
  const library = setupLibrary(
    root,
    (next) => {
      painting?.dispose()
      design = next
      face = undefined
      painting = createPainting(artboard, design, update)
      choose(ink.value)
      brush()
      update("all", false)
      view(false)
    },
    leave,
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
  get("#leaveStudio").focus()
}
