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
const options = get<HTMLButtonElement>("#options")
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

async function play(button: HTMLButtonElement) {
  if (button.disabled || menu.hidden) return
  start.disabled = free.disabled = options.disabled = true
  button.ariaBusy = "true"
  error.hidden = true
  try {
    sound.unlock()
    const survival = button === start ? await import("./survival/mode") : undefined
    if (!session) {
      const { createSession } = await import("./session")
      session = await createSession(sound, backToMenu)
    }
    session.start(survival?.createSurvival)
    opener = button
    menu.hidden = true
    game.hidden = false
    get("#stage").focus()
  } catch (cause) {
    session?.stop()
    console.error(cause)
    error.hidden = false
  } finally {
    start.disabled = free.disabled = options.disabled = false
    button.ariaBusy = null
    if (!menu.hidden) button.focus()
  }
}

// Back restores focus here while Enter may still be repeating.
for (const button of [start, free, options]) {
  button.onkeydown = (event) => {
    if (event.key === "Enter" && event.repeat) event.preventDefault()
  }
}

start.onclick = () => play(start)
free.onclick = () => play(free)
get("#backToMenu").onclick = backToMenu
