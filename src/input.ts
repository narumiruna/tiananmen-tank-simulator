import { MathUtils } from "three"
import { get } from "./dom"
import { type Simulation, startHeading } from "./game"
import type { Engine } from "./sound"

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
  const view = { orbit: -startHeading, height: 0, zoom: 1, high: false, initial: true }
  let orbitPointer: number | undefined
  let previousX: number | undefined
  function clear() {
    keys.clear()
    touches.clear()
    orbitPointer = previousX = undefined
    for (const b of buttons) b.classList.remove("active")
  }
  function reset() {
    clear()
    Object.assign(view, { orbit: -startHeading, height: 0, zoom: 1, high: false, initial: true })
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
    if (e.code === "Space") e.preventDefault()
    if (e.target instanceof HTMLButtonElement && ["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code))
      e.target.blur()
    if (e.repeat) return
    if (e.code === "Escape") {
      e.preventDefault()
      showPause()
    } else if (e.code === "KeyR") reset()
    else if (e.code === "KeyC") switchView()
    else keys.add(e.code)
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
    view.height = MathUtils.clamp(view.height + dy * 0.004, -0.15, 0.62)
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    if (e.pointerType === "mouse" && e.button === 2) orbitPointer = e.pointerId
    else if (e.pointerType !== "mouse") touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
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
    if (pause.open) return
    const finger = touches.get(e.pointerId)
    if (finger) {
      const dx = e.clientX - finger.x
      if (touches.size > 1) orbit(dx * 0.5, (e.clientY - finger.y) * 0.5)
      else car.azimuth += dx * 0.009
      finger.x = e.clientX
      finger.y = e.clientY
    } else if (e.pointerId === orbitPointer) orbit(e.movementX, e.movementY)
    else if (e.pointerType === "mouse") {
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
    drive() {
      return {
        forward: Number(keys.has("KeyW")) - Number(keys.has("KeyS")),
        turn: Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
        brake: keys.has("Space"),
      }
    },
  }
}
