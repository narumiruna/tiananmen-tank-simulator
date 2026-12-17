import { get } from "../dom"
import { messages, translate } from "../i18n"
import markup from "./garage.html?raw"
import { setupPicker } from "./picker"
import { setupPosters } from "./posters"
import { createPreview } from "./preview"
import { garageSelection } from "./selection"
import {
  activate,
  deleteDesign,
  type GarageView,
  gallery,
  garageView,
  loadDesign,
  type Summary,
  saveGarageView,
} from "./storage"
import { winnieId } from "./winnie"
import "./garage.css"

export type GarageItem = Summary | { id: null | typeof winnieId; name: string; builtIn: true }

type Visit = { view: GarageView; selected?: string | null }

export function openGarage(back: () => void) {
  mount(back)
}

function mount(back: () => void, visit?: Visit) {
  const root = get("#garage")
  root.innerHTML = markup
  translate(root)
  for (const button of root.querySelectorAll<HTMLButtonElement>("button[data-label]")) {
    button.title = button.ariaLabel ?? ""
  }
  const controller = new AbortController()
  const { signal } = controller
  const button = (id: string) => get<HTMLButtonElement>(id, root)
  const leave = button("#leaveGarage")
  const add = button("#garageNew")
  const edit = button("#garageEdit")
  const remove = button("#garageDelete")
  const confirmDelete = get<HTMLDialogElement>("#garageDeleteDialog")
  const apply = button("#garageApply")
  const spin = button("#garageSpin")
  const reset = button("#garageReset")
  const retry = button("#retryGarage")
  const prev = button("#garagePrev")
  const next = button("#garageNext")
  const error = get("#garageError")
  const browse = get("#garageBrowse")
  const cards = get("#garageCards")
  const canvas = get<HTMLCanvasElement>("#garageModel")
  const loading = get("#garageLoading")
  const toggle = button("#garageViewToggle")
  const panel = get("#garageViews")
  const choices = panel.querySelectorAll<HTMLButtonElement>("[data-view-choice]")
  const tiles: HTMLButtonElement[] = []
  let items: GarageItem[] = []
  let selection = garageSelection([null], null)
  let view: GarageView = visit?.view ?? "ring"
  let detail = false
  let wallTop = 0
  let preview: Awaited<ReturnType<typeof createPreview>> | undefined
  let ready = false
  let locked = false

  function dispose() {
    controller.abort()
    preview?.dispose()
    root.hidden = true
    root.replaceChildren()
  }

  function fail(message: string, again: () => void) {
    error.hidden = false
    get("span", error).textContent = message
    retry.onclick = again
  }

  function spinModel(on: boolean) {
    preview?.spin(on)
    spin.ariaPressed = String(on)
  }
  spin.onclick = () => spinModel(spin.ariaPressed !== "true")
  reset.onclick = () => {
    spinModel(false)
    preview?.orient("full")
  }
  for (const type of ["pointerdown", "wheel", "keydown"]) {
    canvas.addEventListener(type, () => spinModel(false), { signal })
  }

  function labels() {
    const id = selection.selected
    const applied = id === selection.active
    const item = items[selection.index]
    const name = get("#garageName")
    name.textContent = name.title = item.name
    get("#garagePosition").textContent = `${selection.index + 1} / ${tiles.length}`
    get("#garageStatus").textContent = applied ? messages.inUse : messages.garagePreview
    apply.textContent = applied
      ? messages.inUse
      : id === null
        ? messages.factory
        : messages.garageApply
    spin.disabled = reset.disabled = !ready
    apply.disabled = applied || !ready || locked
    edit.hidden = remove.hidden = "builtIn" in item
    remove.disabled = locked
    edit.disabled = !ready || locked
    for (const [i, tile] of tiles.entries()) {
      tile.ariaCurrent = String(i === selection.index)
      get("strong", tile).hidden = items[i].id !== selection.active
      const offset = selection.relative(i)
      tile.dataset.offset = String(offset)
      tile.hidden = detail || (view === "ring" && Math.abs(offset) !== 1)
    }
  }

  function reveal(focus = false) {
    const tile = tiles[selection.index]
    if (!tile || tile.hidden) return
    if (focus) tile.focus({ preventScroll: true })
    tile.scrollIntoView({ block: "nearest", inline: "nearest" })
  }

  function display(wallDetail = false) {
    detail = wallDetail
    const wall = view === "wall" && !detail
    root.dataset.view = detail ? "detail" : view
    if (wall) spinModel(false)
    for (const choice of choices) {
      choice.autofocus = choice.dataset.viewChoice === view
      choice.ariaPressed = String(choice.autofocus)
    }
    leave.title = leave.ariaLabel = detail ? messages.garageBackWall : messages.backToMenu
    labels()
    if (wall) cards.scrollTop = wallTop
    reveal()
  }

  setupPicker(signal, toggle, panel, choices, root, (choice) => {
    view = choice.dataset.viewChoice as GarageView
    display()
    void saveGarageView(view)
  })

  async function paint(direction = 0) {
    if (!preview) return
    const current = preview
    ready = false
    error.hidden = true
    loading.hidden = false
    canvas.style.visibility = "hidden"
    labels()
    try {
      const design = await selection.load(loadDesign)
      if (!design || signal.aborted) return
      current.update(design)
      if (direction && view === "ring" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        canvas.animate(
          [
            { transform: `translateX(${direction * 46}%) scale(.5)`, opacity: 0.3 },
            { transform: "none", opacity: 1 },
          ],
          { duration: 320, easing: "ease-out" },
        )
      }
      ready = true
      canvas.style.visibility = ""
      labels()
    } catch {
      if (signal.aborted) return
      spinModel(false)
      fail(messages.garageInvalid, () => void paint())
    }
    loading.hidden = true
  }

  function choose(index: number) {
    if (locked) return
    const fromWall = view === "wall" && !detail
    const restoreControls = view === "ring" && cards.contains(document.activeElement)
    const direction =
      index < 0 ? -1 : index >= tiles.length ? 1 : Math.sign(selection.relative(index))
    selection.select(index)
    if (fromWall) {
      wallTop = cards.scrollTop
      display(true)
      leave.focus()
    } else {
      labels()
      reveal()
    }
    if (restoreControls) (direction < 0 ? prev : next).focus({ preventScroll: true })
    void paint(direction)
  }

  function shift(step: number) {
    choose(selection.index + step)
  }
  prev.onclick = () => shift(-1)
  next.onclick = () => shift(1)
  browse.onkeydown = (event) => {
    if (
      event.defaultPrevented ||
      event.target === canvas ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    if (event.key === "Escape" && detail) {
      leave.click()
      return
    }
    if (root.dataset.view === "wall" || (event.key !== "ArrowLeft" && event.key !== "ArrowRight"))
      return
    event.preventDefault()
    shift(event.key === "ArrowRight" ? 1 : -1)
    if (view === "strip" && event.target instanceof Element && cards.contains(event.target))
      reveal(true)
  }
  let swipe: { x: number; y: number; id: number } | undefined
  browse.onpointerdown = (event) => {
    if (
      view !== "ring" ||
      !event.isPrimary ||
      event.button !== 0 ||
      !(event.target instanceof Element)
    )
      return
    if (event.target.closest("button, canvas")) return
    browse.setPointerCapture(event.pointerId)
    swipe = { x: event.clientX, y: event.clientY, id: event.pointerId }
  }
  browse.onpointerup = (event) => {
    if (swipe?.id !== event.pointerId) return
    const dx = event.clientX - swipe.x
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(event.clientY - swipe.y) * 1.4)
      shift(dx < 0 ? 1 : -1)
  }
  browse.onlostpointercapture = () => {
    swipe = undefined
  }

  apply.onclick = async () => {
    if (locked || !ready) return
    locked = true
    labels()
    error.hidden = true
    try {
      await selection.apply(activate)
    } catch {
      if (!signal.aborted) fail(messages.storageProblem, () => apply.click())
    } finally {
      locked = false
      if (!signal.aborted) labels()
    }
  }

  remove.onclick = () => {
    const item = items[selection.index]
    if (locked || "builtIn" in item) return
    get("#garageDeleteName").textContent = item.name
    confirmDelete.returnValue = "cancel"
    confirmDelete.onclose = async () => {
      if (confirmDelete.returnValue !== "delete") return
      locked = true
      labels()
      try {
        await deleteDesign(item.id)
      } catch {
        locked = false
        labels()
        fail(messages.storageProblem, () => remove.click())
        return
      }
      dispose()
      mount(back, { view })
    }
    confirmDelete.showModal()
  }

  async function studio(item?: Summary) {
    if (locked) return
    locked = true
    const state = { view, selected: selection.selected }
    root.inert = true
    spinModel(false)
    try {
      const initial = item && { id: item.id, name: item.name, design: await loadDesign(item.id) }
      const { openStudio } = await import("./studio")
      await openStudio(
        (id) => mount(back, { view: state.view, selected: id ?? state.selected }),
        initial,
      )
      dispose()
    } catch {
      // A failed editor launch must not replace the retry for a broken garage.
      if (error.hidden || ready) fail(messages.loadError, () => void studio(item))
    } finally {
      locked = false
      root.inert = false
    }
  }
  add.onclick = () => void studio()
  edit.onclick = () => {
    const item = items[selection.index]
    if (!("builtIn" in item)) void studio(item)
  }
  leave.onclick = () => {
    if (locked) return
    if (detail) {
      display()
      reveal(true)
      return
    }
    dispose()
    back()
  }
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter" && event.repeat) event.preventDefault()
    },
    { signal },
  )

  async function loadModel(enablePosters: ReturnType<typeof setupPosters>) {
    error.hidden = true
    loading.hidden = false
    try {
      const model = await createPreview(canvas, () => {})
      if (signal.aborted) {
        model.dispose()
        return
      }
      preview = model
      await paint()
      if (!signal.aborted) enablePosters(model.poster)
    } catch {
      if (signal.aborted) return
      loading.hidden = true
      fail(messages.loadError, () => void loadModel(enablePosters))
    }
  }

  async function start() {
    add.disabled = true
    error.hidden = true
    try {
      const [library, preference] = await Promise.all([gallery(), visit?.view ?? garageView()])
      if (signal.aborted) return
      view = preference
      items = [
        { id: null, name: messages.garageOriginal, builtIn: true },
        { id: winnieId, name: messages.garageWinnie, builtIn: true },
        ...library.items,
      ]
      selection = garageSelection(
        items.map((item) => item.id),
        library.active,
        visit?.selected,
      )
      const template = get<HTMLTemplateElement>("#garageCard")
      for (const [i, item] of items.entries()) {
        const tile = get<HTMLButtonElement>("button", template.content).cloneNode(
          true,
        ) as HTMLButtonElement
        get("span", tile).textContent = tile.title = item.name
        get("strong", tile).textContent = messages.inUse
        tile.onclick = () => choose(i)
        tiles.push(tile)
        cards.append(tile)
      }
      get("#garageEmpty").hidden = library.items.length > 0
      toggle.disabled = false
      browse.hidden = false
      display()
      const enablePosters = setupPosters(
        signal,
        tiles.map((tile) => get<HTMLImageElement>("img", tile)),
        items,
      )
      void loadModel(enablePosters)
    } catch {
      if (!signal.aborted) fail(messages.storageProblem, () => void start())
    } finally {
      add.disabled = false
    }
  }
  root.dataset.view = view
  root.hidden = false
  toggle.disabled = true
  leave.focus()
  void start()
}
