import { get } from "./dom"
import { messages as m } from "./i18n"
import { type GameMode, preferences } from "./preferences"

// The illustration has its own input. It never starts a scene or moves the game's aim.
export function setupPreview() {
  const preview = get<HTMLDetailsElement>("#effectPreview")
  const scene = get("#aimScene")
  const aim = get<HTMLInputElement>("#practiceAim")
  const mark = get("#previewMark")
  const status = get("#previewStatus")
  const regular = get(".previewTarget", scene)
  const boss = get(".bossTarget", scene)
  const bars = get("i", regular)
  const regularHit = get("b", regular)
  const bossHit = get("b", boss)
  let mode: GameMode = "survival"

  function draw() {
    const combat = mode === "free" ? undefined : preferences[mode]
    const sensitivity = mode === "overhead" ? 100 : preferences[mode].mouseSensitivity
    const x = 50 + (aim.valueAsNumber - 50) * (sensitivity / 100)
    const lock = combat?.autoAim && [30, 70].find((target) => Math.abs(x - target) <= 8)
    mark.style.left = `${lock || Math.max(5, Math.min(95, x))}%`
    mark.classList.toggle("locked", Boolean(lock))
    const view = mode === "overhead" ? `${preferences.overhead.overheadAngle}°` : `${sensitivity}%`
    const assist = lock ? m.lockedAim : combat?.autoAim ? m.autoAim : m.manualAim
    status.textContent = combat ? `${assist} · ${view}` : view
    aim.ariaValueText = `${aim.value}% · ${status.textContent}`
  }
  aim.oninput = draw
  aim.onpointermove = (event) => {
    if (event.pointerType === "mouse" && !event.buttons) {
      aim.valueAsNumber = (event.offsetX / aim.clientWidth) * 100
      draw()
    }
  }
  return (tab: GameMode | "shared") => {
    preview.hidden = tab === "shared"
    if (tab === "shared") return
    if (mode !== tab) aim.value = "50"
    mode = tab
    regular.hidden = boss.hidden = tab === "free"
    if (tab !== "free") {
      const p = preferences[tab]
      bars.hidden = !p.bars
      regularHit.hidden = p.numbers !== "all"
      bossHit.hidden = p.numbers === "off"
    }
    if (tab === "overhead") scene.dataset.angle = String(preferences.overhead.overheadAngle)
    else delete scene.dataset.angle
    draw()
  }
}
