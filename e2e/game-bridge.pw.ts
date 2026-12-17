import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { connectGame } from "@tank-simulator/pi-game-bridge/connection"
import { endpointFile } from "@tank-simulator/pi-game-bridge/endpoint"

test("the agent edits the open draft without bypassing the studio's history or dialogs", async ({
  page,
}) => {
  let status: string | undefined
  let notified = false
  const bridge = connectGame(endpointFile(process.cwd(), "test"), (text, error) => {
    status = text
    if (error) notified = true
  })
  const call = (tool: string, args = {}) => bridge.call(tool, args)
  try {
    await page.goto("/")
    await expect.poll(() => status).toBe("Game: menu")
    await expect(call("game_get_state")).resolves.toMatchObject({ mode: "menu", errors: [] })
    await expect(call("itasha_get_design")).rejects.toThrow(/Open/)
    await page.click("#itasha")
    await expect(page.locator("#garage")).toBeVisible()
    await expect(call("game_get_state")).resolves.toMatchObject({ mode: "garage" })
    await page.click("#garageNew")
    await expect(page.locator("#leaveStudio")).toBeVisible()
    await expect(call("game_get_state")).resolves.toMatchObject({ mode: "itasha" })
    await call("itasha_set_view", { view: "side" })
    await call("itasha_set_color", { color: "#FF00FF" })
    await expect(page.locator("#baseInk")).toHaveValue("#ff00ff")
    await page.click("#undo")
    await expect(call("itasha_get_design")).resolves.toMatchObject({ color: null, canRedo: true })
    await call("itasha_redo")
    await expect(page.locator("#baseInk")).toHaveValue("#ff00ff")
    await page.click("#openSave")
    await expect(call("itasha_undo")).rejects.toThrow(/dialog/)
    await page.click("#closeSave")
    const first = await call("game_capture_frame")
    expect(first.jpeg).toMatch(/^\/9j\//)
    const stroke = { face: "left", size: 100, color: "#00ff00" }
    await expect(call("itasha_draw", { ...stroke, points: [{ x: 0, y: 300 }] })).rejects.toThrow()
    await call("itasha_draw", {
      ...stroke,
      points: [
        { x: 100, y: 90 },
        { x: 900, y: 90 },
      ],
    })
    expect((await call("game_capture_frame")).jpeg).not.toEqual(first.jpeg)
    await call("itasha_undo")
    expect((await call("game_capture_frame")).jpeg).toEqual(first.jpeg)
    for (const face of ["wheelL3", "barrel"]) {
      await call("itasha_draw", { ...stroke, face, points: [{ x: 80, y: 80 }] })
      expect((await call("game_capture_frame")).jpeg).not.toEqual(first.jpeg)
      await call("itasha_undo")
      expect((await call("game_capture_frame")).jpeg).toEqual(first.jpeg)
    }
    const stats = await call("game_get_render_stats")
    expect(stats.drawCalls).toBeGreaterThan(0)
    const image = await readFile("public/menu.webp", "base64")
    await call("itasha_add_sticker", { face: "top", x: 500, y: 200, image })
    const sticker = { face: "top", index: 0, scale: 0.3, angle: 80, x: 300, y: 90 }
    const moved = await call("itasha_transform_sticker", sticker)
    expect(moved.stickers).toMatchObject([sticker])
    const undone = await call("itasha_undo")
    expect(undone.stickers).toMatchObject([{ x: 500, y: 200, angle: 0 }])
    await page.click("#openStickers")
    await page.click("#stickers button")
    await expect(call("itasha_set_color", { color: "stock" })).rejects.toThrow(/sticker edit/)
    await page.click("#cancelSticker")
    await page.click("#leaveStudio")
    await page.click('#confirmDesign [value="discard"]')
    await expect(page.locator("#garage")).toBeVisible()
    await expect(call("game_get_state")).resolves.toMatchObject({ mode: "garage", errors: [] })
    await expect(call("itasha_get_design")).rejects.toThrow(/Open/)
    await page.click("#leaveGarage")
    await expect(page.locator("#itasha")).toBeVisible()
    await expect(call("game_get_state")).resolves.toMatchObject({ mode: "menu", errors: [] })
    await page.evaluate(() =>
      window.dispatchEvent(new ErrorEvent("error", { message: "test error" })),
    )
    await expect.poll(() => notified).toBe(true)
    await expect(call("game_get_state")).resolves.toMatchObject({ errors: ["test error"] })
  } finally {
    bridge.close()
  }
})
