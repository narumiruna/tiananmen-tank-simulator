import { MathUtils, Vector2 } from "three"
import type { OverheadAim } from "./camera"
import { get } from "./dom"
import { type Simulation, startHeading } from "./game"
import { clearNotice, showNotice } from "./i18n"
import { preferences } from "./preferences"
import type { Engine } from "./sound"
import { bindStick } from "./stick"

const minHeight = -0.15
const maxHeight = 0.62

function stickRate(axis: number) {
  return axis * (0.32 + 0.68 * Math.abs(axis))
}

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
  throwBook?: (aim: Vector2) => void,
) {
  const pause = get<HTMLDialogElement>("#pauseDialog")
  const denied = get("#lockDenied")
  const game = get("#game")
  let suspended = false
  let restoreLock = false
  let restoring = false
  let contextLost = false
  const inactive = () => !!game.hidden || pause.open || suspended || document.hidden
  const paused = () => inactive() || contextLost
  const screen = get<HTMLButtonElement>("#screen")
  const camera = get<HTMLButtonElement>("#camera")
  const touches = new Map<number, { x: number; y: number }>()
  const keys = new Set<string>()
  const initialView = {
    survival: false,
    overhead: false,
    cursor: undefined as OverheadAim | undefined,
    // Only player input moves this point. Camera tracking and driving must not break a lock.
    aimX: 0,
    aimY: 0,
    aimTime: -Infinity,
    aimSource: "direct" as "direct" | "mouse" | "touch",
    orbit: -startHeading,
    orbiting: false,
    height: 0,
    zoom: 1,
    high: false,
    initial: true,
    aiming: false,
  }
  const view = {
    ...initialView,
    get assisted(): boolean {
      return this.survival && preferences[this.overhead ? "overhead" : "survival"].autoAim
    },
  }
  const mouseSettings = () => preferences[view.survival ? "survival" : "free"]
  function mouseDelta(pixels: number) {
    return pixels * (mouseSettings().mouseSensitivity / 100)
  }
  const driveStick = bindStick(get("#driveStick"), paused)
  const aimStick = bindStick(get("#aimStick"), paused, ({ x, y }) => {
    if (view.overhead) {
      view.cursor = { dx: x, dy: y }
      view.aimTime = performance.now()
      view.aimSource = "direct"
    }
  })
  const locked = () => document.pointerLockElement === canvas
  let right: { id: number; x: number; y: number; dragged: boolean } | undefined
  let orbitGesture = false
  let previousX: number | undefined
  const firePointers = new Map<number, boolean>()
  let pendingShot = false
  let stickDriving = false
  let noticeTimer = 0
  function setAim(active: boolean) {
    if (view.aiming === active) return
    // Keep the framing when switching between vehicle-relative and free mouse look.
    if (active) {
      view.orbiting = false
      car.azimuth = car.heading + view.orbit
    } else {
      view.orbit = car.azimuth - car.heading
      pendingShot = false
      firePointers.clear()
    }
    right = undefined
    view.aiming = active
    view.initial = false
    previousX = undefined
    canvas.toggleAttribute("data-aiming", active)
  }
  function aim(dx: number, dy: number, source: typeof view.aimSource = "direct") {
    if (!dx && !dy) return
    setAim(true)
    view.aimTime = performance.now()
    view.aimSource = source
    if (source === "mouse" && mouseSettings().invertMouseY) dy = -dy
    view.aimX += dx
    view.aimY += dy
    const scale = source === "mouse" ? mouseDelta(1) : source === "touch" ? 2.4 : 1
    car.azimuth += dx * scale * 0.0026
    view.height = MathUtils.clamp(view.height + dy * scale * 0.0017, minHeight, maxHeight)
  }
  function aimKeys(dt: number) {
    const dx = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"))
    const dy = Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp"))
    if (!view.overhead && (dx || dy)) aim(dx * dt * 370, dy * dt * 230)
  }
  function fire(pointer?: PointerEvent) {
    if (paused() || view.overhead) return
    if (pointer) {
      const repeat = pointer.pointerType !== "mouse" || mouseSettings().holdToFire
      firePointers.set(pointer.pointerId, repeat)
    }
    sound.unlock()
    setAim(true)
    pendingShot = true
  }
  function releaseFire(e: PointerEvent) {
    // A quick click or tap can end before the next frame consumes the first shot.
    firePointers.delete(e.pointerId)
  }
  function cancelFire(e: PointerEvent) {
    if (firePointers.delete(e.pointerId) && !firePointers.size) pendingShot = false
  }
  const fireButton = get<HTMLButtonElement>("#fire")
  // Secondary touches don't generate clicks while the other thumb is driving.
  fireButton.onpointerdown = (e) => {
    if (e.button !== 0 || paused() || view.overhead) return
    fireButton.setPointerCapture(e.pointerId)
    fire(e)
  }
  fireButton.onpointerup = releaseFire
  fireButton.onpointercancel = fireButton.onlostpointercapture = cancelFire
  fireButton.onclick = (e) => {
    if (e.detail === 0) fire()
  }
  function hideFallback() {
    clearNotice("pointerLockError")
  }
  function lockFailed() {
    if (locked()) return
    if (restoring) {
      restoring = suspended = false
      showPause()
      denied.hidden = false
      get("#resume").focus()
      return
    }
    if (!view.aiming || paused()) return
    showNotice("pointerLockError")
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
    canvas.toggleAttribute("data-locked", locked())
    hideFallback()
    if (locked()) {
      if (restoring) restoring = suspended = false
      if (!view.aiming || paused()) document.exitPointerLock()
    } else {
      setAim(false)
      clearDrive()
    }
  })
  function clearDrive() {
    keys.clear()
    firePointers.clear()
    driveStick.clear()
    aimStick.clear()
  }
  function clear() {
    if (locked()) document.exitPointerLock()
    setAim(false)
    window.clearTimeout(noticeTimer)
    hideFallback()
    pendingShot = false
    clearDrive()
    touches.clear()
    right = previousX = undefined
  }
  function suspend() {
    restoreLock = locked()
    suspended = true
    clear()
    sound.stop()
  }
  function resume() {
    canvas.focus()
    if (!restoreLock) {
      suspended = false
      return
    }
    // Request within the final choice gesture, but don't run until pointerlockchange.
    restoreLock = false
    restoring = true
    void enter()
  }
  function reset() {
    restoring = suspended = restoreLock = false
    denied.hidden = true
    clear()
    stickDriving = false
    Object.assign(view, initialView)
    car.reset()
    resetScene()
    pause.close()
  }
  function showPause() {
    // Keep the menu reachable even if the graphics device never recovers.
    if (inactive()) return
    clear()
    sound.stop()
    // Native dialog dismissal restores focus here, not to the Pause button.
    canvas.focus()
    pause.showModal()
  }
  function switchView() {
    if (view.overhead) return
    view.high = !view.high
    view.orbiting = false
    view.height = 0
    view.orbit = 0
    view.initial = false
    view.zoom = 1
  }
  const pauseButton = get<HTMLButtonElement>("#pause")
  pauseButton.addEventListener("click", showPause)
  pauseButton.addEventListener("pointerup", (e) => {
    // Let a single tap finish its native click before opening the dialog.
    if (
      e.pointerType === "touch" &&
      !e.isPrimary &&
      pauseButton.contains(document.elementFromPoint(e.clientX, e.clientY))
    )
      showPause()
  })
  pause.addEventListener("keydown", (event) => {
    // Don't let the same press that opened the dialog dismiss it.
    if (event.key === "Escape" && event.repeat) event.preventDefault()
  })
  pause.oncancel = (event) => {
    if (!denied.hidden) event.preventDefault()
  }
  get("#resume").addEventListener("click", () => {
    denied.hidden = true
    pause.close()
    canvas.focus()
  })
  const canReset = () => !game.hasAttribute("data-survival")
  get("#restart").addEventListener("click", () => {
    if (canReset()) reset()
  })
  function unlock(e: Event) {
    if (e.isTrusted && !paused()) sound.unlock()
  }
  window.addEventListener("keydown", unlock, true)
  window.addEventListener("pointerup", unlock, true)
  camera.onclick = () => {
    if (!paused()) switchView()
  }
  screen.hidden = !document.fullscreenEnabled
  screen.onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  document.addEventListener("fullscreenchange", () =>
    screen.setAttribute("aria-pressed", String(!!document.fullscreenElement)),
  )
  window.addEventListener("keydown", (e) => {
    if (inactive() || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
    if (contextLost && e.code !== "Escape") return
    if (e.target instanceof HTMLSelectElement) return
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
      if (e.code === "Tab" && !e.shiftKey && (e.target === canvas || e.target === document.body)) {
        e.preventDefault()
        canvas.focus()
      }
      return
    }
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      fire()
      return
    }
    if (e.code === "Escape") {
      e.preventDefault()
      showPause()
    } else if (e.code === "KeyR" && canReset()) reset()
    else if (e.code === "KeyC") switchView()
    else {
      keys.add(e.code)
      if (arrow) aimKeys(1 / 60)
    }
  })
  window.addEventListener("keyup", (e) => keys.delete(e.code))
  canvas.addEventListener("webglcontextlost", () => {
    contextLost = true
    restoreLock = false
    if (restoring) restoring = suspended = false
    clear()
    sound.stop()
    showNotice("contextLost")
  })
  canvas.addEventListener("webglcontextrestored", () => {
    contextLost = false
    clearNotice("contextLost")
  })
  window.addEventListener("blur", () => {
    if (view.overhead) showPause()
    else clear()
  })
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clear()
      sound.stop()
    }
  })
  function orbit(dx: number, dy: number) {
    view.orbiting = true
    view.initial = false
    view.orbit -= dx * 0.006
    view.height = MathUtils.clamp(view.height + dy * 0.004, minHeight, maxHeight)
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onmousemove = (e) => {
    if (!paused() && locked() && view.aiming) aim(e.movementX, e.movementY, "mouse")
  }
  function point(e: PointerEvent) {
    if (aimStick.value.lengthSq()) return
    const { clientX: x, clientY: y } = e
    if (view.cursor && "x" in view.cursor && x === view.cursor.x && y === view.cursor.y) return
    view.cursor = { x, y }
    view.aimX = x
    view.aimY = y
    view.aimTime = performance.now()
    view.aimSource = e.pointerType === "mouse" ? "mouse" : "touch"
  }
  canvas.onpointerenter = (e) => {
    if (view.overhead && !paused() && e.pointerType === "mouse") point(e)
  }
  function toss(e: PointerEvent) {
    if (paused() || !throwBook) return
    const aim = new Vector2()
    if (!view.aiming || view.overhead) {
      const rect = canvas.getBoundingClientRect()
      aim.set(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      )
      if (Math.abs(aim.x) > 1 || Math.abs(aim.y) > 1) return
    }
    sound.unlock()
    throwBook(aim)
  }
  canvas.onpointerdown = (e) => {
    if (paused()) return
    if (view.overhead) {
      point(e)
      if (e.pointerType === "mouse" && e.button === 2) toss(e)
      return
    }
    if (e.pointerType === "mouse") {
      if (e.button === 0) {
        if (locked()) fire(e)
        else void enter()
        return
      }
      if (e.button !== 2) return
      if (view.aiming) return toss(e)
      right = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false }
    } else {
      if (locked()) return
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      // Only a fresh touch can start a solo drag after a two-finger orbit.
      orbitGesture = touches.size > 1
      if (orbitGesture) setAim(false)
    }
    canvas.setPointerCapture(e.pointerId)
  }
  function releaseRight(e: PointerEvent) {
    if (!right || right.id !== e.pointerId) return
    const { x, y, dragged } = right
    right = undefined
    if (!dragged && Math.hypot(e.clientX - x, e.clientY - y) <= 5) toss(e)
  }
  canvas.onpointerup = (e) => {
    if (e.button === 0) releaseFire(e)
    if (e.button === 2) releaseRight(e)
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    cancelFire(e)
    if (right?.id === e.pointerId) right = undefined
    touches.delete(e.pointerId)
    previousX = undefined
  }
  canvas.onpointerleave = () => {
    previousX = undefined
  }
  canvas.onpointermove = (e) => {
    if (paused()) return
    // With one mouse button held, the second press/release arrives as pointermove.
    if (e.pointerType === "mouse") {
      if (e.button === 2 && !(e.buttons & 2)) releaseRight(e)
      if (e.button === 2 && e.buttons & 2 && (view.aiming || view.overhead)) toss(e)
      if (e.button === 0 && locked()) {
        if (e.buttons & 1) fire(e)
        else releaseFire(e)
      }
    }
    if (locked()) return
    if (view.overhead) return point(e)
    const finger = touches.get(e.pointerId)
    if (finger) {
      const dx = e.clientX - finger.x
      if (touches.size > 1) orbit(dx * 0.5, (e.clientY - finger.y) * 0.5)
      else if (!orbitGesture) aim(dx, e.clientY - finger.y, "touch")
      finger.x = e.clientX
      finger.y = e.clientY
    } else if (right && e.pointerId === right.id) {
      if (right.dragged) orbit(mouseDelta(e.movementX), mouseDelta(e.movementY))
      else {
        const dx = e.clientX - right.x
        const dy = e.clientY - right.y
        if (Math.hypot(dx, dy) > 5) {
          right.dragged = true
          orbit(mouseDelta(dx), mouseDelta(dy))
        }
      }
    } else if (e.pointerType === "mouse" && view.aiming) {
      if (e.buttons & 1) aim(e.movementX, e.movementY, "mouse")
    } else if (e.pointerType === "mouse") {
      if (previousX !== undefined) car.azimuth += mouseDelta(e.clientX - previousX) * 0.006
      previousX = e.clientX
    }
  }
  canvas.onwheel = (e) => {
    if (paused()) return
    view.zoom = MathUtils.clamp(view.zoom * Math.exp(e.deltaY * 0.001), 0.74, 1.6)
  }
  return {
    view,
    get aimingWithStick() {
      return aimStick.value.lengthSq() > 0
    },
    paused,
    reset,
    suspend,
    resume,
    takeShot() {
      if (!pendingShot) return firePointers.size > 0
      pendingShot = false
      // Track single clicks until this frame so pointer cancellation still discards them.
      for (const [id, repeat] of firePointers) if (!repeat) firePointers.delete(id)
      return true
    },
    drive(dt: number) {
      aimKeys(dt)
      const { x, y } = aimStick.value
      if (!view.overhead && (x || y)) aim(stickRate(x) * 625 * dt, stickRate(y) * 390 * dt)
      const throttle = Number(keys.has("KeyW")) - Number(keys.has("KeyS"))
      // Keep braking to a stop after the stick centers, without changing keyboard coasting.
      if (driveStick.value.y) stickDriving = true
      else if (throttle || !car.speed) stickDriving = false
      const forward = throttle - driveStick.value.y
      const turn = Number(keys.has("KeyD")) - Number(keys.has("KeyA")) + driveStick.value.x
      return {
        forward: MathUtils.clamp(forward, -1, 1),
        turn: MathUtils.clamp(turn, -1, 1),
        brake: keys.has("Space") || (stickDriving && !forward && !view.overhead),
      }
    },
  }
}
