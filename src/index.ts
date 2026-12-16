import { get } from "./dom"
import { setupLanguage } from "./i18n"
import type { createSession } from "./session"
import { Engine } from "./sound"
import { setupOptions } from "./survival/options"

setupLanguage()
setupOptions()

const menu = get("#menu")
const game = get("#game")
const start = get<HTMLButtonElement>("#start")
const free = get<HTMLButtonElement>("#free")
const studio = get<HTMLButtonElement>("#itasha")
const options = get<HTMLButtonElement>("#options")
const buttons = [start, free, studio, options]
const audio = get<HTMLButtonElement>("#sound")
const error = get("#loadError")
const sound = new Engine()
let session: Awaited<ReturnType<typeof createSession>> | undefined
let opener = start

const muteKey = "tiananmen-tank-simulator.muted"
try {
  sound.enabled = localStorage.getItem(muteKey) !== "true"
} catch {
  // Keep the default when browser settings block storage.
}
audio.setAttribute("aria-pressed", String(sound.enabled))
audio.onclick = () => {
  sound.toggle()
  audio.setAttribute("aria-pressed", String(sound.enabled))
  try {
    if (sound.enabled) localStorage.removeItem(muteKey)
    else localStorage.setItem(muteKey, "true")
  } catch {
    // The toggle still applies to the current page.
  }
}

function backToMenu() {
  session?.stop()
  game.hidden = true
  menu.hidden = false
  opener.focus()
}

function confirmReplacement() {
  const dialog = get<HTMLDialogElement>("#replaceDialog")
  dialog.returnValue = "cancel"
  return new Promise<boolean>((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "replace"), {
      once: true,
    })
    dialog.showModal()
  })
}

async function play(button: HTMLButtonElement) {
  if (button.disabled || menu.hidden) return
  for (const item of buttons) item.disabled = true
  button.ariaBusy = "true"
  error.hidden = true
  try {
    if (button === studio) {
      const { openStudio } = await import("./itasha/studio")
      await openStudio(() => {
        menu.hidden = false
        studio.focus()
      })
      menu.hidden = true
      return
    }
    sound.unlock()
    const survival =
      button === start ? (await import("./survival/mode")).prepareSurvival() : undefined
    if (survival?.needsConfirmation && !(await confirmReplacement())) return
    if (!session) {
      const { createSession } = await import("./session")
      session = await createSession(sound, backToMenu)
    }
    const { activeDesign } = await import("./itasha/storage")
    session.start(survival?.create, await activeDesign())
    opener = button
    menu.hidden = true
    game.hidden = false
    get("#stage").focus()
  } catch (cause) {
    if (button !== studio) session?.stop()
    console.error(cause)
    error.hidden = false
  } finally {
    for (const item of buttons) item.disabled = false
    button.ariaBusy = null
    if (!menu.hidden) button.focus()
  }
}

// Back restores focus here while Enter may still be repeating.
for (const button of buttons) {
  button.onkeydown = (event) => {
    if (event.key === "Enter" && event.repeat) event.preventDefault()
  }
}

start.onclick = () => play(start)
free.onclick = () => play(free)
studio.onclick = () => play(studio)
get("#backToMenu").onclick = backToMenu
