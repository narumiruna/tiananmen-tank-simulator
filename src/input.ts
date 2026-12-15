import { MathUtils } from "three"
import { get } from "./dom"
import { type Simulation, startHeading } from "./game"
import type { Engine } from "./sound"

const minHeight = -0.15
const maxHeight = 0.62

// Normalize each side of the neutral view independently, with positive values looking up.
export function verticalAim(view: { aiming: boolean; height: number }) {
  if (!view.aiming) return 0
  return view.height < 0 ? view.height / minHeight : -view.height / maxHeight
}

export function controls(
  canvas: HTMLCanvasElement,
  car: Simulation,
  sound: Engine,
  resetScene: () => void,
) {
  const pause = get<HTMLDialogElement>("dialog")
  const audio = get<HTMLButtonElement>("#sound")
  const screen = get<HTMLButtonElement>("#screen")
  const camera = get<HTMLButtonElement>("#camera")
  const touches = new Map<number, { x: number; y: number }>()
  const keys = new Set<string>()
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-code]")
  const initialView = {
    orbit: -startHeading,
    height: 0,
    zoom: 1,
    high: false,
    initial: true,
    aiming: false,
  }
  const view = { ...initialView }
  const locked = () => document.pointerLockElement === canvas
  const notice = get("#notice")
  let orbitPointer: number | undefined
  let previousX: number | undefined
  let pendingShot = false
  let noticeTimer = 0
  const fallback = "無法鎖定游標。可按住左鍵拖曳或用方向鍵瞄準，按 Enter 開砲。"
  function setAim(active: boolean) {
    if (view.aiming === active) return
    // Keep the framing when switching between vehicle-relative and free mouse look.
    if (active) car.azimuth = car.heading + view.orbit
    else {
      view.orbit = car.azimuth - car.heading
      pendingShot = false
    }
    view.aiming = active
    view.initial = false
    previousX = undefined
    canvas.toggleAttribute("data-aiming", active)
  }
  function aim(dx: number, dy: number) {
    setAim(true)
    car.azimuth += dx * 0.0026
    view.height = MathUtils.clamp(view.height + dy * 0.0017, minHeight, maxHeight)
  }
  function aimKeys(dt: number) {
    const dx = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"))
    const dy = Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp"))
    if (dx || dy) aim(dx * dt * 370, dy * dt * 230)
  }
  function fire() {
    if (pause.open || document.hidden) return
    sound.unlock()
    setAim(true)
    pendingShot = true
  }
  get("#fire").onclick = fire
  function hideFallback() {
    if (notice.textContent === fallback) notice.textContent = ""
  }
  function lockFailed() {
    if (!view.aiming || locked()) return
    notice.textContent = fallback
    window.clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(hideFallback, 4000)
  }
  async function enter() {
    setAim(true)
    try {
      await canvas.requestPointerLock()
    } catch {
      lockFailed()
    }
  }
  document.addEventListener("pointerlockerror", lockFailed)
  document.addEventListener("pointerlockchange", () => {
    hideFallback()
    if (locked()) {
      if (!view.aiming || pause.open || document.hidden) document.exitPointerLock()
    } else {
      setAim(false)
      keys.clear()
    }
  })
  function clear() {
    if (locked()) document.exitPointerLock()
    setAim(false)
    hideFallback()
    pendingShot = false
    keys.clear()
    touches.clear()
    orbitPointer = previousX = undefined
    for (const b of buttons) b.classList.remove("active")
  }
  function reset() {
    clear()
    Object.assign(view, initialView)
    car.reset()
    resetScene()
    pause.close()
  }
  function showPause() {
    clear()
    sound.stop()
    pause.showModal()
  }
  function switchView() {
    view.high = !view.high
    view.height = 0
    view.orbit = 0
    view.initial = false
    view.zoom = 1
  }
  get("#pause").addEventListener("click", showPause)
  get("#resume").addEventListener("click", () => pause.close())
  get("#restart").addEventListener("click", reset)
  function unlock(e: Event) {
    if (e.isTrusted && !pause.open && !document.hidden) sound.unlock()
  }
  window.addEventListener("keydown", unlock, true)
  window.addEventListener("pointerup", unlock, true)
  audio.onclick = () => {
    sound.toggle()
    audio.setAttribute("aria-pressed", String(sound.enabled))
  }
  camera.onclick = switchView
  screen.hidden = !document.fullscreenEnabled
  screen.onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  document.addEventListener("fullscreenchange", () =>
    screen.setAttribute("aria-pressed", String(!!document.fullscreenElement)),
  )
  window.addEventListener("keydown", (e) => {
    if (pause.open || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
    if (
      e.code === "Space" &&
      e.target instanceof HTMLButtonElement &&
      e.target.matches(":focus-visible")
    )
      return
    const arrow = e.code.startsWith("Arrow")
    if (e.code === "Space" || arrow) e.preventDefault()
    if (
      e.target instanceof HTMLButtonElement &&
      (arrow || ["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code))
    )
      e.target.blur()
    if (e.repeat) return
    if ((e.code === "Escape" || e.code === "Tab") && view.aiming) {
      clear()
      return
    }
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      fire()
      return
    }
    if (e.code === "Escape") {
      e.preventDefault()
      showPause()
    } else if (e.code === "KeyR") reset()
    else if (e.code === "KeyC") switchView()
    else {
      keys.add(e.code)
      if (arrow) aimKeys(1 / 60)
    }
  })
  window.addEventListener("keyup", (e) => keys.delete(e.code))
  window.addEventListener("blur", clear)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clear()
      sound.stop()
    }
  })
  for (const button of buttons) {
    const code = button.dataset.code as string
    button.onpointerdown = (e) => {
      button.setPointerCapture(e.pointerId)
      button.classList.add("active")
      keys.add(code)
    }
    button.onlostpointercapture = () => {
      button.classList.remove("active")
      keys.delete(code)
    }
  }
  function orbit(dx: number, dy: number) {
    view.initial = false
    view.orbit -= dx * 0.006
    view.height = MathUtils.clamp(view.height + dy * 0.004, minHeight, maxHeight)
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onmousemove = (e) => {
    if (locked() && view.aiming) aim(e.movementX, e.movementY)
  }
  canvas.onpointerdown = (e) => {
    if (pause.open) return
    if (e.pointerType === "mouse") {
      if (e.button === 0 && !locked()) void enter()
      if (e.button !== 2) return
      if (view.aiming) return fire()
      orbitPointer = e.pointerId
    } else {
      if (locked()) return
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.size > 1) setAim(false)
    }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onlostpointercapture = (e) => {
    if (orbitPointer === e.pointerId) orbitPointer = undefined
    touches.delete(e.pointerId)
    previousX = undefined
  }
  canvas.onpointerleave = () => {
    previousX = undefined
  }
  canvas.onpointermove = (e) => {
    if (pause.open || locked()) return
    const finger = touches.get(e.pointerId)
    if (finger) {
      const dx = e.clientX - finger.x
      if (touches.size > 1) orbit(dx * 0.5, (e.clientY - finger.y) * 0.5)
      else aim(dx * 2.4, (e.clientY - finger.y) * 2.4)
      finger.x = e.clientX
      finger.y = e.clientY
    } else if (e.pointerId === orbitPointer) orbit(e.movementX, e.movementY)
    else if (e.pointerType === "mouse" && view.aiming) {
      if (e.buttons & 1) aim(e.movementX, e.movementY)
    } else if (e.pointerType === "mouse") {
      if (previousX !== undefined) car.azimuth += (e.clientX - previousX) * 0.006
      previousX = e.clientX
    }
  }
  canvas.onwheel = (e) => {
    view.zoom = MathUtils.clamp(view.zoom * Math.exp(e.deltaY * 0.001), 0.74, 1.6)
  }
  return {
    view,
    paused: () => pause.open || document.hidden,
    takeShot() {
      const shot = pendingShot
      pendingShot = false
      return shot
    },
    drive(dt: number) {
      aimKeys(dt)
      return {
        forward: Number(keys.has("KeyW")) - Number(keys.has("KeyS")),
        turn: Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
        brake: keys.has("Space"),
      }
    },
  }
}
