import { readFileSync } from "node:fs"
import WebSocket from "ws"

type Pending = (result: object, error?: string) => void

export function connectGame(file: string, status: (text?: string, error?: boolean) => void) {
  const pending = new Map<string, Pending>()
  let socket: WebSocket | undefined
  let errors = 0
  let stopped = false

  function connect() {
    if (socket || stopped) return
    let endpoint: { host: string; port: number; token: string }
    try {
      endpoint = JSON.parse(readFileSync(file, "utf8"))
    } catch {
      return
    }
    if (!endpoint || typeof endpoint.token !== "string" || !/^[a-f0-9-]{36}$/.test(endpoint.token))
      return
    const { host, port, token } = endpoint
    if (
      !["127.0.0.1", "[::1]"].includes(host) ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    )
      return
    const peer = new WebSocket(`ws://${host}:${port}/__game-bridge`, {
      headers: { Authorization: `Bearer ${token}` },
      handshakeTimeout: 2000,
      maxPayload: 4 * 1024 ** 2,
    })
    socket = peer
    peer.on("error", () => peer.terminate())
    peer.on("close", () => {
      socket = undefined
      errors = 0
      if (!stopped) status()
      for (const finish of pending.values())
        finish({}, "Vite disconnected. Check state before retrying.")
    })
    peer.on("message", (raw) => {
      if (stopped) return
      let message:
        | { type: "status"; mode?: string; fps?: number; pages: number; errors?: number }
        | { type?: never; id: string; result: object; error?: string }
      try {
        message = JSON.parse(raw.toString())
      } catch {
        return peer.terminate()
      }
      if (message?.type === "status") {
        const { pages, mode, fps } = message
        const label =
          pages === 0 ? "waiting for tab" : pages > 1 ? "multiple tabs" : (mode ?? "connected")
        const failed = (message.errors ?? 0) > errors
        errors = message.errors ?? 0
        status(`Game: ${label}${Number.isFinite(fps) ? ` · ${fps} FPS` : ""}`, failed)
      } else if (message?.id) {
        pending.get(message.id)?.(message.result, message.error)
      }
    })
  }

  connect()
  const retry = setInterval(connect, 2000)
  retry.unref()
  return {
    async call(tool: string, args: object, signal?: AbortSignal) {
      signal?.throwIfAborted()
      const peer = socket
      if (peer?.readyState !== WebSocket.OPEN) {
        throw new Error("Game bridge offline. Run npm run dev in this project and open its URL.")
      }
      const id = crypto.randomUUID()
      return new Promise<Record<string, unknown>>((resolve, reject) => {
        function cancel() {
          if (peer?.readyState === WebSocket.OPEN) peer.send(JSON.stringify({ type: "cancel", id }))
          finish({}, "Request cancelled or timed out. Check state before retrying.")
        }
        function finish(result: object, error?: string) {
          pending.delete(id)
          signal?.removeEventListener("abort", cancel)
          clearTimeout(timer)
          if (error) reject(new Error(error))
          else resolve(result as Record<string, unknown>)
        }
        const timer = setTimeout(cancel, 10000)
        signal?.addEventListener("abort", cancel, { once: true })
        pending.set(id, finish)
        peer.send(JSON.stringify({ id, tool, args }))
      })
    },
    close() {
      stopped = true
      clearInterval(retry)
      socket?.terminate()
      status()
    },
  }
}
