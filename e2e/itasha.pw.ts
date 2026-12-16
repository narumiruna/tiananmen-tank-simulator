import { expect, type Page, test } from "@playwright/test"

async function pixel(page: Page, x = 512, y = 96) {
  return page.locator("#artboard").evaluate(
    (canvas: HTMLCanvasElement, [x, y]) => {
      const ctx = canvas.getContext("2d")
      if (!ctx) throw new Error("Missing artboard")
      return Array.from(ctx.getImageData(x, y, 1, 1).data)
    },
    [x, y],
  )
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})

test("the studio retries a failed model load, returns focus and never starts the square", async ({
  page,
}) => {
  const requests: string[] = []
  page.on("request", (request) => requests.push(request.url()))
  await page.route("**/models/kestrel.glb", (route) => route.abort(), { times: 1 })
  await page.goto("/")
  const button = page.locator("#itasha")
  expect(requests.some((url) => url.endsWith("kestrel.glb"))).toBe(false)
  await button.click()
  await expect(page.locator("#loadError")).toBeVisible()
  await expect(button).toBeFocused()
  for (const locale of ["zh-TW", "en", "ja"]) {
    await page.selectOption("#language", locale)
    for (let n = 0; n < 2; n++) {
      await button.press("Enter")
      await expect(page.locator("#leaveStudio")).toBeFocused()
      await expect(page.locator("#game")).toBeHidden()
      await page.locator("#leaveStudio").press("Enter")
      await expect(button).toBeFocused()
    }
  }
  expect(requests.some((url) => url.includes("/textures/sky.webp"))).toBe(false)
})

test("paint, paste and edit independent stickers, save copies and discard only unsaved changes", async ({
  page,
}) => {
  const uploads: string[] = []
  page.on("request", (request) => {
    if (request.method() !== "GET") uploads.push(request.url())
  })
  await page.goto("/")
  await page.selectOption("#language", "en")
  await page.click("#itasha")
  await page.fill("#hex", "#ff0000")
  await page.click("#artboard")
  expect(await pixel(page)).toEqual([255, 0, 0, 255])
  await page.click("#undo")
  expect(await pixel(page)).toEqual([82, 120, 130, 255])
  await page.click("#redo")
  await page.click('[data-face="right"]')
  expect(await pixel(page)).toEqual([82, 120, 130, 255])
  await page.click('[data-face="left"]')
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas")
    c.width = c.height = 64
    const ctx = c.getContext("2d") as CanvasRenderingContext2D
    ctx.fillStyle = "#00ff00"
    ctx.fillRect(4, 4, 56, 56)
    return c.toDataURL().split(",")[1]
  })
  const input = page.locator("#imageFile")
  await input.setInputFiles({
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid"),
  })
  await expect(page.locator("#studioNotice")).toContainText("valid PNG")
  expect(await pixel(page)).toEqual([255, 0, 0, 255])
  await input.setInputFiles({
    name: "sticker.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  })
  await expect(page.locator("#finishSticker")).toBeVisible()
  expect(await pixel(page)).toEqual([0, 255, 0, 255])
  await page.locator("#scaleSticker").press("ArrowRight")
  await page.locator("#rotateSticker").press("ArrowLeft")
  await page.click("#finishSticker")
  await page.evaluate((data) => {
    const transfer = new DataTransfer()
    transfer.items.add(
      new File([Uint8Array.fromBase64(data)], "clipboard.png", { type: "image/png" }),
    )
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer }))
  }, png)
  await expect(page.locator("#finishSticker")).toBeVisible()
  await page.locator("#artboard").click({ position: { x: 5, y: 5 } })
  await page.click("#finishSticker")
  await expect(page.locator("#stickers button")).toHaveCount(2)
  await page.fill("#designName", "A")
  await page.click("#saveApply")
  await expect(page.locator("#studioNotice")).toContainText("Applied")
  await page.fill("#designName", "B")
  await page.click("#clearPanel")
  await page.click("#saveAs")
  await expect(page.locator("#studioNotice")).toContainText("saved")
  await page.reload()
  await page.click("#itasha")
  await page.click("#myDesigns")
  const original = page.locator("#designs article").filter({ hasText: "In use" })
  await expect(original).toContainText("A")
  await original.getByText("Delete").click()
  await page.click('[value="cancel"]')
  await expect(page.locator("#designs article")).toHaveCount(2)
  await original.getByText("Edit").click()
  await page.locator("#stickers button").first().click()
  await expect(page.locator("#rotateSticker")).toHaveValue("-1")
  await expect(page.locator("#scaleSticker")).toHaveValue("101")
  await page.locator("#artboard").click({ position: { x: 6, y: 6 } })
  expect(await pixel(page)).toEqual([255, 0, 0, 255])
  await page.click("#cancelSticker")
  expect(await pixel(page)).toEqual([0, 255, 0, 255])
  await page.click("#clearPanel")
  await page.click("#leaveStudio")
  await page.click('[value="cancel"]')
  await page.click("#leaveStudio")
  await page.click('[value="discard"]')
  await expect(page.locator("#itasha")).toBeFocused()
  expect(uploads).toEqual([])
})

test.describe("mobile studio", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test("touch painting survives preview gestures and rotation; denied saves keep the draft", async ({
    page,
  }) => {
    await page.goto("/")
    await page.locator("#itasha").tap()
    await page.locator("#artboard").tap()
    expect(await pixel(page)).toEqual([255, 210, 120, 255])
    await page.locator("#previewView").tap()
    await page.setViewportSize({ width: 844, height: 390 })
    await page.locator("#modelPreview").scrollIntoViewIfNeeded()
    const before = await page.locator("#artboard").evaluate((c: HTMLCanvasElement) => c.toDataURL())
    const cdp = await page.context().newCDPSession(page)
    for (const [type, x] of [
      ["touchStart", 380],
      ["touchMove", 460],
      ["touchEnd", 0],
    ] as const) {
      await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x ? [{ x, y: 210 }] : [] })
    }
    await page.locator("#drawView").tap()
    expect(
      await page.locator("#artboard").evaluate((c: HTMLCanvasElement) => c.toDataURL()),
    ).toEqual(before)
    await page.evaluate(() => Object.defineProperty(window, "indexedDB", { value: undefined }))
    await page.locator("#saveApply").tap()
    await expect(page.locator("#studioNotice")).not.toBeEmpty()
    expect(await pixel(page)).toEqual([255, 210, 120, 255])
    await page.locator("#newDesign").tap()
    await expect(page.locator("#confirmDesign")).toBeVisible()
  })
})
