import { expect, type Page, test } from "@playwright/test"

async function openBlankStudio(page: Page, action: "click" | "tap" = "click") {
  await page.locator("#itasha")[action]()
  await page.locator("#garageNew")[action]()
  await expect(page.locator("#studio")).toBeVisible()
  await expect(page.locator("#garage")).toBeHidden()
}

async function layout(page: Page, choice: "a" | "b" | "c", action: "click" | "tap" = "click") {
  const button = page.locator(`[data-layout-choice=${choice}]`)
  await page.locator("#layoutToggle")[action]()
  await button[action]()
  await expect(page.locator("#studioLayouts")).toBeHidden()
  await expect(page.locator("#studio")).toHaveAttribute("data-layout", choice)
  await expect(button).toHaveAttribute("aria-pressed", "true")
}

async function previewBox(page: Page, selector = "#modelPreview") {
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error("No preview")
  return { ...box, scale: Math.min(box.width / 9.5, box.height / 5.55) }
}

// Two exposed spots on the curved enamel in the default orthographic view.
async function enamel(page: Page, x = 0.2, y = -0.4) {
  const box = await previewBox(page)
  return { x: box.width / 2 + x * box.scale, y: box.height / 2 + y * box.scale }
}

async function magenta(page: Page, x = 0, y = 0, radius = 1, selector = "#modelPreview") {
  // Sample only the model, not color swatches on top of the canvas.
  const box = await previewBox(page, selector)
  return countMagenta(page, {
    x: box.x + box.width / 2 + (x - radius) * box.scale,
    y: box.y + box.height / 2 + (y - radius) * box.scale,
    width: 2 * radius * box.scale,
    height: 2 * radius * box.scale,
  })
}

async function countMagenta(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
) {
  const image = await page.screenshot({ clip })
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      new Blob([Uint8Array.fromBase64(data)], { type: "image/png" }),
    )
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")
    if (!ctx) throw new Error("No canvas")
    ctx.drawImage(bitmap, 0, 0)
    const bytes = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    bitmap.close()
    let n = 0
    for (let i = 0; i < bytes.length; i += 4)
      if (Math.min(bytes[i], bytes[i + 2]) > bytes[i + 1] + 65) n++
    return n
  }, image.toString("base64"))
}

async function uploadSticker(page: Page, color: string) {
  const png = await page.evaluate((color) => {
    const c = document.createElement("canvas")
    c.width = c.height = 96
    const ctx = c.getContext("2d")
    if (!ctx) throw new Error("No canvas")
    ctx.fillStyle = color
    ctx.fillRect(4, 4, 88, 88)
    return c.toDataURL().split(",")[1]
  }, color)
  await page.setInputFiles("#imageFile", {
    name: "sticker.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  })
  await expect(page.locator("#finishSticker")).toBeVisible()
  return png
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})

test("the garage retries a failed model load and studio navigation never starts the square", async ({
  page,
}) => {
  const requests: string[] = []
  page.on("request", (request) => requests.push(request.url()))
  await page.route("**/models/kestrel.glb", (route) => route.abort(), { times: 1 })
  await page.goto("/")
  const button = page.locator("#itasha")
  expect(requests.some((url) => url.endsWith("kestrel.glb"))).toBe(false)
  const garage = page.locator("#garage")
  const leaveGarage = page.locator("#leaveGarage")
  await button.click()
  await expect(garage).toBeVisible()
  await expect(page.locator("#garageError")).toBeVisible()
  await expect(leaveGarage).toBeFocused()
  // If the editor fails too, retry must still recover the garage.
  await page.route("**/models/kestrel.glb", (route) => route.abort(), { times: 1 })
  await page.click("#garageNew")
  await expect(garage).not.toHaveAttribute("inert", "")
  await page.click("#retryGarage")
  await expect(page.locator("#garageError")).toBeHidden()
  await expect(page.locator("#garageModel")).toBeVisible()
  await expect(page.locator("#garageSpin")).toBeEnabled()

  // A second model request initializes the editor. A failed attempt must not leave its canvas.
  await page.route("**/models/kestrel.glb", (route) => route.abort(), { times: 1 })
  await page.click("#garageNew")
  await expect(page.locator("#garageError")).toBeVisible()
  await expect(page.locator("#studio")).toBeHidden()
  await expect(page.locator("#modelPreview")).toHaveCount(0)
  await page.click("#retryGarage")
  await expect(page.locator("#leaveStudio")).toBeFocused()
  await page.click("#leaveStudio")
  await leaveGarage.click()
  await expect(button).toBeFocused()
  for (const locale of ["zh-TW", "en", "ja"]) {
    await page.selectOption("#language", locale)
    for (let n = 0; n < 2; n++) {
      await button.press("Enter")
      await expect(leaveGarage).toBeFocused()
      await expect(page.locator("#garageNew")).toBeEnabled()
      await page.locator("#garageNew").press("Enter")
      await expect(page.locator("#leaveStudio")).toBeFocused()
      await expect(garage).toBeHidden()
      await expect(page.locator("#modelPreview")).toHaveCount(1)
      await expect(page.locator("#libraryActions button")).toHaveCount(2)
      await expect(page.locator("#newDesign")).toBeVisible()
      await expect(page.locator("#game")).toBeHidden()
      await page.locator("#leaveStudio").press("Enter")
      await expect(garage).toBeVisible()
      await expect(page.locator("#modelPreview")).toHaveCount(0)
      await leaveGarage.press("Enter")
      await expect(button).toBeFocused()
    }
  }
  expect(requests.some((url) => url.includes("/textures/sky.webp"))).toBe(false)
})

test("the floating palette moves without painting and resets on re-entry", async ({ page }) => {
  await page.goto("/")
  await openBlankStudio(page)
  const studio = page.locator("#studio")
  const palette = page.locator("#palette")
  await expect(studio).toHaveAttribute("data-layout", "c")
  await expect(page.locator("[data-layout-choice=c]")).toHaveAttribute("aria-pressed", "true")
  await expect(studio.locator("canvas")).toHaveCount(1)
  await expect(page.locator("#toolOptions")).toBeHidden()
  await expect(page.locator("#currentInk span")).toBeVisible()
  await expect(palette).toBeInViewport()
  const initial = await palette.boundingBox()
  await page.locator("#grip").dragTo(page.locator("#modelPreview"), {
    targetPosition: { x: 120, y: 100 },
  })
  expect(await palette.boundingBox()).not.toEqual(initial)
  await expect(page.locator("#undo")).toBeDisabled()
  await layout(page, "b")
  await page.click("#rotateModel")
  await page.click("#leaveStudio")
  await page.click("#garageNew")
  await expect(studio).toHaveAttribute("data-layout", "c")
  await expect(page.locator("#paintModel")).toHaveAttribute("aria-pressed", "true")
  await expect.poll(() => palette.boundingBox()).toEqual(initial)
})

test("the floating layout picker has unnumbered choices and dismisses without painting", async ({
  page,
}) => {
  await page.goto("/")
  await page.selectOption("#language", "zh-TW")
  await openBlankStudio(page)
  const picker = page.locator("#studioLayouts")
  const toggle = page.getByRole("button", { name: "工具配置" })
  await expect(picker).toBeHidden()
  await toggle.press("Enter")
  await expect(picker.getByRole("button")).toHaveText(["右側工具箱", "底部工具列", "浮動工具盤"])
  await expect(picker.getByRole("button", { pressed: true })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(picker).toBeHidden()
  await expect(toggle).toBeFocused()

  await toggle.click()
  await page.locator("#modelPreview").click({ position: await enamel(page) })
  await expect(picker).toBeHidden()
  await expect(page.locator("#undo")).toBeDisabled()
  await toggle.press("Enter")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("Enter")
  await expect(page.locator("#studio")).toHaveAttribute("data-layout", "b")
  await expect(picker).toBeHidden()
  await expect(toggle).toBeFocused()
})

test("holding Enter cannot overwrite the original or reopen Save after making a copy", async ({
  page,
}) => {
  await page.goto("/")
  await openBlankStudio(page)
  const open = page.locator("#openSave")
  const name = page.locator("#designName")
  await open.click()
  await name.fill("Original")
  await page.click("#saveApply")
  await expect(open).toBeFocused()
  await page.click("#paintModel")
  await page.fill("#hex", "#ff00ff")
  await page.click("#setBody")

  await open.focus()
  await page.keyboard.down("Enter")
  await expect(name).toBeFocused()
  await page.keyboard.down("Enter")
  await page.keyboard.up("Enter")
  await expect(page.locator("#studio")).not.toHaveAttribute("inert", "")
  await expect(name).toBeFocused()
  await name.fill("Copy")
  await page.focus("#saveAs")
  await page.keyboard.down("Enter")
  await expect(open).toBeFocused()
  await page.keyboard.down("Enter")
  await page.keyboard.up("Enter")
  await expect(page.locator("#saveDialog")).toBeHidden()

  await page.click("#leaveStudio")
  await expect(page.locator("#garageName")).toHaveText("Copy")
  await page.reload()
  await page.click("#itasha")
  await expect(page.locator("#garageName")).toHaveText("Original")
  await page.click("#garageEdit")
  await expect(page.locator("#stockPaint")).toHaveAttribute("aria-pressed", "true")
})

test("canceling a save keeps the draft; editing and copying preserve garage selection", async ({
  page,
}) => {
  await page.goto("/")
  await openBlankStudio(page)
  const open = page.locator("#openSave")
  const dialog = page.locator("#saveDialog")
  const name = page.locator("#designName")
  await expect(name).toBeHidden()
  await expect(page.locator("#saveAs")).toBeHidden()
  await open.click()
  await expect(name).toBeFocused()
  await expect(page.locator("#saveAs")).toBeDisabled()
  await name.fill("Original")
  await name.press("Enter")
  await expect(dialog).toBeHidden()
  await expect(open).toBeFocused()
  await open.click()
  await expect(page.locator("#saveAs")).toBeEnabled()
  await name.fill("Cancelled")
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await open.click()
  await expect(name).toHaveValue("Original")
  await page.click("#closeSave")
  await page.click("#leaveStudio")
  await expect(page.locator("#garageName")).toHaveText("Original")
  const poster = await page.evaluate(async (url) => {
    const { gallery }: typeof import("../src/itasha/storage") = await import(url)
    const { items } = await gallery()
    const saved = items[0].poster
    if (!saved) return null
    const image = await createImageBitmap(saved)
    const shape = [image.width, image.height]
    image.close()
    return shape
  }, "/src/itasha/storage.ts")
  expect(poster).toEqual([384, 216])
  await page.click("#garageEdit")
  await open.click()
  await expect(name).toHaveValue("Original")
  await expect(page.locator("#saveAs")).toBeEnabled()
  await name.fill("Renamed")
  await page.click("#saveDesign")
  await expect(dialog).toBeHidden()
  await page.click("#leaveStudio")
  await expect(page.locator("#garageName")).toHaveText("Renamed")
  await expect(page.locator("#garageCards button")).toHaveCount(3) // Built-ins and the renamed design.
  await page.click("#garageEdit")
  // Give the same-name copy a different base to identify it after abandoning a blank draft.
  await page.click("#paintModel")
  await page.fill("#hex", "#ff00ff")
  await page.click("#setBody")
  await open.click()
  await page.click("#saveAs")
  await expect(dialog).toBeHidden()
  await page.click("#newDesign")
  await page.click("#leaveStudio")
  await expect(page.locator("#garageName")).toHaveText("Renamed")
  await page.click("#garageEdit")
  await expect(page.locator("#baseInk")).toHaveValue("#ff00ff")
  await page.click("#leaveStudio")
  await expect(page.locator("#garageCards button").filter({ hasText: "Renamed" })).toHaveCount(2)
  await page.click("#leaveGarage")
  await expect(page.locator("#itasha")).toBeFocused()
})

test("layout changes preserve the brush, zoom, paint and history", async ({ page }) => {
  await page.setViewportSize({ width: 1350, height: 822 })
  await page.goto("/")
  await openBlankStudio(page)
  const preview = page.locator("#modelPreview")
  const pink = () => magenta(page)
  await expect(page.locator("#paintModel")).toHaveAttribute("aria-pressed", "true")
  await page.click("#paintModel")
  await page.fill("#hex", "#ff00ff")
  await preview.click({ position: { x: 10, y: 100 } })
  await expect(page.locator("#undo")).toBeDisabled()
  expect(await pink()).toBe(0)
  const position = await enamel(page)
  await preview.click({ position })
  await expect.poll(pink).toBeGreaterThan(8)
  const normal = await pink()
  await page.click("#zoomIn")
  await page.click("#zoomIn")
  await layout(page, "a")
  await expect(page.locator("#hex")).toHaveValue(/^#ff00ff$/i)
  await page.click("#undo")
  await expect.poll(pink).toBe(0)
  await layout(page, "b")
  await page.click("#redo")
  await expect.poll(pink).toBeGreaterThan(0)
  await layout(page, "c")
  await expect.poll(pink).toBeGreaterThan(normal * 1.4)
  const zoomed = await pink()
  await page.click("#zoomOut")
  await expect.poll(pink).toBeLessThan(zoomed)
  await page.click("[data-view=detail]")
  await expect(page.locator("[data-view=detail]")).toHaveAttribute("aria-pressed", "true")
  await page.click("#resetPreview")
  await page.click("#eraser")
  await preview.click({ position })
  await expect.poll(pink).toBeLessThan(normal / 2)
  await page.click("#undo")
  await expect.poll(pink).toBeGreaterThan(8)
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
  await openBlankStudio(page)
  await layout(page, "a")
  const preview = page.locator("#modelPreview")
  const stickers = page.locator("#stickers button")
  const pink = () => magenta(page)
  const position = await enamel(page)
  const other = await enamel(page, -0.39, -0.2)
  await page.fill("#hex", "#ff00ff")
  await preview.click({ position })
  await expect.poll(pink).toBeGreaterThan(0)
  await page.setInputFiles("#imageFile", {
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid"),
  })
  await expect(page.locator("#studioNotice")).toContainText("valid PNG")
  expect(await pink()).toBeGreaterThan(0)
  const png = await uploadSticker(page, "#00ff00")
  await preview.click({ position })
  await expect.poll(pink).toBe(0)
  await page.locator("#scaleSticker").press("ArrowRight")
  await page.locator("#rotateSticker").press("ArrowLeft")
  await layout(page, "b")
  await layout(page, "c")
  await layout(page, "a")
  await expect(page.locator("#scaleSticker")).toHaveValue("101")
  await page.click("#finishSticker")
  await page.evaluate((data) => {
    const transfer = new DataTransfer()
    transfer.items.add(
      new File([Uint8Array.fromBase64(data)], "clipboard.png", { type: "image/png" }),
    )
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer }))
  }, png)
  await expect(page.locator("#finishSticker")).toBeVisible()
  await preview.click({ position: other })
  await page.click("#finishSticker")
  await expect(stickers).toHaveCount(2)
  await page.click("#openSave")
  await page.fill("#designName", "A")
  await page.click("#saveApply")
  await expect(page.locator("#studioNotice")).toContainText("Applied")
  await page.click("#clearPaint")
  await expect(stickers).toHaveCount(0)
  await expect.poll(pink).toBe(0)
  await page.click("#openSave")
  await expect(page.locator("#designName")).toHaveValue("A")
  await page.fill("#designName", "B")
  await page.click("#saveAs")
  await expect(page.locator("#studioNotice")).toContainText("saved")
  await page.reload()
  await page.click("#itasha")
  await expect(page.locator("#garageName")).toHaveText("A")
  await expect(page.locator("#garageStatus")).toHaveText("In use")
  await page.click("#garageDelete")
  await expect(page.locator("#garageDeleteName")).toHaveText("A")
  await page.click('[value="cancel"]')
  await expect(page.locator("#garageCards button")).toHaveCount(4)
  await page.click("#garageEdit")
  await layout(page, "a")
  await expect(stickers).toHaveCount(2)
  await stickers.first().click()
  await expect(page.locator("#rotateSticker")).toHaveValue("-1")
  await expect(page.locator("#scaleSticker")).toHaveValue("101")
  await preview.click({ position: other })
  await expect.poll(pink).toBeGreaterThan(0)
  await page.click("#cancelSticker")
  await expect.poll(pink).toBe(0)
  await stickers.first().click()
  await page.click("#deleteSticker")
  await expect(stickers).toHaveCount(1)
  await expect.poll(pink).toBeGreaterThan(0)
  await page.click("#leaveStudio")
  await page.click('[value="cancel"]')
  await page.click("#leaveStudio")
  await page.click('[value="discard"]')
  await expect(page.locator("#garageName")).toHaveText("A")
  await page.click("#leaveGarage")
  await expect(page.locator("#itasha")).toBeFocused()
  expect(uploads).toEqual([])
})

test("Rotate sends canvas arrows to the camera without creating a sticker edit", async ({
  page,
}) => {
  await page.goto("/")
  await openBlankStudio(page)
  await page.click("#openStickers")
  await uploadSticker(page, "#ff00ff")
  await page.click("#finishSticker")
  await page.click("#openStickers")
  await page.click("#stickers button")
  await page.click("#rotateModel")
  const full = page.locator('[data-view="full"]')
  await expect(full).toHaveAttribute("aria-pressed", "true")
  await page.locator("#modelPreview").press("ArrowRight")
  await expect(full).toHaveAttribute("aria-pressed", "false")
  await page.click("#finishSticker")
  await page.click("#undo")
  await expect(page.locator("#stickers button")).toHaveCount(0)
})

test("a sticker placed on bare enamel survives reload without a base coat", async ({ page }) => {
  await page.goto("/")
  await openBlankStudio(page)
  await page.click("#openStickers")
  await uploadSticker(page, "#ff00ff")
  await page.locator("#modelPreview").click({ position: await enamel(page) })
  await page.click("#finishSticker")
  await expect.poll(() => magenta(page)).toBeGreaterThan(100)
  await page.click("#openSave")
  await page.click("#saveApply")
  await expect(page.locator("#studioNotice")).not.toBeEmpty()
  await page.reload()
  await page.click("#itasha")
  await page.click("#garageEdit")
  await expect.poll(() => magenta(page)).toBeGreaterThan(100)
  await page.click("#openStickers")
  await expect(page.locator("#stickers button")).toHaveCount(1)
})

test("wheel stickers and barrel paint stay separate through save, garage preview and re-edit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("/")
  await openBlankStudio(page)
  await page.click('[data-view="side"]')
  const canvas = page.locator("#modelPreview")
  const wheel = () => magenta(page, -0.14, 1.16, 0.4)
  const neighbor = () => magenta(page, 0.78, 1.16, 0.4)
  const barrel = () => magenta(page, -1.57, -0.58, 0.3)
  await page.click("#paintModel")
  await page.fill("#hex", "#ff00ff")
  await canvas.click({ position: await enamel(page, -1.57, -0.58) })
  await expect.poll(barrel).toBeGreaterThan(12)
  await page.click("#openStickers")
  await uploadSticker(page, "#ff00ff")
  await canvas.click({ position: await enamel(page, -0.14, 1.16) })
  // An oversized, rotated sticker must not reach the next wheel in the atlas.
  await page.locator("#scaleSticker").press("End")
  await page.locator("#rotateSticker").press("ArrowRight")
  await page.click("#finishSticker")
  await expect.poll(wheel).toBeGreaterThan(200)
  expect(await neighbor()).toBe(0)
  await page.click("#undo")
  await expect.poll(wheel).toBe(0)
  expect(await barrel()).toBeGreaterThan(12)
  await page.click("#redo")
  await page.click("#openSave")
  await page.click("#saveApply")
  await expect(page.locator("#studioNotice")).not.toBeEmpty()
  await page.click("#leaveStudio")
  await expect(page.locator("#garageEdit")).toBeEnabled()
  await expect.poll(() => magenta(page, -0.52, 1.14, 0.5, "#garageModel")).toBeGreaterThan(50)
  await page.reload()
  await page.click("#itasha")
  await page.click("#garageEdit")
  await page.click('[data-view="side"]')
  await expect.poll(wheel).toBeGreaterThan(200)
  expect(await neighbor()).toBe(0)
  expect(await barrel()).toBeGreaterThan(12)
  await page.click("#openStickers")
  await page.click("#stickers button")
  await expect(page.locator("#scaleSticker")).toHaveValue("400")
  await expect(page.locator("#rotateSticker")).toHaveValue("1")
})

test("the painted wheel turns with its batch and picks up mud", async ({ page }) => {
  await page.goto("/")
  const [clean, muddy, turned, restored] = await page.evaluate(async (url) => {
    const { wheelSamples }: typeof import("./wheel-paint") = await import(url)
    return wheelSamples()
  }, "/e2e/wheel-paint.ts")
  for (const sample of [clean, muddy, turned]) {
    expect(sample.count).toBeGreaterThan(400)
    expect(sample.calls).toBe(clean.calls)
  }
  expect(clean.x).toBeGreaterThan(70)
  expect(turned.x).toBeLessThan(58)
  expect(muddy.brightness).toBeLessThan(clean.brightness * 0.85)
  expect(restored).toEqual(clean)
})

test("the applied barrel and one wheel render on the playable model", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 })
  await page.goto("/")
  await page.evaluate(
    async ([designUrl, storageUrl]) => {
      const { createDesign }: typeof import("../src/itasha/design") = await import(designUrl)
      const { saveDesign }: typeof import("../src/itasha/storage") = await import(storageUrl)
      const design = createDesign()
      for (const { paint } of [design.panels.wheelR2, design.panels.barrel]) {
        const ctx = paint.getContext("2d")
        if (!ctx) throw new Error("No canvas")
        ctx.fillStyle = "#ff00ff"
        ctx.fillRect(0, 0, paint.width, paint.height)
      }
      await saveDesign(null, "moving parts", design, true)
    },
    ["/src/itasha/design.ts", "/src/itasha/storage.ts"],
  )
  for (const mode of ["free", "start", "overhead"]) {
    await page.click(`#${mode}`)
    await expect(page.locator("#stage")).toBeFocused()
    if (mode === "overhead") {
      // Only the top of the barrel is visible from directly above.
      await expect
        .poll(() => countMagenta(page, { x: 320, y: 180, width: 260, height: 240 }))
        .toBeGreaterThan(10)
    } else {
      await expect
        .poll(() => countMagenta(page, { x: 520, y: 312, width: 90, height: 50 }))
        .toBeGreaterThan(20)
      expect(await countMagenta(page, { x: 498, y: 434, width: 24, height: 44 })).toBeGreaterThan(
        10,
      )
      expect(await countMagenta(page, { x: 468, y: 434, width: 24, height: 44 })).toBe(0)
    }
    await page.keyboard.press("Escape")
    await page.click("#backToMenu")
  }
})

test.describe("mobile studio", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })

  test("the first tap paints and history follows touch layout changes", async ({ page }) => {
    await page.goto("/")
    await openBlankStudio(page, "tap")
    await expect(page.locator("#studio")).toHaveAttribute("data-layout", "c")
    await expect(page.locator("#paintModel")).toHaveAttribute("aria-pressed", "true")
    await page.locator("#modelPreview").tap({ position: await enamel(page) })
    await layout(page, "a", "tap")
    await page.tap("#undo")
    await expect(page.locator("#undo")).toBeDisabled()
    await layout(page, "b", "tap")
    await page.tap("#redo")
    await layout(page, "c", "tap")
    await expect(page.locator("#undo")).toBeEnabled()
  })

  test("touch orbit adds no paint and denied saves keep the draft", async ({ page }) => {
    await page.goto("/")
    await page.selectOption("#language", "en")
    await openBlankStudio(page, "tap")
    await layout(page, "a", "tap")
    await page.fill("#hex", "#ff00ff")
    await layout(page, "c", "tap")
    await page.locator("#modelPreview").tap({ position: await enamel(page) })
    const pink = () => magenta(page)
    await expect.poll(pink).toBeGreaterThan(0)
    await page.tap("#rotateModel")
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.locator("#rotateModel")).toHaveAttribute("aria-pressed", "true")
    const preview = page.locator("#modelPreview")
    const beforeOrbit = await preview.screenshot()
    const box = await previewBox(page)
    const point = await enamel(page)
    const cdp = await page.context().newCDPSession(page)
    for (const [type, dx] of [
      ["touchStart", 0],
      ["touchMove", 80],
    ] as const) {
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: [{ x: box.x + point.x + dx, y: box.y + point.y }],
      })
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await expect.poll(async () => (await preview.screenshot()).equals(beforeOrbit)).toBe(false)
    await page.tap("#resetPreview")
    await page.tap("#undo")
    await expect(page.locator("#undo")).toBeDisabled()
    await expect.poll(pink).toBe(0)
    await page.tap("#redo")
    const database = await page.evaluateHandle(() => window.indexedDB)
    await page.evaluate(() => {
      Object.defineProperty(window, "indexedDB", { value: undefined, configurable: true })
    })
    await page.tap("#openSave")
    await page.fill("#designName", "Draft")
    await page.tap("#saveApply")
    await expect(page.locator("#saveError")).toContainText("storage")
    await expect(page.locator("#designName")).toHaveValue("Draft")
    await page.evaluate((value) => {
      Object.defineProperty(window, "indexedDB", { value })
    }, database)
    await page.tap("#saveDesign")
    await expect(page.locator("#saveDialog")).toBeHidden()
    await expect(page.locator("#studioNotice")).toContainText("saved")
    await expect.poll(pink).toBeGreaterThan(0)
    await page.tap("#undo")
    await page.tap("#newDesign")
    await expect(page.locator("#confirmDesign")).toBeVisible()
  })
})
