import { once } from "node:events"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { connectGame } from "@tank-simulator/pi-game-bridge/connection"
import { endpointFile } from "@tank-simulator/pi-game-bridge/endpoint"
import { createServer } from "vite"
import { expect, test } from "vitest"
import WebSocket from "ws"
import { gameBridge } from "../dev/bridge"

test("only authenticated local agents can call a single game tab; disconnects invalidate calls", async () => {
  const root = mkdtempSync(join(tmpdir(), "game-bridge-"))
  const file = endpointFile(root)
  const vite = await createServer({
    root,
    configFile: false,
    mode: "development",
    logLevel: "silent",
    server: { host: "127.0.0.1", port: 0 },
    plugins: [gameBridge()],
  })
  let status: string | undefined
  const tabs: WebSocket[] = []
  await vite.listen()
  const agent = connectGame(file, (text) => {
    status = text
  })
  const call = () => agent.call("game_get_state", {})
  try {
    const origin = new URL(vite.resolvedUrls?.local[0] ?? "").origin
    const url = `${origin.replace("http:", "ws:")}/__game-bridge`
    for (const options of [
      {},
      { origin: "https://example.com" },
      { headers: { Authorization: "Bearer invalid" } },
    ]) {
      const denied = new WebSocket(url, options)
      await expect(once(denied, "open")).rejects.toThrow(/403/)
    }
    await expect.poll(() => status).toContain("waiting")
    await expect(call()).rejects.toThrow(/Open/)
    const page = new WebSocket(url, { origin })
    tabs.push(page)
    await once(page, "open")
    const second = new WebSocket(url, { origin })
    tabs.push(second)
    await once(second, "open")
    await expect.poll(() => status).toContain("multiple")
    await expect(call()).rejects.toThrow(/one game tab/)
    second.close()
    await expect.poll(() => status).toContain("connected")

    const message = once(page, "message")
    const pending = call()
    const [raw] = await message
    const { id, tool } = JSON.parse(raw.toString())
    expect(tool).toBe("game_get_state")
    page.send(JSON.stringify({ id, result: { mode: "menu" } }))
    await expect(pending).resolves.toEqual({ mode: "menu" })

    const next = once(page, "message")
    const failed = expect(call()).rejects.toThrow(/disconnected/)
    await next
    page.close()
    await failed
  } finally {
    for (const page of tabs) page.terminate()
    agent.close()
    await vite.close()
    rmSync(root, { recursive: true, force: true })
  }
  expect(existsSync(file)).toBe(false)
})
