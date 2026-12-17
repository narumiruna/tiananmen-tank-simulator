import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { endpointFile } from "@tank-simulator/pi-game-bridge/endpoint"
import type { Plugin } from "vite"
import { type WebSocket, WebSocketServer } from "ws"

const loopback = ["127.0.0.1", "::1", "::ffff:127.0.0.1"]

export function gameBridge(): Plugin {
  return {
    name: "game-bridge",
    apply: "serve",
    configureServer(server) {
      const http = server.httpServer
      if (!http) return
      const file = endpointFile(server.config.root, server.config.mode)
      const token = crypto.randomUUID()
      const sockets = new WebSocketServer({ noServer: true, maxPayload: 17 * 1024 ** 2 })
      const pages = new Set<WebSocket>()
      const agents = new Set<WebSocket>()
      const pending = new Map<string, { owner: WebSocket; page: WebSocket }>()
      let descriptor = ""
      let status = {}

      http.once("listening", () => {
        const address = http.address()
        if (!address || typeof address === "string") return
        const host = address.family === "IPv6" ? "[::1]" : "127.0.0.1"
        descriptor = JSON.stringify({ host, port: address.port, token })
        try {
          mkdirSync(dirname(file), { recursive: true })
          writeFileSync(file + token, descriptor, { mode: 0o600 })
          renameSync(file + token, file)
        } catch {
          server.config.logger.warn("Game Bridge: cannot write the local connection file.")
        }
      })

      function announce() {
        for (const agent of agents) {
          agent.send(JSON.stringify({ type: "status", pages: pages.size, ...status }))
        }
      }
      function connect(socket: WebSocket, agent: boolean) {
        const group = agent ? agents : pages
        group.add(socket)
        if (!agent) status = {}
        announce()
        socket.on("error", () => socket.terminate())
        socket.on("close", () => {
          group.delete(socket)
          if (!agent) status = {}
          for (const [id, { owner, page }] of pending) {
            if (owner === socket) pending.delete(id)
            else if (page === socket) {
              pending.delete(id)
              owner.send(
                JSON.stringify({ id, error: "Game disconnected. Check state before retrying." }),
              )
            }
          }
          announce()
        })
        socket.on("message", (raw) => {
          let message: Record<string, unknown>
          try {
            message = JSON.parse(raw.toString())
          } catch {
            return socket.close(1007)
          }
          if (!message || typeof message !== "object") return
          const { id, type } = message
          if (!agent && type === "status" && pages.size === 1) {
            const { mode, fps, errors } = message
            if (typeof mode !== "string" || !/^[a-z]{1,16}$/.test(mode)) return
            if ((fps !== null && !Number.isFinite(fps)) || !Number.isInteger(errors)) return
            status = { mode, fps, errors }
            return announce()
          }
          if (typeof id !== "string") return
          if (agent) {
            if (type === "cancel") {
              if (pending.get(id)?.owner === socket) pending.delete(id)
              return
            }
            if (pages.size !== 1) {
              const error = pages.size
                ? "Keep only one game tab open."
                : "Open the Vite game page first."
              return socket.send(JSON.stringify({ id, error }))
            }
            if (pending.has(id)) return
            const [page] = pages
            pending.set(id, { owner: socket, page })
            page.send(raw, { binary: false })
          } else {
            const request = pending.get(id)
            if (request?.page !== socket) return
            pending.delete(id)
            request.owner.send(JSON.stringify({ id, result: message.result, error: message.error }))
          }
        })
      }

      http.on("upgrade", (request, socket, head) => {
        if (request.url !== "/__game-bridge") return
        const { origin, host, authorization } = request.headers
        const port = request.socket.localPort
        const agent = !origin && authorization === `Bearer ${token}`
        const page =
          origin === `http://${host}` &&
          ["localhost", "127.0.0.1", "[::1]"].some((name) => host === `${name}:${port}`)
        if (!loopback.includes(request.socket.remoteAddress ?? "") || (!agent && !page)) {
          socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
          return
        }
        sockets.handleUpgrade(request, socket, head, (ws) => connect(ws, agent))
      })
      http.once("close", () => {
        for (const socket of sockets.clients) socket.terminate()
        sockets.close()
        try {
          if (readFileSync(file, "utf8") === descriptor) rmSync(file)
        } catch {
          // The cache may already have been removed.
        }
      })
    },
  }
}
