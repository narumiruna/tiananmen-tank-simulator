import { get } from "../dom"
import { messages } from "../i18n"
import { createDesign, type Design } from "./design"
import { saveDesign } from "./storage"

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
  const confirm = get<HTMLDialogElement>("#confirmDesign")
  const copy = get<HTMLButtonElement>("#saveAs")
  let id: string | null = null
  // Keep the last edited ID across blank drafts. The garage resolves deleted IDs on return.
  let lastId: string | null = null
  let design: Design
  let dirty = false
  let savedTitle = ""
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
  function question() {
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
    const target = saveDialog.open ? saveDialog : root
    const focus = document.activeElement
    const status = saveDialog.open ? saveError : notice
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

  // Focus moves between the opener and the form while Enter may still be held.
  function preventRepeat(event: KeyboardEvent) {
    if (event.key === "Enter" && event.repeat && !event.isComposing) event.preventDefault()
  }
  openSave.addEventListener("keydown", preventRepeat)
  saveDialog.addEventListener("keydown", preventRepeat)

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
        leave(lastId)
      }
    })
  get("#newDesign").onclick = () =>
    run(async () => {
      if (await mayLeave()) load(createDesign(), null, "")
    })
  saveDialog.oncancel = (event) => {
    if (root.inert) event.preventDefault()
  }
  if (initial) load(initial.design, initial.id, initial.name)
  else load(createDesign(), null, "")
  return { changed, unsaved: () => dirty || (saveDialog.open && name.value !== savedTitle) }
}
