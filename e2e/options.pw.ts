import { expect, type Page, test } from "@playwright/test"
import { gameSaveKey } from "../src/save-key"

const settingsKey = gameSaveKey("/", "developer-settings")

test.beforeEach(async ({ page }) => {
  await page.goto("/")
})

test("old choices seed both applicable tabs once, then edits persist independently", async ({
  page,
}) => {
  await page.evaluate(() => {
    const legacy = "tiananmen-tank-simulator.survival."
    localStorage.setItem(`${legacy}mouseSensitivity`, "130")
    localStorage.setItem(`${legacy}autoAim`, "true")
    localStorage.setItem(`${legacy}numbers`, "boss")
    localStorage.setItem(`${legacy}bars`, "true")
  })
  await page.reload()
  await page.click("#options")
  const slider = page.locator("#mouseSensitivity")
  await page.click("#tab-survival")
  await expect(slider).toHaveValue("130")
  await expect(page.locator("#autoAim")).toBeChecked()
  await expect(page.locator("#numbersBoss")).toBeChecked()
  await expect(page.locator("#bars")).toBeChecked()
  await slider.fill("120")
  await page.check("#numbersAll")
  await page.uncheck("#bars")
  await page.click("#tab-free")
  await expect(slider).toHaveValue("130")
  await slider.fill("80")
  await page.click("#tab-overhead")
  await expect(page.locator("#autoAim")).toBeChecked()
  await page.uncheck("#autoAim")
  await page.reload()
  await page.click("#options")
  await page.click("#tab-overhead")
  await expect(page.locator("#numbersBoss")).toBeChecked()
  await expect(page.locator("#bars")).toBeChecked()
  await expect(page.locator("#autoAim")).not.toBeChecked()
  await page.click("#tab-survival")
  await expect(page.locator("#numbersAll")).toBeChecked()
  await expect(page.locator("#bars")).not.toBeChecked()
  await expect(page.locator("#autoAim")).toBeChecked()
  await expect(slider).toHaveValue("120")
  await page.click("#tab-free")
  await expect(slider).toHaveValue("80")
})

test("language and mute shortcuts sync without discarding or applying a developer draft", async ({
  page,
}) => {
  await page.selectOption("#language", "en")
  await page.click("#sound")
  await page.click("#options")
  await expect(page.locator("#muted")).toBeChecked()
  await page.uncheck("#muted")
  await expect(page.locator("#optionsSound")).toHaveAttribute("aria-pressed", "true")
  await page.click("#optionsSound")
  await expect(page.locator("#muted")).toBeChecked()
  await page.click("#tab-survival")
  await page.check("#developerMode")
  const step = page.locator("#developer-crushStep")
  await step.fill("20")
  await step.press("Enter")
  await expect(page.locator("#optionsDialog")).toBeVisible()
  await page.click("#tab-shared")
  await expect(page.locator("#applyDeveloper")).toBeHidden()
  await page.selectOption("#sharedLanguage", "ja")
  await expect(page.locator("#optionsLanguage")).toHaveValue("ja")
  await expect(page.locator("#language")).toHaveValue("ja")
  await page.click("#tab-survival")
  await expect(step).toHaveValue("20")
  await expect(page.locator("#developerGroups summary").first()).toHaveText("プレイヤー性能")
  await page.selectOption("#optionsLanguage", "zh-TW")
  await expect(page.locator("#sharedLanguage")).toHaveValue("zh-TW")
  await expect(page.locator("#developerGroups summary").first()).toHaveText("玩家屬性")
  await expect(page.locator("#back")).toHaveText("返回主選單")
  const saved = () => page.evaluate((key) => localStorage.getItem(key), settingsKey)
  expect(await saved()).toBeNull()
  await page.click("#applyDeveloper")
  expect(JSON.parse((await saved()) ?? "null")).toMatchObject({ crushStep: 20 })
  await page.reload()
  await expect(page.locator("#language")).toHaveValue("zh-TW")
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false")
})

test("blocked storage preserves applied tuning and the effective rules on this page", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError")
      },
    })
  })
  await page.reload()
  await page.selectOption("#language", "en")
  async function edit() {
    await page.click("#options")
    await page.click("#tab-survival")
    const summary = page.locator("#survivalRules:not([open]) summary")
    if (await summary.count()) await summary.click()
  }
  async function fill(field: string, value: string) {
    const summary = page.locator(
      `#developerFields details:not([open]):has(#developer-${field}) summary`,
    )
    if (await summary.count()) await summary.click()
    await page.fill(`#developer-${field}`, value)
  }
  const rule = (name: string) =>
    page.locator("#rules").getByText(name, { exact: true }).locator("+ dd")
  await edit()
  await page.check("#developerMode")
  await page.check("#ammoLimited")
  await fill("choices", "9")
  await fill("supplyEvery", "7")
  await fill("repairChance", "0")
  await page.click("#applyDeveloper")
  await expect(page.locator("#developerActive")).toBeVisible()
  await edit()
  await expect(page.locator("#ammoLimited")).toBeChecked()
  await expect(rule("Upgrades")).toContainText("9")
  await expect(rule("Supplies")).toContainText("Ammo boxes")
  await expect(rule("Supplies")).not.toContainText("Repair kits")
  await page.uncheck("#ammoLimited")
  await expect(rule("Upgrades")).toContainText("7")
  await expect(rule("Supplies")).toContainText("Every 7s")
  await expect(rule("Supplies")).not.toHaveText(/Ammo boxes|Medium/)
  await page.check("#ammoLimited")
  await fill("repairChance", "100")
  await fill("majorEvery", "1")
  await fill("choices", "1")
  await page.click("#applyDeveloper")
  await edit()
  await expect(rule("Bosses")).toHaveText("Major boss each wave")
  await expect(rule("Upgrades")).toContainText("One random upgrade")
  await expect(rule("Supplies")).toContainText("Repair kits")
  await expect(page.locator("#rules")).not.toContainText("Ammo boxes")
  await page.uncheck("#developerMode")
  await page.click("#applyDeveloper")
  await expect(page.locator("#developerActive")).toBeHidden()
  await edit()
  await expect(page.locator("#ammoLimited")).toBeChecked()
})

test("keyboard tabs and the collapsible illustration use only the selected mode", async ({
  page,
}) => {
  await page.locator("#options").press("Enter")
  await expect(page.locator("#tab-shared")).toBeFocused()
  await expect(page.locator("#effectPreview")).toBeHidden()
  await page.keyboard.press("ArrowDown")
  await expect(page.locator("#tab-survival")).toBeFocused()
  const scene = page.locator("#aimScene")
  const aim = page.locator("#practiceAim")
  const mark = page.locator("#previewMark")
  const hits = scene.locator("b:visible")
  await expect(hits).toHaveCount(0)
  await page.check("#numbersAll")
  await expect(hits).toHaveCount(2)
  await page.check("#numbersBoss")
  await expect(hits).toHaveCount(1)
  await page.check("#bars")
  await expect(scene.locator("i:visible")).toHaveCount(2)
  await page.check("#autoAim")
  await aim.fill("34")
  await expect(mark).toHaveClass("locked")
  await page.uncheck("#autoAim")
  await expect(mark).not.toHaveClass("locked")
  const left = () => mark.evaluate((el) => el.getBoundingClientRect().left)
  const before = await left()
  await page.fill("#mouseSensitivity", "200")
  expect(await left()).toBeLessThan(before)
  await aim.press("ArrowRight")
  await expect(aim).toHaveValue("35")
  await page.click("#effectPreview summary")
  await expect(scene).toBeHidden()
  await page.click("#effectPreview summary")
  await expect(scene).toBeVisible()
  await page.click("#tab-overhead")
  await expect(page.locator("#ammoLimited")).toBeHidden()
  await expect(page.locator("#mouseSensitivity")).toBeHidden()
  await expect(hits).toHaveCount(0)
  await expect(scene.locator("i:visible")).toHaveCount(1)
  await page.selectOption("#overheadAngle", "90")
  await expect(scene).toHaveAttribute("data-angle", "90")
  await page.locator("#tab-overhead").press("End")
  await expect(page.locator("#tab-free")).toBeFocused()
  await expect(page.locator("#bars")).toBeHidden()
  await expect(page.locator("#autoAim")).toBeHidden()
  await expect(page.locator("#overheadAngle")).toBeHidden()
  await expect(scene.locator(".previewTarget:visible")).toHaveCount(0)
  await page.keyboard.press("Home")
  await expect(page.locator("#tab-shared")).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.locator("#options")).toBeFocused()
})

async function fits(page: Page) {
  await expect(page.locator("#back")).toBeInViewport({ ratio: 1 })
  expect(
    await page
      .locator("#optionsDialog, #optionPanel, #optionTabs, .optionFooter, .preferenceList")
      .evaluateAll((nodes) =>
        nodes
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.id || el.className),
      ),
  ).toEqual([])
}

test.describe("responsive options", () => {
  test.use({ hasTouch: true, isMobile: true })
  for (const locale of ["en", "ja", "zh-TW"]) {
    test(`${locale}: all tabs and developer actions fit on desktop and both phone orientations`, async ({
      page,
    }) => {
      await page.selectOption("#language", locale)
      for (const [width, height] of [
        [1280, 800],
        [320, 568],
        [568, 320],
      ]) {
        await page.setViewportSize({ width, height })
        await page.tap("#options")
        await expect(page.locator("#optionTabs")).toHaveAttribute(
          "aria-orientation",
          width > 1000 ? "vertical" : "horizontal",
        )
        await fits(page)
        await page.keyboard.press(width > 1000 ? "ArrowDown" : "ArrowRight")
        await expect(page.locator("#tab-survival")).toBeFocused()
        await page.tap("#practiceAim", { position: { x: 30, y: 50 } })
        await expect(page.locator("#practiceAim")).not.toHaveValue("50")
        await page.tap("#effectPreview summary")
        await page.tap("#effectPreview summary")
        if (!(await page.isChecked("#developerMode"))) await page.tap("#developerMode")
        await page.locator("#developerGroups summary").last().tap()
        await page.fill("#developer-majorEvery", "4")
        await fits(page)
        await expect(page.locator("#applyDeveloper")).toBeInViewport({ ratio: 1 })
        for (const id of ["overhead", "free", "shared", "survival"]) {
          await page.tap(`#tab-${id}`)
          await expect(page.locator(`#tab-${id}`)).toBeFocused()
          await fits(page)
        }
        await expect(page.locator("#developer-majorEvery")).toHaveValue("4")
        await page.tap("#applyDeveloper")
        await expect(page.locator("#options")).toBeFocused()
      }
    })
  }
})
