import { get } from "./dom"
import { messages as m } from "./i18n"
import { type OptionTab, preferences } from "./preferences"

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
  const before = get<HTMLInputElement>("#previewBefore")
  const after = get<HTMLInputElement>("#previewAfter")
  const button = get<HTMLButtonElement>("#previewFire")
  const counter = get("#previewShots")
  const impact = get("#previewImpact")
  const fps = get("#previewFps")
  let original = preferences
  let tab: OptionTab = "shared"
  let mouseY = 0
  let shots = 0
  let trigger: number | string | undefined
  let repeat = 0
  let flash = 0

  preview.open = !matchMedia("(pointer: coarse) and (max-width: 64rem), (width < 46rem)").matches
  const selected = () => (after.checked ? preferences : original)
  const controls = () => selected()[tab === "shared" ? "survival" : tab]
  function holdToFire() {
    const p = controls()
    return !("holdToFire" in p) || p.holdToFire
  }

  function draw() {
    const p = controls()
    const sensitivity = "mouseSensitivity" in p ? p.mouseSensitivity : 100
    const inverted = "invertMouseY" in p && p.invertMouseY
    const x = 50 + (aim.valueAsNumber - 50) * (sensitivity / 100)
    const y = 52 + mouseY * (sensitivity / 100) * (inverted ? -1 : 1)
    const auto = "autoAim" in p && p.autoAim
    const lock =
      auto && Math.abs(y - 52) <= 12 && [30, 70].find((target) => Math.abs(x - target) <= 8)
    mark.style.left = `${lock || Math.max(5, Math.min(95, x))}%`
    mark.style.top = `${lock ? 52 : Math.max(30, Math.min(74, y))}%`
    mark.classList.toggle("locked", Boolean(lock))
    const view = "overheadAngle" in p ? `${p.overheadAngle}°` : `${sensitivity}%`
    const assist = lock ? m.lockedAim : auto ? m.autoAim : m.manualAim
    if (tab === "shared") {
      const quality = { low: m.qualityLow, medium: m.qualityMedium, high: m.qualityHigh }
      status.textContent = `${m.effectQuality} · ${quality[selected().shared.effectQuality]}`
    } else status.textContent = tab === "free" ? view : `${assist} · ${view}`
    aim.ariaValueText = `${aim.value}% · ${status.textContent}`
  }
  aim.oninput = draw
  aim.onpointerdown = aim.onpointermove = (event) => {
    mouseY = event.pointerType === "mouse" ? (event.offsetY / aim.clientHeight) * 100 - 50 : 0
    if (event.pointerType === "mouse" && !event.buttons) {
      aim.valueAsNumber = (event.offsetX / aim.clientWidth) * 100
    }
    draw()
  }
  aim.onkeydown = (event) => {
    if (event.key.startsWith("Arrow")) mouseY = 0
  }

  function shoot() {
    counter.textContent = String(++shots)
    impact.style.left = mark.style.left
    impact.style.top = mark.style.top
    impact.hidden = false
    window.clearTimeout(flash)
    flash = window.setTimeout(() => {
      impact.hidden = true
    }, 360)
  }
  function press(input: number | string) {
    if (trigger !== undefined) return
    trigger = input
    shoot()
    if (holdToFire()) repeat = window.setInterval(shoot, 500)
  }
  function release() {
    trigger = undefined
    window.clearInterval(repeat)
  }
  function stop() {
    release()
    window.clearTimeout(flash)
    impact.hidden = true
  }
  button.onpointerdown = (event) => {
    if (event.button !== 0) return
    button.setPointerCapture(event.pointerId)
    press(event.pointerId)
  }
  function releasePointer(event: PointerEvent) {
    if (trigger === event.pointerId) release()
  }
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = releasePointer
  button.onkeydown = (event) => {
    if (event.key !== " " && event.key !== "Enter") return
    event.preventDefault()
    if (!event.repeat) press(event.key)
  }
  button.onkeyup = (event) => {
    if (trigger === event.key) release()
  }
  button.onclick = (event) => {
    // Assistive activation without a preceding pointer or key press.
    if (event.detail === 0 && trigger === undefined) shoot()
  }
  button.onblur = release
  window.addEventListener("blur", stop)
  document.addEventListener("visibilitychange", stop)
  get("#optionsDialog").addEventListener("close", stop)
  preview.ontoggle = () => {
    if (!preview.open) stop()
  }

  function render() {
    stop()
    const p = controls()
    const { effectQuality, showFps } = selected().shared
    fps.hidden = !showFps
    scene.dataset.quality = effectQuality
    scene.toggleAttribute("data-shake", p.screenShake)
    button.textContent = holdToFire() ? m.previewHold : m.previewSingle
    regular.hidden = boss.hidden = tab === "free"
    if ("bars" in p) {
      bars.hidden = !p.bars
      regularHit.hidden = p.numbers !== "all"
      bossHit.hidden = p.numbers === "off"
    }
    if ("overheadAngle" in p) scene.dataset.angle = String(p.overheadAngle)
    else delete scene.dataset.angle
    draw()
  }
  before.onchange = after.onchange = render
  function reset() {
    aim.value = "50"
    mouseY = 0
    shots = 0
    counter.textContent = "0"
  }
  return {
    open() {
      original = structuredClone(preferences)
      reset()
    },
    update(next: OptionTab) {
      if (tab !== next) reset()
      tab = next
      after.checked = true
      render()
    },
  }
}
