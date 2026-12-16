import type { WebGLRenderer } from "three"
import { context2D } from "../dom"

type Screen = {
  mode: string
  renderer: WebGLRenderer
  render: () => void
  state: () => object
  edit?: (tool: string, args: Record<string, unknown>) => Promise<object>
}

let screen: Screen | undefined
let sample: { time: number; frame: number } | undefined
let fps: number | null = null
const errors: string[] = []

export function observe(next?: Screen) {
  screen = next
  sample = undefined
  fps = null
}

// WebGL discards the drawing buffer after presentation. Copy synchronously
// after rendering, without enabling preserveDrawingBuffer for normal frames.
function capture(active: Screen) {
  const source = active.renderer.domElement
  if (active.renderer.getContext().isContextLost()) throw new Error("WebGL context lost.")
  active.render()
  const image = document.createElement("canvas")
  const scale = Math.min(1, 1280 / Math.max(source.width, source.height))
  image.width = Math.round(source.width * scale)
  image.height = Math.round(source.height * scale)
  const ctx = context2D(image)
  ctx.fillStyle = "#222732"
  ctx.fillRect(0, 0, image.width, image.height)
  ctx.drawImage(source, 0, 0, image.width, image.height)
  return { jpeg: image.toDataURL("image/jpeg", 0.9).split(",")[1] }
}

function currentMode() {
  return screen?.mode ?? (document.querySelector("#garage:not([hidden])") ? "garage" : "menu")
}

async function execute(tool: string, args: Record<string, unknown>) {
  const mode = currentMode()
  if (tool === "game_get_state") {
    return {
      mode,
      dialog: document.querySelector("dialog[open]")?.id ?? null,
      hidden: document.hidden,
      errors,
      ...screen?.state(),
    }
  }
  if (!screen) throw new Error("Open a game mode or Itasha Studio first.")
  if (tool === "game_capture_frame") return capture(screen)
  if (tool === "game_get_render_stats") {
    const { info, domElement } = screen.renderer
    const { frame, calls, triangles } = info.render
    const { width, height } = domElement
    return { mode, width, height, frame, fps, drawCalls: calls, triangles, ...info.memory }
  }
  if (!screen.edit) throw new Error("Open Itasha Studio first.")
  return screen.edit(tool, args)
}

export function connectBridge() {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return
  const listeners = new AbortController()
  const { signal } = listeners
  let socket: WebSocket | undefined
  let count = 0

  function report(error: unknown) {
    count++
    errors.push(String(error).slice(0, 512))
    if (errors.length > 8) errors.shift()
  }
  window.addEventListener("error", (event) => report(event.message), { signal })
  window.addEventListener("unhandledrejection", (event) => report(event.reason), { signal })

  function status() {
    if (socket?.readyState !== WebSocket.OPEN) return
    const frame = screen?.renderer.info.render.frame
    if (frame !== undefined) {
      const time = performance.now()
      if (sample && time - sample.time >= 500) {
        fps = Math.round(((frame - sample.frame) * 1000) / (time - sample.time))
      }
      sample = { time, frame }
    }
    socket.send(JSON.stringify({ type: "status", mode: currentMode(), fps, errors: count }))
  }

  function connect() {
    const url = new URL("/__game-bridge", location.href)
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:"
    const peer = new WebSocket(url)
    socket = peer
    peer.onopen = status
    peer.onmessage = async ({ data }) => {
      const { id, tool, args } = JSON.parse(data)
      try {
        const result = await execute(tool, args)
        peer.send(JSON.stringify({ id, result }))
      } catch (error) {
        peer.send(
          JSON.stringify({
            id,
            error: error instanceof Error ? error.message : "Game action failed.",
          }),
        )
      }
    }
  }
  connect()
  const timer = window.setInterval(() => {
    if (socket?.readyState === WebSocket.CLOSED) connect()
    else status()
  }, 1000)
  window.addEventListener(
    "pagehide",
    () => {
      socket?.close()
      socket = undefined
    },
    { signal },
  )
  window.addEventListener(
    "pageshow",
    (event) => {
      if (event.persisted) connect()
    },
    { signal },
  )
  import.meta.hot?.dispose(() => {
    listeners.abort()
    window.clearInterval(timer)
    socket?.close()
  })
}
