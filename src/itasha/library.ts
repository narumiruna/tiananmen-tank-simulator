import { get } from "../dom"
import { messages } from "../i18n"
import { createDesign, type Design } from "./design"
import { activate, deleteDesign, gallery, loadDesign, saveDesign } from "./storage"

export type StudioDesign = { id: string; name: string; design: Design }

export function setupLibrary(
  root: HTMLElement,
  edit: (design: Design) => void,
  leave: (id: string | null) => void,
  poster: (design: Design) => Promise<Blob | null>,
  initial?: StudioDesign,
) {
  const openSave = get<HTMLButtonElement>("#openSave")
  const saveDialog = get<HTMLDialogElement>("#saveDialog")
  const saveError = get("#saveError")
  const name = get<HTMLInputElement>("#designName")
  const notice = get("#studioNotice")
  const dialog = get<HTMLDialogElement>("#gallery")
  const confirm = get<HTMLDialogElement>("#confirmDesign")
  const list = get("#designs")
  const error = get("#galleryNotice")
  const copy = get<HTMLButtonElement>("#saveAs")
  let id: string | null = null
  // Keep the last edited ID across blank drafts. The garage resolves deleted IDs on return.
  let lastId: string | null = null
  let design: Design
  let dirty = false
  let savedTitle = ""
  const urls: string[] = []
  let noticeTimer: number | undefined

  function notify(message: string) {
    notice.textContent = message
    window.clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => {
      if (notice.textContent === message) notice.textContent = ""
    }, 3500)
  }

  function changed() {
    dirty = true
    notice.textContent = ""
  }
  function load(next: Design, key: string | null, title: string) {
    design = next
    id = key
    if (key !== null) lastId = key
    savedTitle = title
    copy.disabled = !id
    dirty = false
    notice.textContent = ""
    edit(next)
  }
  function question(remove?: string) {
    const deleting = remove !== undefined
    get("#confirmText").textContent = deleting
      ? `${messages.deleteDesign} ${remove}`
      : messages.unsavedDesign
    get('[value="delete"]', confirm).hidden = !deleting
    get('[value="discard"]', confirm).hidden = deleting
    get('[value="save"]', confirm).hidden = deleting
    confirm.returnValue = "cancel"
    return new Promise<string>((resolve) => {
      // Only the modal should remain interactive while awaiting a decision.
      root.inert = false
      confirm.onclose = () => {
        root.inert = true
        resolve(confirm.returnValue)
      }
      confirm.showModal()
    })
  }

  async function run(operation: () => Promise<void>) {
    if (root.inert || confirm.open || root.hasAttribute("data-sticker")) return
    const target = saveDialog.open ? saveDialog : dialog.open ? dialog : root
    const focus = document.activeElement
    const status = saveDialog.open ? saveError : dialog.open ? error : notice
    status.textContent = ""
    root.inert = target.inert = true
    try {
      await operation()
    } catch {
      status.textContent = messages.storageProblem
    } finally {
      root.inert = target.inert = false
      if (target === saveDialog && !saveDialog.open) openSave.focus()
      else if (document.activeElement === document.body && focus instanceof HTMLElement)
        focus.focus()
    }
  }
  async function save(submitter?: HTMLElement | null) {
    const apply = submitter?.id === "saveApply"
    const title = (saveDialog.open ? name.value.trim() : savedTitle) || messages.untitled
    const image = await poster(design).catch(() => null)
    id = await saveDesign(submitter === copy ? null : id, title, design, apply, image)
    lastId = id
    savedTitle = title
    copy.disabled = false
    dirty = false
    notify(apply ? messages.appliedDesign : messages.savedDesign)
  }
  async function mayLeave() {
    if (!dirty) return true
    const choice = await question()
    if (choice === "save") await save()
    return choice === "save" || choice === "discard"
  }
  function release() {
    list.replaceChildren()
    for (const url of urls) URL.revokeObjectURL(url)
    urls.length = 0
  }
  function action(text: string, callback: () => Promise<void>) {
    const button = document.createElement("button")
    button.textContent = text
    button.onclick = () => run(callback)
    return button
  }
  async function apply(key: string | null) {
    await activate(key)
    dialog.close()
    notify(key ? messages.appliedDesign : messages.factory)
  }
  async function refresh() {
    const { items, active } = await gallery()
    release()
    if (!items.length) list.textContent = messages.emptyDesigns
    for (const item of items) {
      const row = document.createElement("article")
      const image = document.createElement("img")
      image.alt = ""
      image.src = URL.createObjectURL(item.thumbnail)
      urls.push(image.src)
      const title = document.createElement("div")
      title.textContent = item.name
      const actions = document.createElement("div")
      actions.className = "studioRow"
      if (item.id === active) {
        const label = document.createElement("strong")
        label.textContent = messages.inUse
        title.append(label)
      } else {
        actions.append(action(messages.activateDesign, () => apply(item.id)))
      }
      actions.append(
        action(messages.editDesign, async () => {
          if (!(await mayLeave())) return
          const next = await loadDesign(item.id)
          dialog.close()
          load(next, item.id, item.id === id ? savedTitle : item.name)
        }),
        action(messages.remove, async () => {
          if ((await question(item.name)) !== "delete") return
          await deleteDesign(item.id)
          if (item.id === id) {
            id = null
            copy.disabled = true
            if (!dirty) load(createDesign(), null, "")
          }
          await refresh()
        }),
      )
      row.append(image, title, actions)
      list.append(row)
    }
  }

  name.placeholder = messages.untitled
  openSave.onclick = () => {
    saveError.textContent = notice.textContent = ""
    name.value = savedTitle
    saveDialog.showModal()
    name.select()
  }
  get("#closeSave").onclick = () => saveDialog.close()
  get<HTMLFormElement>("#saveForm").onsubmit = (event) => {
    event.preventDefault()
    void run(async () => {
      await save(event.submitter)
      saveDialog.close()
    })
  }
  get("#leaveStudio").onclick = () =>
    run(async () => {
      if (await mayLeave()) {
        window.clearTimeout(noticeTimer)
        release()
        leave(lastId)
      }
    })
  get("#newDesign").onclick = () =>
    run(async () => {
      if (await mayLeave()) load(createDesign(), null, "")
    })
  get("#myDesigns").onclick = () =>
    run(async () => {
      error.textContent = ""
      await refresh()
      dialog.showModal()
    })
  get("#closeGallery").onclick = () => dialog.close()
  get("#factory").onclick = () => run(() => apply(null))
  saveDialog.oncancel = dialog.oncancel = (event) => {
    if (root.inert) event.preventDefault()
  }
  dialog.onclose = release
  if (initial) load(initial.design, initial.id, initial.name)
  else load(createDesign(), null, "")
  return { changed, unsaved: () => dirty || (saveDialog.open && name.value !== savedTitle) }
}
