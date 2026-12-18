import { connectBridge } from "./dev/bridge"
import { get } from "./dom"
import { setupLanguage, translate } from "./i18n"
import { type GameMode, preferences } from "./preferences"
import type { createSession } from "./session"
import { Engine } from "./sound"
import { setupOptions } from "./survival/options"

if (import.meta.hot) connectBridge()

const menu = get("#menu")
const game = get("#game")
const modeLabels = Array.from(
  game.querySelectorAll<HTMLElement>("[data-overhead-label]"),
  (element) => ({
    element,
    label: element.dataset.label,
  }),
)
const start = get<HTMLButtonElement>("#start")
const overhead = get<HTMLButtonElement>("#overhead")
const free = get<HTMLButtonElement>("#free")
const garage = get<HTMLButtonElement>("#itasha")
const options = get<HTMLButtonElement>("#options")
const buttons = [start, overhead, free, garage, options]
const audio = get<HTMLButtonElement>("#sound")
const optionsAudio = get<HTMLButtonElement>("#optionsSound")
const muted = get<HTMLInputElement>("#muted")
const error = get("#loadError")
const sound = new Engine()
sound.setVolume(preferences.shared.masterVolume, preferences.shared.effectsVolume)
let session: Awaited<ReturnType<typeof createSession>> | undefined
let opener = start

const muteKey = "tiananmen-tank-simulator.muted"
try {
  sound.enabled = localStorage.getItem(muteKey) !== "true"
} catch {
  // Keep the default when browser settings block storage.
}
function syncAudio() {
  for (const button of [audio, optionsAudio])
    button.setAttribute("aria-pressed", String(sound.enabled))
  muted.checked = !sound.enabled
}
syncAudio()
function toggleSound() {
  sound.toggle()
  syncAudio()
  try {
    if (sound.enabled) localStorage.removeItem(muteKey)
    else localStorage.setItem(muteKey, "true")
  } catch {
    // The toggle still applies to the current page.
  }
}
audio.onclick = optionsAudio.onclick = muted.onchange = toggleSound

function gameMode(button: HTMLButtonElement): GameMode {
  return button === free ? "free" : button === overhead ? "overhead" : "survival"
}

function updateControlHelp(mode: GameMode) {
  const single = mode !== "overhead" && !preferences[mode].holdToFire
  get("#fireMouse").dataset.i18n = single ? "fireMouseSingle" : "fireMouse"
  get("#fireInput").dataset.i18n = single ? "fireInputSingle" : "fireInput"
  const assisted = mode !== "free" && preferences[mode].autoAim
  for (const id of ["aimInput", "overheadAim"]) {
    get(`#${id}`).dataset.i18n = assisted ? "autoAimInput" : id
  }
}

const refreshOptions = setupOptions(
  () => gameMode(opener),
  () => {
    if (!game.hidden) {
      updateControlHelp(gameMode(opener))
      translate(game)
    }
  },
  sound,
  () => {
    if (!sound.enabled) toggleSound()
    resetLanguage()
  },
)
const resetLanguage = setupLanguage(refreshOptions)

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
    if (button === garage) {
      const { openGarage } = await import("./itasha/garage")
      openGarage(() => {
        menu.hidden = false
        garage.focus()
      })
      menu.hidden = true
      return
    }
    sound.unlock()
    const survival =
      button === free
        ? undefined
        : (await import("./survival/mode")).prepareSurvival(button === overhead)
    if (survival?.needsConfirmation && !(await confirmReplacement())) return
    if (!session) {
      const { createSession } = await import("./session")
      session = await createSession(sound, backToMenu)
    }
    const { activeDesign } = await import("./itasha/storage")
    const design = await activeDesign()
    for (const { element, label } of modeLabels) {
      element.dataset.label = button === overhead ? element.dataset.overheadLabel : label
    }
    updateControlHelp(gameMode(button))
    translate(game)
    session.start(survival?.create, design, button === overhead)
    opener = button
    menu.hidden = true
    game.hidden = false
    get("#stage").focus()
  } catch (cause) {
    if (button !== garage) session?.stop()
    console.error(cause)
    error.hidden = false
  } finally {
    for (const item of buttons) item.disabled = false
    button.ariaBusy = null
    if (!menu.hidden) button.focus()
  }
}

// Back restores focus here while Enter may still be repeating.
for (const button of [...buttons, get<HTMLButtonElement>("#pauseOptions")]) {
  button.onkeydown = (event) => {
    if (event.key === "Enter" && event.repeat) event.preventDefault()
  }
}

start.onclick = () => play(start)
overhead.onclick = () => play(overhead)
free.onclick = () => play(free)
garage.onclick = () => play(garage)
get("#backToMenu").onclick = backToMenu
