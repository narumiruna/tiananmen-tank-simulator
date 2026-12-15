import { get } from "./dom"
import type { createFreeMode } from "./free-mode"
import { setupLanguage } from "./i18n"
import { Engine } from "./sound"

setupLanguage()

const menu = get("#menu")
const game = get("#game")
const free = get<HTMLButtonElement>("#free")
const audio = get<HTMLButtonElement>("#sound")
const error = get("#loadError")
const sound = new Engine()
let session: Awaited<ReturnType<typeof createFreeMode>> | undefined

audio.onclick = () => {
  sound.toggle()
  audio.setAttribute("aria-pressed", String(sound.enabled))
}

free.onclick = async () => {
  if (free.disabled) return
  free.disabled = true
  error.hidden = true
  try {
    sound.unlock()
    if (!session) {
      const { createFreeMode } = await import("./free-mode")
      session = await createFreeMode(sound)
    }
    session.start()
    menu.hidden = true
    game.hidden = false
    get("#stage").focus()
  } catch (cause) {
    console.error(cause)
    error.hidden = false
  } finally {
    free.disabled = false
    if (!menu.hidden) free.focus()
  }
}

get("#backToMenu").onclick = () => {
  session?.stop()
  game.hidden = true
  menu.hidden = false
  free.focus()
}
