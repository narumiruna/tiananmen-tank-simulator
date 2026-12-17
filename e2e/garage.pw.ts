import { expect, type Page, test } from "@playwright/test"
import type { GarageView } from "../src/itasha/storage"

type Storage = typeof import("../src/itasha/storage")
type Design = typeof import("../src/itasha/design")
const storage = "/src/itasha/storage.ts"

async function seed(page: Page, count: number) {
  return page.evaluate(
    async ({ count, storage, designs }) => {
      const db: Storage = await import(storage)
      const { createDesign }: Design = await import(designs)
      const design = createDesign()
      for (let i = 0; i < count; i++) {
        design.color = i % 2 ? "#00cceb" : "#db1532"
        await db.saveDesign(null, `Paint ${i}`, design, false)
      }
      return (await db.gallery()).items.map(({ id, name }) => ({ id, name }))
    },
    { count, storage, designs: "/src/itasha/design.ts" },
  )
}
async function active(page: Page) {
  return page.evaluate(async (url) => {
    const db: Storage = await import(url)
    return (await db.gallery()).active
  }, storage)
}
async function view(page: Page, next: GarageView) {
  await page.click("#garageViewToggle")
  await page.click(`[data-view-choice=${next}]`)
  await expect(page.locator("#garageViews")).toBeHidden()
  await expect(page.locator("#garage")).toHaveAttribute("data-view", next)
}

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await page.selectOption("#language", "en")
})

test("a clean garage offers both built-ins and three browse modes without creating designs", async ({
  page,
}) => {
  await page.selectOption("#language", "zh-TW")
  const garage = page.getByRole("button", { name: "車庫", exact: true })
  await garage.press("Enter")
  await expect(page.locator("#garageEmpty")).toBeVisible()
  await expect(page.locator("#garageEdit, #garageDelete").filter({ visible: true })).toHaveCount(0)
  await expect(page.locator("#garageNext")).toBeVisible()
  await expect(page.locator("#garagePrev")).toBeVisible()
  await expect(page.locator("#garageCards button:visible")).toContainText("維尼")
  await expect(page.locator("#garageApply")).toBeDisabled()
  await expect(page.locator("#garageNew")).toBeEnabled()
  const picker = page.getByRole("button", { name: "瀏覽模式" })
  const options = page.locator("#garageViews button")
  await picker.press("Enter")
  await expect(options).toHaveText(["環形轉盤", "縮圖展台", "塗裝牆"])
  await expect(options.first()).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(options.nth(1)).toBeFocused()
  await expect(options.first()).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Escape")
  await expect(picker).toBeFocused()
  await picker.press("Space")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("Space")
  await expect(picker).toBeFocused()
  await expect(page.locator("#garageCards span")).toHaveText(["原廠塗裝", "維尼"])
  for (const img of await page.locator("#garageCards img").all()) {
    await expect(img).toHaveJSProperty("naturalWidth", 384)
  }
  await page.click("#leaveGarage")
  await expect(garage).toBeFocused()
  await page.reload()
  await page.click("#itasha")
  await expect(page.locator("#garage")).toHaveAttribute("data-view", "wall")
  expect(await seed(page, 0)).toEqual([])
})

test("Winnie survives reload and stays separate from a saved design with the same name", async ({
  page,
}) => {
  await page.evaluate(async (url) => {
    const db: Storage = await import(url)
    await db.saveDesign(null, "Winnie", await db.loadDesign(null), false)
  }, storage)
  await page.click("#itasha")
  await expect(page.locator("#garageCards span")).toHaveText(["Original paint", "Winnie", "Winnie"])
  await page.click("#garageNext")
  await expect(page.locator("#garagePosition")).toHaveText("2 / 3")
  await expect(page.locator("#garageEdit")).toBeHidden()
  await expect(page.locator("#garageDelete")).toBeHidden()
  const apply = page.locator("#garageApply")
  await expect(apply).toBeEnabled()
  expect(await active(page)).toBeNull()
  await apply.click()
  await expect(apply).toHaveText("In use")
  await page.reload()
  const look = await page.evaluate(async (url) => {
    const db: Storage = await import(url)
    const design = await db.activeDesign()
    if (!design) throw new Error("Missing built-in design")
    const { top, upper } = design.panels
    return {
      color: design.color,
      stickers: [top, upper].map(({ stickers: [{ image, x, y, scale, angle }] }) => [
        image.width,
        image.height,
        x,
        y,
        scale,
        angle,
      ]),
    }
  }, storage)
  expect(look).toEqual({
    color: "#ffbb3d",
    stickers: [
      [1024, 992, 512, 304, 1, 0],
      [768, 768, 384, 384, 1, 0],
    ],
  })
  await page.click("#itasha")
  await expect(page.locator("#garagePosition")).toHaveText("2 / 3")
  await expect(apply).toHaveText("In use")
  await page.click("#garageNext")
  await expect(page.locator("#garageEdit")).toBeEnabled()
  await page.click("#garageDelete")
  await page.click('#garageDeleteDialog [value="delete"]')
  await expect(page.locator("#garagePosition")).toHaveText("2 / 2")
  await expect(apply).toHaveText("In use")
  expect(await seed(page, 0)).toEqual([])
  await page.click("#garagePrev")
  await expect(apply).toHaveText("Restore original")
  await apply.click()
  await expect(apply).toHaveText("In use")
  expect(await active(page)).toBeNull()
})

test("changing views preserves orbit, zoom and preview without applying, and wall detail returns focus", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const [a, b] = await seed(page, 2)
  await page.click("#itasha")
  const name = page.locator("#garageName")
  const model = page.locator("#garageModel")
  const apply = page.locator("#garageApply")
  await page.click("#garageNext")
  await page.click("#garageNext")
  await expect(name).toHaveText(a.name)
  await page.click("#garageViewToggle")
  await apply.click()
  await expect(page.locator("#garageViews")).toBeHidden()
  expect(await active(page)).toBeNull()
  await apply.click()
  await expect(apply).toHaveText("In use")
  expect(await active(page)).toBe(a.id)
  await page.locator("#garageNext").press("ArrowRight")
  await expect(name).toHaveText(b.name)
  await expect(apply).toBeEnabled()
  await model.press("ArrowRight")
  await model.hover()
  await page.mouse.wheel(0, -110)
  await page.click("#garageViewToggle")
  await page.keyboard.press("Escape")
  // Omit overlay controls and the picker focus ring at the upper edge of the canvas.
  const box = await model.boundingBox()
  if (!box) throw new Error("Missing garage preview")
  const frame = () =>
    page.screenshot({
      clip: { ...box, y: box.y + 12, height: box.height - 12 },
      style: "#garageCards, #garageStage button { visibility:hidden }",
    })
  const pose = await frame()
  await view(page, "strip")
  await expect(page.locator("#garageCards [aria-current=true]")).toContainText(b.name)
  const cards = page.locator("#garageCards button")
  await expect(cards.filter({ hasText: a.name }).locator("strong")).toBeVisible()
  await view(page, "wall")
  const card = cards.filter({ hasText: b.name })
  await card.click()
  await expect(model).toBeVisible()
  await page.click("#leaveGarage")
  await expect(card).toBeFocused()
  await card.press("Enter")
  await view(page, "ring")
  await expect(name).toHaveText(b.name)
  await expect.poll(async () => (await frame()).equals(pose)).toBe(true)
  await page.click("#garageReset")
  await expect.poll(async () => (await frame()).equals(pose)).toBe(false)
  await view(page, "wall")
  await card.click()
  await page.click("#garageEdit")
  await expect(page.locator("#studio")).toHaveAttribute("data-layout", "c")
  await page.click("#leaveStudio")
  await expect(card).toHaveAttribute("aria-current", "true")
  await expect(page.locator("#garage")).toHaveAttribute("data-view", "wall")
  await view(page, "ring")
  await page.click("#leaveGarage")
  await page.click("#itasha")
  await expect(name).toHaveText(a.name)
  await page.click("#garagePrev")
  await page.click("#garagePrev")
  await expect(apply).toHaveText("Restore original")
  await apply.click()
  await expect(apply).toHaveText("In use")
  expect(await active(page)).toBeNull()
})

test("only visible legacy cards request layers; one canvas survives rapid changes and stale failures", async ({
  page,
}) => {
  const items = await seed(page, 14)
  const reads: string[] = []
  await page.exposeFunction("recordRead", (id: string) => reads.push(id))
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === "designs")
        (window as unknown as { recordRead: (id: IDBValidKey | IDBKeyRange) => void }).recordRead(
          key,
        )
      return get.call(this, key)
    }
  })
  await page.click("#itasha")
  const side = page.locator("#garageCards button:visible img")
  await expect(side).toHaveCount(2)
  await expect(side.first()).toHaveJSProperty("naturalWidth", 384)
  await expect(side.last()).toHaveJSProperty("naturalWidth", 384)
  expect(reads).toEqual([items.at(-1)?.id])
  await page.click("#garageNext")
  await expect(page.locator("#garageApply")).toBeEnabled()
  await expect(page.locator("#garageCards [data-offset='1'] img")).toHaveJSProperty(
    "naturalWidth",
    384,
  )
  expect(new Set(reads)).toEqual(new Set([items[0].id, items.at(-1)?.id]))
  const canvas = await page.locator("#garageModel").elementHandle()
  await page.evaluate(() => {
    const decode = window.createImageBitmap
    let slow = true
    window.createImageBitmap = async (...args: Parameters<typeof createImageBitmap>) => {
      if (slow) {
        slow = false
        await new Promise((resolve) => window.setTimeout(resolve, 500))
        throw new Error("stale image")
      }
      return decode(...args)
    }
  })
  await page.click("#garageNext")
  await expect.poll(() => reads.filter((id) => id === items[0].id).length).toBe(2)
  await page.click("#garageNext")
  await expect(page.locator("#garageEdit")).toBeEnabled()
  await view(page, "strip")
  await view(page, "ring")
  await expect(page.locator("#garageCards [data-offset='1'] img")).toHaveJSProperty(
    "naturalWidth",
    384,
  )
  await expect(page.locator("#garageName")).toHaveText(items[1].name)
  await expect(page.locator("#garageError")).toBeHidden()
  expect(await canvas?.evaluate((e) => e === document.querySelector("#garage canvas"))).toBe(true)
  await expect(page.locator("#garage canvas")).toHaveCount(1)
  await view(page, "wall")
  const wall = page.locator("#garageCards")
  const last = wall.locator("button").last()
  await last.scrollIntoViewIfNeeded()
  const top = await wall.evaluate((e) => e.scrollTop)
  expect(top).toBeGreaterThan(0)
  await last.click()
  await page.click("#leaveGarage")
  await expect(last).toBeFocused()
  expect(await wall.evaluate((e) => e.scrollTop)).toBe(top)
  await page.click("#leaveGarage")
  await expect(page.locator("#garage canvas")).toHaveCount(0)
})

test("blocked storage is not an empty garage, and failed activation or a missing design never changes the active ID", async ({
  page,
}) => {
  const [a, b] = await seed(page, 2)
  const database = await page.evaluateHandle(() => window.indexedDB)
  await page.evaluate(
    async ({ storage, id }) => {
      const db: Storage = await import(storage)
      await db.activate(id)
      Object.defineProperty(window, "indexedDB", { value: undefined, configurable: true })
    },
    { storage, id: a.id },
  )
  await page.click("#itasha")
  await expect(page.locator("#garageError")).toBeVisible()
  await expect(page.locator("#garageEmpty")).toBeHidden()
  await page.evaluate(
    (value) => Object.defineProperty(window, "indexedDB", { value, configurable: true }),
    database,
  )
  await page.click("#retryGarage")
  await expect(page.locator("#garageName")).toHaveText(a.name)
  await page.click("#garageNext")
  await expect(page.locator("#garageApply")).toBeEnabled()
  await page.evaluate(
    async ({ storage, id }) => {
      const db: Storage = await import(storage)
      await db.deleteDesign(id)
    },
    { storage, id: b.id },
  )
  await page.click("#garageApply")
  await expect(page.locator("#garageError")).toBeVisible()
  expect(await active(page)).toBe(a.id)
  await page.click("#garagePrev")
  await expect(page.locator("#garageEdit")).toBeEnabled()
  await page.click("#garageSpin")
  await page.click("#garageNext")
  await expect(page.locator("#garageError")).toContainText("Cannot load")
  await expect(page.locator("#garageSpin")).toHaveAttribute("aria-pressed", "false")
  await expect(page.locator("#garageSpin")).toBeDisabled()
  await expect(page.locator("#garageModel")).toBeHidden()
  await expect(page.locator("#garageApply")).toBeDisabled()
  expect(await active(page)).toBe(a.id)
})

test("deleting a preview requires confirmation and only deleting the active design restores stock", async ({
  page,
}) => {
  const [a, b] = await seed(page, 2)
  await page.click("#itasha")
  await page.click("#garageNext")
  await page.click("#garageNext")
  await page.click("#garageApply")
  await expect(page.locator("#garageApply")).toHaveText("In use")
  await page.click("#garageNext")
  const remove = page.locator("#garageDelete")
  const dialog = page.locator("#garageDeleteDialog")
  const confirm = dialog.locator('[value="delete"]')
  await remove.click()
  await expect(dialog).toHaveAccessibleName(b.name)
  await expect(dialog.locator('[value="cancel"]')).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(remove).toBeFocused()
  await expect(page.locator("#garageCards button")).toHaveCount(4)
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      IDBObjectStore.prototype.delete = original
      const request = original.call(this, key)
      this.transaction.abort()
      return request
    }
  })
  await remove.click()
  await confirm.click()
  await expect(page.locator("#garageError")).toBeVisible()
  await expect(page.locator("#garageName")).toHaveText(b.name)
  await page.click("#retryGarage")
  await expect(dialog).toHaveAccessibleName(b.name)
  await confirm.click()
  await expect(page.locator("#garageName")).toHaveText(a.name)
  expect(await active(page)).toBe(a.id)
  await expect(page.locator("#garageCards button")).toHaveCount(3)
  await view(page, "wall")
  await page.locator("#garageCards button").last().click()
  await remove.click()
  await expect(dialog).toHaveAccessibleName(a.name)
  await confirm.click()
  await expect(page.locator("#garage")).toHaveAttribute("data-view", "wall")
  await expect(page.locator("#garageEmpty")).toBeVisible()
  await expect(page.locator("#garageCards span")).toHaveText(["Original paint", "Winnie"])
  expect(await active(page)).toBeNull()
})

test.describe("touch garage", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test("one saved look joins both built-ins; dragging stops auto-rotation, swiping outside cycles", async ({
    page,
  }) => {
    const [a] = await seed(page, 1)
    await page.route("**/models/kestrel.glb", (route) => route.abort(), { times: 1 })
    await page.tap("#itasha")
    await expect(page.locator("#garageError")).toBeVisible()
    const side = page.locator("#garageCards button:visible")
    const saved = side.filter({ hasText: a.name })
    await expect(side).toHaveCount(2)
    await expect(saved.locator("img")).toHaveJSProperty("naturalWidth", 256)
    await page.tap("#retryGarage")
    await expect(saved.locator("img")).toHaveJSProperty("naturalWidth", 384)
    await saved.tap()
    await expect(page.locator("#garageName")).toHaveText(a.name)
    await expect(page.locator("#garageEdit")).toBeEnabled()
    await page.tap("#garageSpin")
    const spin = page.locator("#garageSpin")
    await expect(spin).toHaveAttribute("aria-pressed", "true")
    const client = await page.context().newCDPSession(page)
    async function swipe(y: number) {
      for (const [type, x] of [
        ["touchStart", 220],
        ["touchMove", 145],
        ["touchMove", 110],
      ] as const) {
        await client.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y }] })
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    }
    await swipe(410)
    await expect(spin).toHaveAttribute("aria-pressed", "false")
    await expect(page.locator("#garageName")).toHaveText(a.name)
    await swipe(677)
    await expect(page.locator("#garageName")).toHaveText("Original paint")
    await page.tap("#garageViewToggle")
    await page.tap("#garageNext")
    await expect(page.locator("#garageName")).toHaveText("Original paint")
    await page.tap("#garageNext")
    await expect(page.locator("#garageName")).toHaveText("Winnie")
    await page.tap("#garageNext")
    await expect(page.locator("#garageName")).toHaveText(a.name)
  })
})
