import { expect, type Page, test } from "@playwright/test"
import { gameSaveKey } from "../src/drive-save"
import type { Simulation } from "../src/game"
import type { Field } from "../src/survival/rules"
import type { Run } from "../src/survival/run"

declare global {
  interface Window {
    run: Run
    car: Simulation
  }
}

const locales = ["en", "ja", "zh-TW"]

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await observeRun(page)
})

async function observeRun(page: Page) {
  // Capture the real simulation via Vite, without shipping a debug API in the game.
  await page.evaluate(async (url) => {
    const module = await import(url)
    const step = module.Run.prototype.step
    module.Run.prototype.step = function (...args: Parameters<Run["step"]>) {
      window.run = this
      window.car = args[1]
      return step.apply(this, args)
    }
  }, "/src/survival/run.ts")
}

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([])
})

async function openOptions(page: Page, mode: "survival" | "overhead" | "free") {
  await page.locator("#options").click()
  await expect(page.locator("#tab-shared")).toBeFocused()
  await page.locator(`#tab-${mode}`).click()
}

async function setAmmoLimit(page: Page, limited: boolean) {
  await openOptions(page, "survival")
  await page.locator("#ammoLimited").setChecked(limited)
  await page.locator("#back").click()
}

async function start(page: Page, batch = 9) {
  await page.locator("#start").click()
  await expectStarted(page, batch)
}

async function expectStarted(page: Page, batch: number) {
  await expect(page.locator("#stage")).toBeFocused()
  await expect(page.locator("#wave")).toHaveText("1")
  await page.waitForFunction(
    (size) => window.run?.enemies.length === size && !window.run.over,
    batch,
    {
      timeout: 30_000,
    },
  )
  await expect(page.locator("#compass")).toBeHidden()
  await expect(page.locator("#boss")).toBeHidden()
  await expect(page.locator("#reticle")).toBeVisible()
}

async function expectUpgrades(page: Page, limited: boolean) {
  const stats = [
    "damage",
    "rate",
    "radius",
    ...(limited ? ["capacity", "refill"] : []),
    "armor",
    "regen",
    "speed",
    "crush",
  ]
  const cards = page.locator("#choices button")
  await expect(cards).toHaveCount(stats.length)
  expect(
    await cards.evaluateAll((buttons) =>
      buttons.map((button) => [
        button.getAttribute("data-stat"),
        button.getAttribute("aria-keyshortcuts"),
      ]),
    ),
  ).toEqual(stats.map((stat, index) => [stat, String(index + 1)]))
}

async function levelUp(page: Page, { base = 80, multiplier = 1, limited = false } = {}) {
  await page.evaluate(
    ({ base, multiplier }) => {
      const p = window.run.progress
      p.earn((base + (p.level - 1) * 30 - p.xp) / multiplier)
    },
    { base, multiplier },
  )
  await expect(page.locator("#upgradeTitle")).toBeFocused()
  await expectUpgrades(page, limited)
}

test("both modes start without audio output and recover on a later gesture", async ({ page }) => {
  const output = await page.evaluateHandle(() => {
    const state = { available: false, opened: 0 }
    window.AudioContext = new Proxy(AudioContext, {
      construct(target, args) {
        if (!state.available) throw new DOMException("No audio output", "NotSupportedError")
        const context = Reflect.construct(target, args)
        state.opened++
        return context
      },
    })
    return state
  })
  await page.locator("#free").click()
  await page.locator("#game:visible, #loadError:visible").waitFor()
  expect(await page.locator("#loadError").isVisible()).toBe(false)
  await expect(page.locator("#stage")).toBeFocused()
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()

  const sound = page.locator("#sound")
  await sound.click()
  await expect(sound).toHaveAttribute("aria-pressed", "false")
  await sound.click()
  await expect(sound).toHaveAttribute("aria-pressed", "true")
  expect(
    await page.evaluate(() => localStorage.getItem("tiananmen-tank-simulator.muted")),
  ).toBeNull()
  await start(page)
  await output.evaluate((state) => {
    state.available = true
  })
  await page.keyboard.press("c")
  await page.keyboard.press("c")
  expect(await output.evaluate((state) => state.opened)).toBe(1)
})

test("the playable model changes paint across modes, retry, reload and factory reset", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 600 })
  // Sample actual rendered bodywork, not the save record or the studio canvas.
  async function color() {
    await expect(page.locator("#stage")).toBeFocused()
    const shot = await page.screenshot({ clip: { x: 280, y: 290, width: 340, height: 230 } })
    return page.evaluate(async (encoded) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.fromBase64(encoded)], { type: "image/png" }),
      )
      const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d")
      if (!ctx) throw new Error("No canvas")
      ctx.drawImage(image, 0, 0)
      const { data } = ctx.getImageData(0, 0, image.width, image.height)
      image.close()
      let pink = 0
      let green = 0
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.subarray(i, i + 3)
        if (Math.min(r, b) > g + 65) pink++
        if (g > Math.max(r, b) + 65) green++
      }
      return { pink: pink > 120, green: green > 120 }
    }, shot.toString("base64"))
  }
  async function exit() {
    await page.keyboard.press("Escape")
    await page.click("#backToMenu")
  }
  async function apply(value: string) {
    await page.click("#itasha")
    await page.click("#garageNew")
    await page.click("#paintModel")
    await page.fill("#hex", value)
    await page.click("#setBody")
    await page.click("#openSave")
    await page.click("#saveApply")
    await expect(page.locator("#studioNotice")).not.toBeEmpty()
    await page.click("#leaveStudio")
    // Leaving a different preview on screen must not replace the saved selection.
    await page.click("#garagePrev")
    await expect(page.locator("#garageApply")).toBeEnabled()
    await page.click("#leaveGarage")
  }
  await apply("#ff00ff")
  await page.click("#free")
  await expect.poll(color).toEqual({ pink: true, green: false })
  await page.keyboard.down("w")
  await expect(page.locator("#speed")).not.toHaveText("0")
  await page.keyboard.up("w")
  await page.keyboard.press("r")
  await expect.poll(color).toEqual({ pink: true, green: false })
  await exit()
  await page.click("#overhead")
  await expect.poll(color).toEqual({ pink: true, green: false })
  await page.click("#pause")
  await page.click("#restartRun")
  await page.click("#confirmRestart")
  await expect.poll(color).toEqual({ pink: true, green: false })
  await exit()
  await apply("#00ff00")
  await start(page)
  await expect.poll(color).toEqual({ pink: false, green: true })
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await page.click("#retry")
  await expect.poll(color).toEqual({ pink: false, green: true })
  await page.reload()
  await page.click("#free")
  await expect.poll(color).toEqual({ pink: false, green: true })
  await exit()
  await page.click("#itasha")
  await page.click("#garageViewToggle")
  await page.click("[data-view-choice=strip]")
  await page.locator("#garageCards button").first().click()
  await page.click("#garageApply")
  await expect(page.locator("#garageApply")).toHaveText("In use")
  await page.click("#leaveGarage")
  await page.click("#free")
  await expect.poll(color).toEqual({ pink: false, green: false })
})

test("sound stays muted after reload until the player enables it again", async ({ page }) => {
  const sound = page.locator("#sound")
  await expect(sound).toHaveAttribute("aria-pressed", "true")
  await sound.press("Space")
  await expect(sound).toHaveAttribute("aria-pressed", "false")
  await page.reload()
  expect(await sound.getAttribute("aria-pressed")).toBe("false")
  await page.locator("#free").click()
  await expect(page.locator("#stage")).toBeFocused()
  await expect(sound.locator(".no")).toBeVisible()
  await sound.click()
  await expect(sound).toHaveAttribute("aria-pressed", "true")
  await page.reload()
  await expect(sound).toHaveAttribute("aria-pressed", "true")
})

for (const mode of ["options", "free", "start", "overhead"]) {
  test(`${mode}: holding Enter on Back stays on the main menu`, async ({ page }) => {
    const opener = page.locator(`#${mode}`)
    const destination = page.locator(mode === "options" ? "#tab-shared" : "#stage")
    await opener.press("Enter")
    await expect(destination).toBeFocused()
    if (mode !== "options") await page.keyboard.press("Escape")
    await page.locator(mode === "options" ? "#back" : "#backToMenu").focus()
    await page.keyboard.down("Enter")
    await expect(opener).toBeFocused()
    // Observe the native click even if a mode has not finished loading yet.
    await opener.evaluate((button) => {
      button.addEventListener("click", () => button.setAttribute("data-clicked", ""))
    })
    await page.keyboard.down("Enter")
    await page.keyboard.up("Enter")
    expect(await opener.getAttribute("data-clicked")).toBeNull()
    await expect(opener).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(destination).toBeFocused()
  })
}

test("only the overhead stage uses the open-center aiming cursor", async ({ page }) => {
  const stage = page.locator("#stage")
  const cursor = new URL("/textures/crosshair.svg", page.url()).href
  await page.click("#overhead")
  await expect(stage).toBeFocused()
  await expect(stage).toHaveCSS("cursor", `url("${cursor}") 15 15, crosshair`)

  // Browser screenshots omit the native cursor. Check the image at its CSS hotspot.
  const shape = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d")
    if (!ctx) throw new Error("No canvas")
    ctx.drawImage(image, 0, 0)
    const center = ctx.getImageData(12, 12, 7, 7)
    const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
    return {
      size: [image.width, image.height],
      clear: center.data.every((v) => v === 0),
      arms: [pixel(5, 15), pixel(25, 15), pixel(15, 5), pixel(15, 25)],
      outline: pixel(5, 12),
    }
  }, cursor)
  expect(shape.size).toEqual([31, 31])
  expect(shape.clear).toBe(true)
  for (const arm of shape.arms) expect(arm).toEqual([255, 255, 255, 255])
  expect(shape.outline).toEqual([0, 0, 0, 255])

  for (const mode of ["#start", "#free"]) {
    await page.keyboard.press("Escape")
    await expect(page.locator("#backToMenu")).toHaveCSS("cursor", "pointer")
    await page.click("#backToMenu")
    await expect(page.locator(mode)).toHaveCSS("cursor", "pointer")
    await page.click(mode)
    await expect(stage).toBeFocused()
    await expect(stage).toHaveCSS("cursor", "auto")
  }
})

test("overhead keeps its own run, free cursor and unlimited fire across camera changes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 600 })
  const angle = page.locator("#overheadAngle")
  const stage = page.locator("#stage")
  const open = async () => {
    await page.locator("#overhead").click()
    await expect(stage).toBeFocused()
    await expect(page.locator("#game")).toHaveAttribute("data-overhead", "")
    await page.waitForFunction(() => window.run?.overhead && window.run.shots.length > 1)
    await expect(page.locator("#ammoRow")).toBeHidden()
    await expect(page.locator("#reticle")).toBeHidden()
    await expect(page.locator("#camera")).toBeHidden()
  }
  await openOptions(page, "overhead")
  await expect(angle).toHaveValue("60")
  await page.locator("#tab-survival").click()
  await page.locator("#ammoLimited").check()
  await page.locator("#back").click()
  await open()
  // Leave one walker beyond standard Survival’s wave 1 quota.
  await page.evaluate(async (url) => {
    const { enemyAt } = await import(url)
    const { run, car } = window
    const walker = enemyAt({ x: car.x + 6, z: car.z + 10 }, car, 1, run.time, Math.random, "walker")
    walker.speed = 0
    run.enemies = [walker]
    run.restore({ ...run.checkpoint(), spawned: 42, kills: 0, due: run.time + 120 })
  }, "/src/survival/enemies.ts")
  await page.mouse.move(800, 300)
  await page.waitForFunction(() => window.run.shots.some((s) => s.angle === Math.PI / 2))
  await page.keyboard.down("a")
  await page.waitForFunction(() => window.car.x < -1)
  await page.keyboard.up("a")
  await expect.poll(() => page.evaluate(() => window.car.speed)).toBe(0)
  const x = await page.evaluate(() => window.car.x)
  expect(await page.evaluate(() => window.car.azimuth)).toBeCloseTo(Math.PI / 2)
  await page.mouse.click(480, 120)
  await page.waitForFunction(() => window.car.azimuth === 0)
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull()
  await page.evaluate(() => {
    const { car, run } = window
    Object.assign(run.enemies[0], { x: car.x, z: car.z - 10, speed: 0 })
  })
  await expect(page.locator("#kills")).toHaveText("1")
  await levelUp(page)
  const frozen = await page.evaluate(() => window.run.shots)
  await page.waitForTimeout(250)
  expect(await page.evaluate(() => window.run.shots)).toEqual(frozen)
  await page.locator("#savePoints").click()
  await expect(stage).toBeFocused()
  for (const value of ["90", "45"]) {
    await page.keyboard.press("Escape")
    await expect(page.locator("#overheadShortcuts")).toBeVisible()
    await expect(page.locator("#shortcuts")).toBeHidden()
    await page.locator("#backToMenu").click()
    await expect(page.locator("#overhead")).toBeFocused()
    await openOptions(page, "overhead")
    await angle.selectOption(value)
    await page.locator("#back").click()
    await page.reload()
    await observeRun(page)
    await openOptions(page, "overhead")
    await expect(angle).toHaveValue(value)
    await page.locator("#back").click()
    await open()
    expect(await page.evaluate(() => window.car.x)).toBeCloseTo(x)
    expect(await page.evaluate(() => window.run.checkpoint().spawned)).toBe(42)
    await expect(page.locator("#kills")).toHaveText("1")
    await page.mouse.move(640, 140)
    const expected = Math.atan(Math.sin((Number(value) * Math.PI) / 180))
    await expect.poll(() => page.evaluate(() => window.car.azimuth)).toBeCloseTo(expected)
  }
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()
  await start(page)
  await expect(page.locator("#camera")).toBeVisible()
  await expect(page.locator("#ammoRow")).toBeVisible()
  await expect(page.locator("#kills")).toHaveText("0")
  expect(await page.evaluate(() => window.run.shots)).toEqual([])
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()
  await open()
  await expect(page.locator("#kills")).toHaveText("1")
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await page.locator("#retry").click()
  await expect(page.locator("#kills")).toHaveText("0")
  await page.waitForFunction(() => window.run.overhead && window.run.shots.length > 1)
  await expect(page.locator("#ammoRow")).toBeHidden()
})

const developerSave = gameSaveKey("/", "developer")
const developerSettings = gameSaveKey("/", "developer-settings")
const survivalSave = gameSaveKey("/", "survival")
const bestKey = "tiananmen-tank-simulator.survival.best"

function stored(page: Page, key: string) {
  return page.evaluate((key) => localStorage.getItem(key), key)
}

async function developerField(page: Page, name: Field) {
  const selector = `input[name="${name}"]`
  const summary = page.locator(`#developerFields details:not([open]):has(${selector}) > summary`)
  if (await summary.count()) await summary.click()
  return page.locator(`#developerFields ${selector}`)
}

async function configureDeveloper(page: Page, values: Partial<Record<Field, number>>) {
  await openOptions(page, "survival")
  await page.locator("#developerMode").check()
  for (const key of Object.keys(values) as Field[]) {
    const field = await developerField(page, key)
    await field.fill(String(values[key]))
  }
  await page.locator("#applyDeveloper").click()
  await expect(page.locator("#optionsDialog")).toBeHidden()
  await expect(page.locator("#developerActive")).toBeVisible()
}

test("overhead ignores developer tuning and follows only its own record across tabs", async ({
  page,
}) => {
  await setAmmoLimit(page, true)
  await configureDeveloper(page, { batch: 1, xpBase: 40 })
  await page.locator("#overhead").click()
  await expect(page.locator("#stage")).toBeFocused()
  await page.waitForFunction(() => window.run?.overhead)
  expect(await page.evaluate(() => window.run.developer)).toBe(false)
  await expect(page.locator("#ammoRow")).toBeHidden()
  await expect(page.locator("#xp")).toHaveText("0/80 XP")
  await page.evaluate(() => {
    Object.assign(window.run, { cleared: 2, wave: 3 })
    window.run.progress.armor = 0
  })
  const best = page.locator("#best")
  await expect(best).toHaveText("2")
  const other = await page.context().newPage()
  await other.goto("/")
  await other.evaluate(async (url) => {
    const { recordBest } = await import(url)
    recordBest(8)
    recordBest(4, true)
  }, "/src/survival/scores.ts")
  await expect(best).toHaveText("4")
  await other.close()
  expect(await stored(page, bestKey)).toBe("8")
  expect(await stored(page, developerSave)).toBeNull()
  await page.locator("#resultsMenu").click()
  await start(page, 1)
  await expect(page.locator("#xp")).toHaveText("0/40 XP")
  await expect(page.locator("#ammoRow")).toBeVisible()
})

test("developer drafts gate ammo fields, preview maximum ranks and focus invalid values", async ({
  page,
}) => {
  const mode = page.locator("#developerMode")
  const limited = page.locator("#ammoLimited")
  const fields = page.locator("#developerFields input[type=number]")
  const preview = page.locator("output[data-stat=crush]")
  const apply = page.locator("#applyDeveloper")
  await expect(page.locator("#developerActive")).toBeHidden()
  await openOptions(page, "survival")
  await expect(mode).not.toBeChecked()
  await mode.press("Space")
  await expect(fields).toHaveCount(36)
  await expect(page.locator("#developerFields details")).toHaveCount(4)
  const enabled = page.locator("#developerFields input[type=number]:enabled")
  await expect(enabled).toHaveCount(30)
  const disabled = page.locator("#developerFields input:disabled")
  expect(
    await disabled.evaluateAll((inputs) =>
      inputs.map((input) => input.getAttribute("name")).sort(),
    ),
  ).toEqual(["ammoBox", "capacity", "capacityStep", "refill", "refillStep", "repairChance"])
  await limited.check()
  await expect(enabled).toHaveCount(36)
  await limited.uncheck()
  await expect(enabled).toHaveCount(30)

  const step = await developerField(page, "crushStep")
  await expect(preview).toHaveText("320")
  await expect(page.locator("output[data-stat=speed]")).toHaveText("175")
  await step.fill("20")
  await expect(preview).toHaveText("380")
  const rank = await developerField(page, "maxRank")
  await rank.fill("3")
  await expect(preview).toHaveText("140")
  await page.locator("#back").click()
  await expect(page.locator("#developerActive")).toBeHidden()
  await openOptions(page, "survival")
  await expect(mode).not.toBeChecked()
  await mode.check()
  await expect(step).toHaveValue("16")
  await expect(rank).toHaveValue("15")

  const points = await developerField(page, "pointsPerLevel")
  await points.fill("11")
  const delay = await developerField(page, "minDelay")
  await delay.fill("7")
  await page.locator("#developerFields details:has(input[name=pointsPerLevel]) > summary").click()
  await apply.click()
  await expect(points).toBeFocused()
  await expect(points).toHaveAttribute("aria-invalid", "true")
  await expect(page.locator("#developerError")).toBeVisible()
  await points.fill("9")
  await apply.click()
  await expect(delay).toBeFocused()
  await delay.fill("1")
  const speed = await developerField(page, "speed")
  await speed.fill("200")
  await apply.click()
  await expect(speed).toBeFocused()
  await speed.fill("100")
  await step.clear()
  await apply.click()
  await expect(step).toBeFocused()
  await expect(page.locator("#optionsDialog")).toBeVisible()
  expect(await stored(page, developerSettings)).toBeNull()
  await step.fill("20")
  await apply.click()
  await expect(page.locator("#developerActive")).toBeVisible()
  const saved = await stored(page, developerSettings)
  expect(saved).not.toBeNull()

  await openOptions(page, "survival")
  await limited.check()
  await page.locator("#resetDeveloper").click()
  await expect(step).toHaveValue("16")
  await expect(points).toHaveValue("1")
  await expect(preview).toHaveText("320")
  await expect(limited).toBeChecked()
  await page.keyboard.press("Escape")
  expect(await stored(page, developerSettings)).toBe(saved)
  await openOptions(page, "survival")
  await expect(mode).toBeChecked()
  await expect(step).toHaveValue("20")
  await expect(points).toHaveValue("9")
  await expect(limited).toBeChecked()
  await step.clear()
  await mode.uncheck()
  await expect(page.locator("#developerFields")).toBeHidden()
  await expect(enabled).toHaveCount(0)
  await step.evaluate((element) => (element as HTMLInputElement).focus())
  await expect(step).not.toBeFocused()
  await apply.click()
  await expect(page.locator("#optionsDialog")).toBeHidden()
  await expect(page.locator("#developerActive")).toBeHidden()
  expect(await stored(page, developerSettings)).toBe(saved)
})

test("developer rank limits include stored ammo stats even while their fields are disabled", async ({
  page,
}) => {
  await setAmmoLimit(page, true)
  await configureDeveloper(page, { capacity: 94, maxRank: 5 })
  const saved = await stored(page, developerSettings)
  await openOptions(page, "survival")
  await page.locator("#ammoLimited").uncheck()
  const rank = await developerField(page, "maxRank")
  await rank.fill("6")
  await page.locator("#applyDeveloper").click()
  await expect(rank).toBeFocused()
  await expect(page.locator("#developerError")).toContainText("99")
  expect(await stored(page, developerSettings)).toBe(saved)
  await page.locator("#resetDeveloper").click()
  await expect(rank).toHaveValue("15")
  await page.locator("#applyDeveloper").click()
  await expect(rank).toBeFocused()
  await rank.fill("5")
  await page.locator("#applyDeveloper").click()
  await openOptions(page, "survival")
  await page.locator("#ammoLimited").check()
  await expect(await developerField(page, "capacity")).toHaveValue("94")
  await expect(rank).toHaveValue("5")
})

test("developer spawns, XP and pending upgrades resume separately from the normal save and best", async ({
  page,
}) => {
  await page.locator("#language").selectOption("en")
  await start(page)
  await page.evaluate(() => {
    window.run.wave = 3
    window.run.cleared = 2
    window.run.progress.earn(17)
  })
  await expect(page.locator("#wave")).toHaveText("3")
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()
  const normal = await stored(page, survivalSave)
  expect(normal).not.toBeNull()
  expect(await stored(page, bestKey)).toBe("2")

  await configureDeveloper(page, {
    batch: 2,
    xpBase: 40,
    xpMultiplier: 2,
    pointsPerLevel: 2,
  })
  await start(page, 2)
  await page.evaluate(() => window.run.progress.earn(19))
  await expect(page.locator("#xp")).toHaveText("38/40 XP")
  await levelUp(page, { base: 40, multiplier: 2 })
  await expect(page.locator("#upgradeLevel")).toHaveText("2")
  await expect(page.locator("#available")).toHaveText("2")
  const offers = await page.evaluate(() => window.run.progress.choices)
  await page.reload()
  await observeRun(page)
  await expect(page.locator("#developerActive")).toBeHidden()
  expect(await stored(page, developerSave)).not.toBeNull()
  await openOptions(page, "survival")
  await expect(page.locator("#developerMode")).not.toBeChecked()
  await page.locator("#developerMode").check()
  await expect(await developerField(page, "batch")).toHaveValue("2")
  await expect(await developerField(page, "xpBase")).toHaveValue("40")
  await page.locator("#applyDeveloper").click()
  await page.locator("#start").click()
  await expect(page.locator("#upgradeTitle")).toBeFocused()
  await expect(page.locator("#available")).toHaveText("2")
  expect(await page.evaluate(() => window.run.progress.choices)).toEqual(offers)
  await page.keyboard.press("1")
  await expect(page.locator("#available")).toHaveText("1")
  await page.locator("#savePoints").click()
  await expect(page.locator("#xp")).toHaveText("0/70 XP")
  await page.evaluate(() => {
    window.run.wave = 6
    window.run.cleared = 5
  })
  await expect(page.locator("#wave")).toHaveText("6")
  expect(await stored(page, bestKey)).toBe("2")
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await expect(page.locator("#resultsTitle")).toBeFocused()
  await expect(page.locator("#cleared")).toHaveText("5")
  await expect(page.locator("#best")).toContainText("Not ranked")
  expect(await stored(page, developerSave)).toBeNull()
  await page.locator("#retry").click()
  await expect(page.locator("#xp")).toHaveText("0/40 XP")
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()
  await expect(page.locator("#developerActive")).toBeVisible()
  const retry = await stored(page, developerSave)
  expect(retry).not.toBeNull()
  await openOptions(page, "survival")
  await page.locator("#developerMode").uncheck()
  await page.locator("#applyDeveloper").click()
  expect(await stored(page, survivalSave)).toBe(normal)
  expect(await stored(page, bestKey)).toBe("2")
  await page.locator("#start").click()
  await expect(page.locator("#wave")).toHaveText("3")
  await expect(page.locator("#xp")).toHaveText("17/80 XP")
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await expect(page.locator("#resultsTitle")).toBeFocused()
  await expect(page.locator("#best")).toHaveText("2")
  expect(await stored(page, developerSave)).toBe(retry)
})

test("developer ammo switches preserve upgrades; replacing a run requires confirmation", async ({
  page,
}) => {
  // Advance the simulation, not the WebGL frame clock, for each full set of supplies.
  async function supplies() {
    return page.evaluate(() => {
      window.run.step(4, window.car, () => false)
      return window.run.progress.supplies.map((box) => box.kind)
    })
  }
  await setAmmoLimit(page, true)
  await configureDeveloper(page, {
    capacity: 13,
    crushStep: 20,
    maxRank: 3,
    repairChance: 0,
    supplyEvery: 1,
  })
  await start(page, 3)
  await expect(page.locator("#ammo")).toHaveText("13/13")
  expect(await supplies()).toEqual(Array(4).fill("ammo"))
  await levelUp(page, { limited: true })
  const crush = page.locator("#choices button[data-stat=crush]")
  await expect(crush.locator("strong")).toHaveText("80 → 100")
  await crush.click()
  await expect(page.locator("#stage")).toBeFocused()
  expect(await page.evaluate(() => window.run.progress.stat("crush"))).toBe(100)
  await levelUp(page, { limited: true })
  await page.reload()
  await observeRun(page)
  await openOptions(page, "survival")
  await page.locator("#developerMode").check()
  const chance = await developerField(page, "repairChance")
  await expect(chance).toHaveValue("0")
  await chance.clear()
  await page.locator("#ammoLimited").uncheck()
  await expect(chance).toBeDisabled()
  await page.locator("#applyDeveloper").click()
  await page.locator("#start").click()
  await expect(page.locator("#upgradeTitle")).toBeFocused()
  await expect(page.locator("#upgradeLevel")).toHaveText("3")
  await expectUpgrades(page, false)
  await expect(crush.locator("strong")).toHaveText("100 → 120")
  expect(await page.evaluate(() => window.run.progress.supplies)).toEqual([])
  await page.keyboard.press("8")
  await expect(page.locator("#upgradeDialog")).toBeVisible()
  await page.keyboard.press("7")
  await expect(page.locator("#stage")).toBeFocused()
  expect(await supplies()).toEqual(Array(4).fill("repair"))
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()

  const old = await stored(page, developerSave)
  expect(old).not.toBeNull()
  await openOptions(page, "survival")
  await page.locator("#ammoLimited").check()
  await expect(await developerField(page, "repairChance")).toHaveValue("0")
  await chance.fill("100")
  await page.locator("#applyDeveloper").click()
  expect(await stored(page, developerSave)).toBe(old)
  const startButton = page.locator("#start")
  for (const cancel of ["button", "Escape"]) {
    await startButton.click()
    await expect(page.locator("#replaceDialog")).toBeVisible()
    await expect(page.locator("#game")).toBeHidden()
    if (cancel === "button") await page.locator("#cancelReplace").click()
    else await page.keyboard.press("Escape")
    await expect(startButton).toBeFocused()
    expect(await stored(page, developerSave)).toBe(old)
  }
  await startButton.click()
  await page.locator("#confirmReplace").click()
  await expect(page.locator("#stage")).toBeFocused()
  await expect(page.locator("#level")).toHaveText("1")
  await expect(page.locator("#ammo")).toHaveText("13/13")
  expect(await supplies()).toEqual(Array(4).fill("repair"))
  await levelUp(page, { limited: true })
  const ninth = await page.evaluate(() => window.run.progress.choices[8])
  await expect(page.locator("#choices button").last()).toHaveAttribute("aria-keyshortcuts", "9")
  await page.keyboard.press("9")
  await expect(page.locator("#stage")).toBeFocused()
  expect(await page.evaluate((stat) => window.run.progress.ranks[stat], ninth)).toBe(1)
  await page.evaluate(() => window.run.progress.earn(13))
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()
  const replacement = await stored(page, developerSave)
  expect(replacement).not.toBeNull()
  expect(replacement).not.toBe(old)
  await page.reload()
  await observeRun(page)
  await configureDeveloper(page, {})
  await page.locator("#start").click()
  await expect(page.locator("#stage")).toBeFocused()
  await expect(page.locator("#xp")).toHaveText("13/110 XP")
  expect(await page.evaluate(() => window.run.progress.supplies.map((box) => box.kind))).toEqual(
    Array(4).fill("repair"),
  )
})

test("ammo limits apply to the next resume without resetting the run", async ({ page }) => {
  await start(page)
  await checkReadouts(page, false, false)
  await page.screenshot({ path: test.info().outputPath("unlimited.png") })
  await page.evaluate(() => {
    window.run.wave = 4
    window.run.cleared = 3
  })
  await page.keyboard.press("Escape")
  await expect(page.locator("#ammoLegend")).toBeHidden()
  await page.locator("#backToMenu").click()
  await setAmmoLimit(page, true)
  await page.reload()
  await observeRun(page)
  await page.locator("#start").click()
  await expect(page.locator("#wave")).toHaveText("4")
  await expect(page.locator("#ammo")).toHaveText("10/10")
  await checkReadouts(page, false, true)
  await page.screenshot({ path: test.info().outputPath("limited.png") })
  await page.evaluate(() => {
    const p = window.run.progress
    p.ammo = 0
    p.supplies.push({ x: -10, z: 20, kind: "repair" }, { x: 10, z: 20, kind: "ammo" })
  })
  await expect(page.locator("#ammoEmpty")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.locator("#ammoLegend")).toBeVisible()
  await page.locator("#backToMenu").click()

  await setAmmoLimit(page, false)
  await page.locator("#start").click()
  await expect(page.locator("#wave")).toHaveText("4")
  await checkReadouts(page, false, false)
  expect(await page.evaluate(() => window.run.progress.supplies.map((box) => box.kind))).toEqual([
    "repair",
  ])
  await page.keyboard.press("Escape")
  await expect(page.locator("#ammoLegend")).toBeHidden()
  await page.locator("#backToMenu").click()
  await setAmmoLimit(page, true)
  await page.locator("#start").click()
  await expect(page.locator("#wave")).toHaveText("4")
  await expect(page.locator("#ammo")).toBeVisible()
  await expect(page.locator("#ammo")).toHaveText("0/10")
})

test("desktop auto-aim survives reload, stays near the reticle and still requires firing", async ({
  page,
}) => {
  const option = page.locator("#autoAim")
  await openOptions(page, "survival")
  await expect(option).not.toBeChecked()
  await option.press("Space")
  await page.reload()
  await observeRun(page)
  await openOptions(page, "survival")
  await expect(option).toBeChecked()
  await page.locator("#back").click()
  await start(page)
  await page.evaluate(() => {
    const { enemies } = window.run
    enemies.length = 2
    Object.assign(enemies[0], { x: -10, z: 12, speed: 0 })
    Object.assign(enemies[1], { x: 2, z: -15, speed: 0 })
  })
  const stage = page.locator("#stage")
  await stage.click()
  await expect(stage).toHaveAttribute("data-locked", "")
  await page.waitForFunction(() => window.car.azimuth === Math.atan2(2, 27))
  const move = (dx: number) =>
    stage.evaluate((el, movementX) => {
      el.dispatchEvent(new MouseEvent("mousemove", { movementX }))
    }, dx)
  await move(4)
  await page.evaluate(() => {
    window.run.enemies[1].x = 1
  })
  await page.waitForFunction(() => window.car.azimuth === Math.atan2(1, 27))
  await move(6)
  await page.waitForFunction(() => window.car.azimuth > Math.atan2(1, 27) + 0.01)
  const time = await page.evaluate(() => window.run.time)
  await page.waitForFunction((t) => window.run.time > t + 0.25, time)
  expect(await page.evaluate(() => window.car.azimuth)).toBeGreaterThan(Math.atan2(1, 27) + 0.01)
  await move(120)
  await page.waitForFunction(() => window.car.azimuth > 0.3)
  await move(-120)
  await page.waitForFunction(() => window.car.azimuth === Math.atan2(1, 27))
  await expect(page.locator("#kills")).toHaveText("0")
  await page.keyboard.press("Enter")
  await page.waitForFunction(() => window.run.kills === 1)
  expect(await page.evaluate(() => window.car.azimuth)).toBeCloseTo(Math.atan2(1, 27))
  await page.keyboard.press("Escape")
  await page.locator("#pause").click()
  await expect(page.locator("#aimInput")).toHaveText(
    "Pause near a target to lock on. Move to release.",
  )
  await page.locator("#backToMenu").click()
  await openOptions(page, "survival")
  await option.uncheck()
  await page.locator("#back").click()
  await page.locator("#start").click()
  await expect(page.locator("#stage")).toBeFocused()
  await expect(page.locator("#kills")).toHaveText("1")
  await page.keyboard.press("ArrowRight")
  await page.waitForFunction(() => window.car.azimuth > 0 && window.car.azimuth < 0.5)
  await page.locator("#pause").click()
  await expect(page.locator("#aimInput")).toHaveText("Mouse, arrow keys or one-finger drag")
})

test("pause options switch aim assistance in the same survival run and defer run rules", async ({
  page,
}) => {
  await start(page)
  await page.evaluate(() => {
    const { run, car } = window
    run.enemies.length = 1
    Object.assign(run.enemies[0], { x: 2, z: car.z - 27, speed: 0 })
  })
  const options = page.locator("#pauseOptions")
  const toggle = page.locator("#autoAim")
  await page.keyboard.press("Escape")
  await options.click()
  await toggle.check()
  await page.locator("#ammoLimited").check()
  await page.locator("#developerMode").check()
  await page.locator("#applyDeveloper").click()
  await expect(options).toBeFocused()
  await expect(page.locator("#aimInput")).toContainText("lock on")
  await expect(page.locator("#ammoLegend")).toBeHidden()
  expect(await stored(page, developerSave)).toBeNull()
  await page.locator("#resume").click()
  const stage = page.locator("#stage")
  await stage.click()
  await page.waitForFunction(() => window.car.azimuth === Math.atan2(2, 27))
  await page.keyboard.press("Tab")
  await page.locator("#pause").click()
  await options.click()
  await toggle.uncheck()
  await page.locator("#back").click()
  await expect(page.locator("#aimInput")).toHaveText("Mouse, arrow keys or one-finger drag")
  await page.evaluate(() => {
    window.run.enemies[0].x = 1
  })
  await page.locator("#resume").click()
  await stage.click()
  await expect(stage).toHaveAttribute("data-locked", "")
  const time = await page.evaluate(() => window.run.time)
  await page.waitForFunction((t) => window.run.time > t + 0.3, time)
  expect(await page.evaluate(() => window.car.azimuth)).toBeCloseTo(Math.atan2(2, 27))
  await page.keyboard.press("Tab")
  await page.locator("#pause").click()
  await page.locator("#restartRun").click()
  await page.locator("#confirmRestart").click()
  await expect(page.locator("#ammoRow")).toBeVisible()
  await page.waitForFunction(() => window.run.progress.ammoLimited)
  expect(await page.evaluate(() => window.run.developer)).toBe(false)
  await page.locator("#pause").click()
  await page.locator("#backToMenu").click()
  await page.locator("#start").click()
  await page.waitForFunction(() => window.run.developer)
})

test("mouse sensitivity survives reload and updates each active mode from pause", async ({
  page,
}) => {
  const slider = page.locator("#mouseSensitivity")
  const value = page.locator("#mouseSensitivityValue")
  await openOptions(page, "survival")
  await expect(slider).toHaveValue("100")
  await slider.press("ArrowRight")
  await expect(value).toHaveText("105%")
  await slider.press("Home")
  await expect(slider).toHaveAttribute("aria-valuetext", "25%")
  await page.reload()
  await observeRun(page)
  await openOptions(page, "survival")
  await expect(slider).toHaveValue("25")
  await expect(value).toHaveText("25%")
  await page.locator("#back").click()

  const stage = page.locator("#stage")
  async function aim() {
    await stage.click()
    await expect(stage).toHaveAttribute("data-locked", "")
    return stage.evaluate((canvas) => {
      const before = window.car.azimuth
      canvas.dispatchEvent(new MouseEvent("mousemove", { movementX: 100 }))
      return window.car.azimuth - before
    })
  }
  await start(page)
  expect(await aim()).toBeCloseTo(0.065, 5)
  await page.keyboard.press("Tab")
  await expect(stage).not.toHaveAttribute("data-locked")
  await page.locator("#pause").click()
  await page.locator("#backToMenu").click()
  await openOptions(page, "free")
  await slider.press("End")
  await expect(value).toHaveText("200%")
  await page.locator("#back").click()
  await page.locator("#free").click()
  expect(await aim()).toBeCloseTo(0.52, 5)
  async function changeWhilePaused(key: string) {
    await page.keyboard.press("Tab")
    await page.locator("#pause").click()
    await page.locator("#pauseOptions").click()
    await slider.press(key)
    await page.locator("#back").click()
    await page.locator("#resume").click()
  }
  await changeWhilePaused("Home")
  expect(await aim()).toBeCloseTo(0.065, 5)
  await page.keyboard.press("Tab")
  await page.locator("#pause").click()
  await page.locator("#backToMenu").click()
  await page.locator("#start").click()
  expect(await aim()).toBeCloseTo(0.065, 5)
  await changeWhilePaused("End")
  expect(await aim()).toBeCloseTo(0.52, 5)
})

test("paused edits keep aim, sensitivity and saves separate across reload and resume", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 600 })
  const stage = page.locator("#stage")
  const slider = page.locator("#mouseSensitivity")
  const assist = page.locator("#autoAim")
  const keys = [survivalSave, gameSaveKey("/", "overhead"), gameSaveKey("/", "drive")]
  const checkpoints = () => Promise.all(keys.map((key) => stored(page, key)))

  // Survival exposes the session's car, which the other modes reuse.
  async function park(x: number) {
    await expect(stage).toBeFocused()
    await page.keyboard.press("Escape")
    await page.evaluate((x) => {
      window.car.x = x
    }, x)
    await page.click("#backToMenu")
  }
  await start(page)
  await park(-4)
  await page.click("#overhead")
  await page.waitForFunction(() => window.run.overhead)
  await park(-6)
  await page.click("#free")
  await park(4)
  const saved = await checkpoints()
  expect(saved).not.toContain(null)

  await page.click("#free")
  await expect(stage).toBeFocused()
  await page.keyboard.press("Escape")
  await page.click("#pauseOptions")
  await expect(page.locator("#tab-free")).toBeFocused()
  await slider.fill("80")
  await page.click("#tab-overhead")
  await assist.check()
  await page.click("#tab-survival")
  await expect(assist).not.toBeChecked()
  await slider.fill("120")
  await assist.check()
  await page.click("#tab-overhead")
  await assist.uncheck()
  await page.click("#back")
  expect(await checkpoints()).toEqual(saved)

  // A 100 px sweep outside pointer lock turns the turret 0.6 radians at 100%.
  async function turn() {
    await page.mouse.move(400, 300)
    const before = await page.evaluate(() => window.car.azimuth)
    await page.mouse.move(500, 300)
    return (await page.evaluate(() => window.car.azimuth)) - before
  }
  await page.click("#resume")
  expect(await turn()).toBeCloseTo(0.48, 5)
  await page.reload()
  await observeRun(page)
  await page.click("#start")
  await page.waitForFunction(() => window.run?.enemies.length > 0)
  expect(await page.evaluate(() => window.car.x)).toBe(-4)
  await page.keyboard.press("Escape")
  await page.click("#pauseOptions")
  await expect(assist).toBeChecked()
  await page.click("#tab-overhead")
  await expect(assist).not.toBeChecked()
  await page.click("#back")
  await page.click("#resume")
  expect(await turn()).toBeCloseTo(0.72, 5)
  await page.evaluate(() => {
    const { run, car } = window
    run.enemies.length = 1
    Object.assign(run.enemies[0], { x: car.x + 2, z: car.z - 27, speed: 0 })
  })
  await stage.click()
  await page.waitForFunction(() => window.car.azimuth === Math.atan2(2, 27))
  await page.keyboard.press("Tab")
  await page.click("#pause")
  await page.click("#backToMenu")

  await page.click("#overhead")
  await page.waitForFunction(() => window.run.overhead && window.run.enemies.length > 0)
  expect(await page.evaluate(() => window.car.x)).toBe(-6)
  // Aim due east, just beside a stationary walker. Only assistance would turn toward it.
  await page.evaluate(() => {
    const { run, car } = window
    run.enemies.length = 1
    Object.assign(run.enemies[0], { x: car.x + 6, z: car.z - 1, speed: 0, hp: 400, maxHp: 400 })
  })
  await page.mouse.move(610, 300)
  const time = await page.evaluate(() => window.run.time)
  await page.waitForFunction((t) => window.run.time > t + 0.3, time)
  expect(await page.evaluate(() => window.car.azimuth)).toBeCloseTo(Math.PI / 2, 5)
  await page.keyboard.press("Escape")
  await page.click("#backToMenu")

  await page.click("#free")
  await expect(stage).toBeFocused()
  expect(await page.evaluate(() => window.car.x)).toBe(4)
  expect(await turn()).toBeCloseTo(0.48, 5)
})

test("invalid or unwritable ammo preferences do not block the in-memory switch", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("tiananmen-tank-simulator.survival.ammoLimited", "1")
    Storage.prototype.setItem = () => {
      throw new DOMException("Blocked", "SecurityError")
    }
  })
  await page.reload()
  await observeRun(page)
  await openOptions(page, "survival")
  const limit = page.locator("#ammoLimited")
  await expect(limit).not.toBeChecked()
  await limit.check()
  await page.locator("#back").click()
  await start(page)
  await expect(page.locator("#ammo")).toBeVisible()
})

for (const [i, locale] of locales.entries()) {
  test(`${locale}: options, score, replay and free mode share one scene`, async ({ page }) => {
    await page.locator("#language").selectOption(locale)
    await expect(page.locator("#start")).toHaveAccessibleName(
      ["Survival Mode", "サバイバルモード", "生存模式"][i],
    )
    await expect(page.locator("#overhead")).toHaveAccessibleName(
      ["Overhead Survival", "俯瞰サバイバル", "俯視生存"][i],
    )
    await page.locator("#sound").click()
    await openOptions(page, "survival")
    await expect(page.locator("#numbersOff")).toBeChecked()
    await expect(page.locator("#autoAim")).toHaveAccessibleName(
      ["Auto-aim", "自動照準", "自動瞄準"][i],
    )
    await expect(page.locator("#mouseSensitivity")).toHaveAccessibleName(
      ["Mouse sensitivity", "マウス感度", "滑鼠靈敏度"][i],
    )
    await expect(page.locator("#bars")).not.toBeChecked()
    const limit = page.locator("#ammoLimited")
    const rules = page.locator("#rules")
    const boxes = ["Ammo boxes", "弾薬箱", "彈藥箱"][i]
    await expect(limit).toHaveAccessibleName(["Limit ammo", "弾薬制限", "彈藥限制"][i])
    await expect(limit).not.toBeChecked()
    await expect(rules).toBeHidden()
    await page.locator("#survivalRules > summary").click()
    await expect(rules.locator("dd")).toHaveCount(8)
    await expect(rules.getByText(["Unlimited", "無制限", "無限"][i], { exact: true })).toBeVisible()
    await expect(rules).not.toContainText(boxes)
    await limit.press("Space")
    await expect(limit).toBeChecked()
    await expect(rules.locator("dd").filter({ hasText: boxes })).toHaveCount(2)
    await page.locator("#numbersBoss").check()
    await page.locator("#bars").check()
    await page.locator("#back").click()
    await expect(page.locator("#options")).toBeFocused()
    await start(page)
    // Put one Walker in the reticle. Only a real hit can award the last 10 XP.
    await page.evaluate(() => {
      window.run.progress.earn(70)
      window.run.enemies.length = 1
      Object.assign(window.run.enemies[0], { x: 0, z: -15, speed: 0 })
    })
    // Read before the next animation frame, even on a slow software renderer.
    const hit = await page.evaluateHandle(() => {
      const state = { open: true, checkpoint: window.run.checkpoint() }
      const game = document.querySelector<HTMLElement>("#game")
      if (!game) throw new Error("Missing game")
      const observer = new MutationObserver(() => {
        if (game.dataset.contact !== "kill") return
        state.open = !!document.querySelector<HTMLDialogElement>("#upgradeDialog")?.open
        state.checkpoint = window.run.checkpoint()
        observer.disconnect()
      })
      observer.observe(game, { attributes: true, attributeFilter: ["data-contact"] })
      return state
    })
    await page.keyboard.down("Enter")
    await expect(page.locator("#game")).toHaveAttribute("data-contact", "kill")
    const atImpact = await hit.jsonValue()
    expect(atImpact.open).toBe(false)
    await expect(page.locator("#upgradeTitle")).toBeFocused()
    expect(await page.evaluate(() => window.run.checkpoint())).toEqual(atImpact.checkpoint)
    await page.keyboard.up("Enter")
    await expect(page.locator("#saveCount")).toHaveText("1")
    await page.locator("#savePoints").click()
    await expect(page.locator("#stage")).toBeFocused()
    await expect(page.locator("#points")).toHaveText("1")
    await expect(page.locator("#kills")).toHaveText("1")
    await checkReadouts(page, false, true)
    await levelUp(page, { limited: true })
    await expect(page.locator("#available")).toHaveText("2")
    const frozen = await page.evaluate(() => window.run.time)
    await page.keyboard.down("1")
    await page.evaluate(() => document.querySelector<HTMLButtonElement>("#choices button")?.click())
    await expect(page.locator("#available")).toHaveText("1")
    await expect(page.locator("#choices [data-stat=damage] .rank")).toContainText("1/15")
    await expect(page.locator("#choices [data-stat=damage] strong")).toHaveText("120 → 140")
    await expect(page.locator("#upgradeTitle")).toBeFocused()
    // Wait out the actual redraw guard with the original key still held.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 360)))
    await page.keyboard.down("1")
    await expect(page.locator("#available")).toHaveText("1")
    expect(await page.evaluate(() => window.run.time)).toBe(frozen)
    await page.keyboard.up("1")
    await page.keyboard.press("ArrowRight")
    await expect(page.locator("#choices button:focus")).toHaveCount(1)
    await page.keyboard.press("Enter")
    await expect(page.locator("#stage")).toBeFocused()
    await expect(page.locator("#points")).toHaveText("0")
    await page.evaluate(async (url) => {
      const { recordBest } = await import(url)
      recordBest(8)
    }, "/src/survival/scores.ts")
    await page.keyboard.down("Enter")
    await page.evaluate(async (url) => {
      const { enemyAt } = await import(url)
      const { run, car } = window
      run.wave = 5
      run.cleared = 4
      run.progress.armor = 1
      run.enemies = [enemyAt(car, car, 5, run.time, Math.random, "walker", "exemplar")]
    }, "/src/survival/enemies.ts")
    await expect(page.locator("#resultsTitle")).toBeFocused()
    await page.keyboard.down("Enter")
    await page.keyboard.up("Enter")
    await expect(page.locator("#cleared")).toHaveText("4")
    await expect(page.locator("#reached")).toHaveText("5")
    await expect(page.locator("#best")).toHaveText("8")
    await page.keyboard.press("Tab")
    await expect(page.locator("#retry")).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(page.locator("#resultsMenu")).toBeFocused()
    await page.locator("#retry").click()
    await expect(page.locator("#level")).toHaveText("1")
    await expect(page.locator("#wave")).toHaveText("1")
    expect(
      await page.evaluate(() => {
        const { ranks, points, ammo, supplies } = window.run.progress
        return [Math.max(...Object.values(ranks)), points, ammo, supplies.length, window.run.kills]
      }),
    ).toEqual([0, 0, 10, 0, 0])
    await page.evaluate(async (url) => {
      const { enemyAt, leader } = await import(url)
      const { run, car } = window
      run.wave = 25
      run.cleared = 24
      const { kind, boss } = leader(25, Math.random)
      const warden = enemyAt({ x: 0, z: -10 }, car, 25, run.time, Math.random, kind, boss)
      run.enemies = [warden]
      warden.hp = 1
      run.progress.ammo = 0
      run.progress.armor = 1
      run.step(0, car, () => false, warden)
    }, "/src/survival/enemies.ts")
    await expect(page.locator("#upgradeTitle")).toBeFocused()
    await page.locator("#savePoints").click()
    await expect(page.locator("#intermission")).toBeVisible()
    await expect(page.locator("#boss")).toBeHidden()
    await expect(page.locator("#armorLow")).toBeVisible()
    await expect(page.locator("#ammoEmpty")).toBeVisible()
    await page.evaluate(async (url) => {
      const { enemyAt } = await import(url)
      const { run, car } = window
      run.enemies.push(enemyAt(car, car, 25, run.time, Math.random, "walker"))
    }, "/src/survival/enemies.ts")
    await expect(page.locator("#resultsTitle")).toBeFocused()
    await expect(page.locator("#best")).toHaveText("25")
    await expect(page.locator("#cleared")).toHaveText("25")
    await expect(page.locator("#reached")).toHaveText("25")
    await page.locator("#resultsMenu").click()
    await expect(page.locator("#start")).toBeFocused()
    await page.locator("#free").click()
    await expect(page.locator("#compass")).toBeVisible()
    await expect(page.locator("#survivalHud")).toBeHidden()
    await page.keyboard.down("w")
    await expect(page.locator("#speed")).not.toHaveText("0")
    await page.keyboard.up("w")
    await page.keyboard.press("r")
    await expect(page.locator("#speed")).toHaveText("0")
    await page.keyboard.press("Escape")
    await expect(page.locator("#restart")).toBeVisible()
    await expect(page.locator("#restartRun")).toBeHidden()
    await page.locator("#backToMenu").click()
    await expect(page.locator("#free")).toBeFocused()
    await openOptions(page, "survival")
    await expect(page.locator("#numbersBoss")).toBeChecked()
    await expect(page.locator("#tab-survival")).toBeFocused()
    await expect(page.locator("#bars")).toBeChecked()
    await expect(limit).toBeChecked()
    await page.locator("#back").click()
    await start(page)
    await expect(page.locator("#language")).toHaveValue(locale)
    await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false")
    await levelUp(page, { limited: true })
    await expect(page.locator("#available")).toHaveText("1")
  })
}

for (const mode of ["survival", "overhead"] as const) {
  test(`${mode}: repeat an upgrade, then resume and save the last point`, async ({ page }) => {
    const overhead = mode === "overhead"
    const entry = page.locator(overhead ? "#overhead" : "#start")
    const damage = page.locator("#choices [data-stat=damage]")
    const remaining = page.locator("#available")
    await setAmmoLimit(page, true)
    await entry.click()
    await page.waitForFunction(() => window.run?.enemies.length > 0)
    await page.evaluate(() => {
      const progress = window.run.progress
      progress.earn(80 + 110 + 140 - progress.xp)
    })
    await expect(remaining).toHaveText("3")
    await expectUpgrades(page, !overhead)
    await expect(page.locator("#choices [data-stat=speed] .rank")).toHaveText("Rank 0/5")
    await expect(damage.locator("strong")).toHaveText(overhead ? "40 → 48" : "100 → 120")
    await page.keyboard.press("1")
    await expect(remaining).toHaveText("2")
    await expect(damage).toBeEnabled()
    await page.keyboard.press("1")
    await expect(remaining).toHaveText("1")
    await expect(damage.locator(".rank")).toHaveText("Rank 2/15")

    await page.reload()
    await observeRun(page)
    await entry.click()
    await expect(page.locator("#upgradeTitle")).toBeFocused()
    await expectUpgrades(page, !overhead)
    await expect(remaining).toHaveText("1")
    await expect(damage.locator("strong")).toHaveText(overhead ? "56 → 64" : "140 → 160")
    await page.locator("#savePoints").click()
    await expect(page.locator("#stage")).toBeFocused()

    await page.reload()
    await observeRun(page)
    await entry.click()
    await expect(page.locator("#stage")).toBeFocused()
    await expect(page.locator("#points")).toHaveText("1")
    await levelUp(page, { limited: !overhead })
    await expect(remaining).toHaveText("2")
    await expect(damage.locator(".rank")).toHaveText("Rank 2/15")
  })

  test(`${mode}: emperor arena warning and post-revival resume`, async ({ page }) => {
    const start = page.locator(mode === "survival" ? "#start" : "#overhead")
    await start.click()
    await page.waitForFunction(() => window.run?.enemies.length > 0)
    // Skip the ordinary batches, then let the simulation choose and announce the boss.
    await page.evaluate(async (url) => {
      const { waveTotal } = await import(url)
      const { run, car } = window
      run.enemies = []
      run.restore({
        ...run.checkpoint(),
        wave: 50,
        cleared: 49,
        spawned: waveTotal(50, run.progress.tuning),
        due: run.time,
      })
      const step = run.step.bind(run)
      run.step = (_, car, visible, impact) => step(0, car, visible, impact)
      run.step(0, car, () => false)
      if (!run.boss) throw new Error("Missing boss")
      Object.assign(run.boss, { x: car.x + 4, z: car.z - 10, speed: 0 })
    }, "/src/survival/rules.ts")
    const hp = page.locator("#bossHp")
    const warning = page.locator("#warning")
    const status = page.locator("#bossStatus")
    for (const [i, locale] of locales.entries()) {
      await page.selectOption("#language", locale)
      const title = ["Infinite Emperor", "無限の帝王", "無限帝王"][i]
      await expect(hp).toHaveAccessibleName(title)
      await expect(warning).toContainText(title)
    }
    await page.selectOption("#language", "en")
    await expect(status).toHaveText("Phase 1 · ∞ Revives: 1")
    await expect(warning).toHaveText("Incoming: Infinite Emperor!")
    await page.evaluate(() => {
      const { run } = window
      if (!run.boss) throw new Error("Missing boss")
      run.boss.abilityAt = run.time
    })
    await expect(warning).toHaveText("Expanding domain!")
    await page.screenshot({ path: test.info().outputPath(`${mode}-domain.png`) })
    await page.evaluate(() => {
      const { run, car } = window
      const boss = run.boss
      if (!boss) throw new Error("Missing boss")
      boss.hp = 1
      run.step(0, car, () => false, boss)
    })
    await expect(warning).toHaveText("Revival! Phase 2")
    await expect(status).toHaveText("Phase 2 · ∞ Revives: 0")
    await expect(page.locator("#intermission")).toBeHidden()
    // Keep the damaged boss outside automatic firing range on resume.
    await page.evaluate(() => {
      const { run } = window
      if (!run.boss) throw new Error("Missing boss")
      Object.assign(run.boss, { hp: 1234, x: 65 })
    })
    await page.click("#pause")
    await page.click("#backToMenu")
    await page.reload()
    await observeRun(page)
    await start.click()
    await expect(page.locator("#wave")).toHaveText("50")
    await expect(hp).toHaveAccessibleName("Infinite Emperor")
    await expect(hp).toHaveJSProperty("value", 1234)
    await expect(status).toHaveText("Phase 2 · ∞ Revives: 0")
  })

  test(`${mode}: pause options keep the checkpoint frozen and return focus one layer at a time`, async ({
    page,
  }) => {
    await page.locator(mode === "survival" ? "#start" : "#overhead").click()
    await page.waitForFunction(() => window.run?.enemies.length > 0)
    await page.keyboard.press("Escape")
    await page.evaluate(() => {
      const { run, car } = window
      car.x = -4
      run.restore({ ...run.checkpoint(), wave: 3, cleared: 3, due: run.time + 5 })
      run.progress.armor = 55
      run.progress.earn(80)
      run.progress.choose(null)
      run.progress.fire()
      run.book.cooldown = 4
    })
    const snapshot = () =>
      page.evaluate(() => {
        const { car, run } = window
        return { x: car.x, z: car.z, remaining: run.intermission, run: run.checkpoint() }
      })
    const before = await snapshot()
    expect(before.run.progress.cooldown).toBeGreaterThan(0)
    const key = gameSaveKey("/", mode)
    const saved = await stored(page, key)
    const options = page.locator("#pauseOptions")
    await options.press("Enter")
    const tab = page.locator(`#tab-${mode}`)
    await expect(tab).toBeFocused()
    await page.uncheck("#screenShake")
    await page.click("#previewFire")
    await expect(page.locator("#previewShots")).toHaveText("1")
    await page.click("#resetTab")
    await page.keyboard.press("Escape")
    await expect(page.locator("#optionsDialog")).toBeVisible()
    await expect(page.locator("#screenShake")).not.toBeChecked()
    await page.click("#resetTab")
    await page.click("#confirmReset")
    await expect(page.locator("#screenShake")).toBeChecked()
    await expect(page.locator("#numbersOff")).toBeChecked()
    await page.locator("#numbersAll").check()
    await page.locator("#bars").check()
    if (mode === "overhead") await page.locator("#overheadAngle").selectOption("90")
    await tab.press(mode === "survival" ? "ArrowDown" : "ArrowUp")
    const otherTab = page.locator(mode === "survival" ? "#tab-overhead" : "#tab-survival")
    await expect(otherTab).toBeFocused()
    await page.locator("#practiceAim").press("ArrowLeft")
    await expect(page.locator("#practiceAim")).toHaveValue("49")
    await page.click("#tab-shared")
    await page.click("#testSound")
    await page.check("#showFps")
    await expect(page.locator("#fps")).toBeHidden()
    await page.selectOption("#sharedLanguage", "ja")
    await expect(page.locator("#back")).toHaveText("一時停止メニューに戻る")
    await page.selectOption("#optionsLanguage", "en")
    await otherTab.click()
    await expect(page.locator("#numbersOff")).toBeChecked()
    await expect(page.locator("#bars")).not.toBeChecked()
    await expect(page.locator("#back")).toHaveText("Back to Pause Menu")
    await expect(page.locator("#pauseDialog")).toBeVisible()
    expect(await snapshot()).toEqual(before)
    await page.keyboard.down("Escape")
    await expect(options).toBeFocused()
    await page.keyboard.down("Escape")
    await page.keyboard.up("Escape")
    await expect(options).toBeFocused()
    await options.click()
    await expect(tab).toBeFocused()
    await expect(page.locator("#numbersAll")).toBeChecked()
    await page.locator("#back").focus()
    await page.keyboard.down("Enter")
    await page.keyboard.down("Enter")
    await page.keyboard.up("Enter")
    await expect(options).toBeFocused()
    expect(await snapshot()).toEqual(before)
    expect(await stored(page, key)).toBe(saved)
    await page.keyboard.press("Escape")
    await expect(page.locator("#stage")).toBeFocused()
    await page.waitForFunction((t) => window.run.time > t, before.run.time)
    const after = await snapshot()
    expect(after).toMatchObject({
      x: -4,
      z: before.z,
      run: { wave: 3, progress: { level: 2, points: 1 } },
    })
    expect(after.remaining).toBeLessThan(before.remaining)
    await expect(page.locator("#fps")).toHaveText(/^\d+ FPS$/)
    await expect(page.locator("#fps")).toBeVisible()
    if (mode === "overhead") {
      // A diagonal cursor still uses the active 60° projection rather than the saved 90°.
      const { x, y } = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }))
      await page.mouse.move(x + 100, y - 100)
      await expect
        .poll(() => page.evaluate(() => window.car.azimuth))
        .toBeCloseTo(Math.atan(Math.sin(Math.PI / 3)))
    }
    await page.locator("#pause").click()
    await page.locator("#backToMenu").click()
    await openOptions(page, mode)
    await expect(page.locator("#bars")).toBeChecked()
    await expect(page.locator("#numbersAll")).toBeChecked()
    await expect(page.locator("#back")).toHaveText("Back to Main Menu")
    if (mode === "overhead") await expect(page.locator("#overheadAngle")).toHaveValue("90")
  })

  test(`${mode}: restart from pause replaces only the confirmed run`, async ({ page }) => {
    const overhead = mode === "overhead"
    const entry = page.locator(overhead ? "#overhead" : "#start")
    const key = gameSaveKey("/", mode)
    const other = gameSaveKey("/", overhead ? "survival" : "overhead")
    await setAmmoLimit(page, true)
    await page.locator(overhead ? "#start" : "#overhead").click()
    await page.locator("#pause").click()
    await page.locator("#backToMenu").click()
    const otherRun = await stored(page, other)
    expect(otherRun).not.toBeNull()

    await entry.click()
    await page.waitForFunction(
      (topDown) => window.run?.overhead === topDown && window.run.time > 0,
      overhead,
    )
    await page.evaluate(() => {
      Object.assign(window.run, { wave: 4, cleared: 3, kills: 12 })
      window.run.progress.armor = 50
      window.run.progress.earn(80)
    })
    await page.locator("#savePoints").click()
    await page.locator("#pause").click()
    const checkpoint = () => page.evaluate(() => window.run.checkpoint())
    const before = await checkpoint()
    const saved = await stored(page, key)
    expect(saved).not.toBeNull()
    const restart = page.locator("#restartRun")
    await expect(restart).toBeVisible()
    await expect(page.locator("#restart")).toBeHidden()
    for (const cancel of ["button", "Escape"]) {
      await restart.click()
      await expect(page.locator("#restartWarning")).toContainText("lose")
      await expect(page.locator("#cancelRestart")).toBeFocused()
      if (cancel === "button") await page.locator("#cancelRestart").click()
      else await page.keyboard.press("Escape")
      await expect(restart).toBeFocused()
      expect(await checkpoint()).toEqual(before)
      expect(await stored(page, key)).toBe(saved)
    }
    await page.locator("#resume").click()
    await page.waitForFunction((time) => window.run.time > time, before.time)
    await page.keyboard.press("Escape")
    await restart.press("Enter")
    await page.keyboard.press("Tab")
    const confirm = page.locator("#confirmRestart")
    await expect(confirm).toBeFocused()
    // Read in the same task, before a periodic or pagehide save can mask a delayed replacement.
    const fresh = await confirm.evaluate((button: HTMLButtonElement, key) => {
      button.click()
      return JSON.parse(localStorage.getItem(key) ?? "null")
    }, key)
    expect(fresh).toMatchObject({
      run: {
        wave: 1,
        cleared: 0,
        kills: 0,
        time: 0,
        progress: { level: 1, points: 0, armor: 100 },
      },
    })
    await expect(page.locator("#stage")).toBeFocused()
    await expect(page.locator("#wave")).toHaveText("1")
    await expect(page.locator("#ammoRow")).toBeVisible({ visible: !overhead })
    expect(await page.evaluate(() => window.run.overhead)).toBe(overhead)
    // Unlike XP, the parked position cannot change when overhead auto-fire scores a kill.
    await page.evaluate(() => {
      window.car.x = -6
    })
    await page.reload()
    await observeRun(page)
    await entry.click()
    await expect.poll(() => page.evaluate(() => window.car?.x)).toBe(-6)
    await expect(page.locator("#wave")).toHaveText("1")
    expect(await stored(page, other)).toBe(otherRun)
    const best = overhead ? "tiananmen-tank-simulator.survival.overheadBest" : bestKey
    expect(await stored(page, best)).toBe("3")
    await page.locator("#pause").click()
    await page.locator("#pauseOptions").click()
    if (overhead) await page.locator("#tab-survival").click()
    await expect(page.locator("#ammoLimited")).toBeChecked()
  })
}

test("a restart still works in memory if the browser refuses the new save", async ({ page }) => {
  await configureDeveloper(page, { xpBase: 40 })
  await start(page, 3)
  await levelUp(page, { base: 40 })
  await page.locator("#savePoints").click()
  await page.locator("#pause").click()
  const saved = await stored(page, developerSave)
  expect(saved).not.toBeNull()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Storage full", "QuotaExceededError")
    }
  })
  await page.locator("#restartRun").click()
  await page.locator("#confirmRestart").click()
  await expect(page.locator("#stage")).toBeFocused()
  await expect(page.locator("#xp")).toHaveText("0/40 XP")
  expect(await stored(page, developerSave)).toBe(saved)
  expect(await stored(page, survivalSave)).toBeNull()
})

test("holding Escape keeps survival paused until a fresh press", async ({ page }) => {
  await start(page)
  await page.keyboard.down("Escape")
  await expect(page.locator("#pauseTitle")).toBeFocused()
  const time = await page.evaluate(() => window.run.time)
  await page.keyboard.down("Escape")
  await page.keyboard.down("Escape")
  await page.keyboard.up("Escape")
  await expect(page.locator("#pauseDialog")).toBeVisible()
  await expect(page.locator("#pauseTitle")).toBeFocused()
  expect(await page.evaluate(() => window.run.time)).toBe(time)

  await page.keyboard.press("Escape")
  await expect(page.locator("#stage")).toBeFocused()
  await page.waitForFunction((before) => window.run.time > before, time)
})

for (const [mode, action] of [
  ["start", "Escape"],
  ["free", "Escape"],
  ["free", "restart"],
]) {
  test(`${mode}: braking after ${action} does not reopen pause`, async ({ page }) => {
    await page.locator(`#${mode}`).click()
    const stage = page.locator("#stage")
    await expect(stage).toBeFocused()
    await page.locator("#pause").click()
    await expect(page.locator("#pauseTitle")).toBeFocused()
    if (action === "Escape") await page.keyboard.press("Escape")
    else await page.locator("#restart").click()
    await expect(page.locator("#pauseDialog")).toBeHidden()
    await page.keyboard.press("Space")
    expect(await page.locator("#pauseDialog").isVisible()).toBe(false)
    await expect(stage).toBeFocused()
  })
}

for (const mode of ["free", "start"]) {
  test(`${mode}: Tab exits aim before navigating to the toolbar`, async ({ page }) => {
    await page.locator(`#${mode}`).click()
    const stage = page.locator("#stage")
    await expect(stage).toBeFocused()
    if (mode === "free") {
      await page.keyboard.press("ArrowRight")
    } else {
      await stage.click()
      await expect(stage).toHaveAttribute("data-locked", "")
    }
    await expect(stage).toHaveAttribute("data-aiming", "")
    await page.keyboard.press("Tab")
    await expect(stage).not.toHaveAttribute("data-aiming")
    await expect(stage).not.toHaveAttribute("data-locked")
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("stage")
    await page.keyboard.down("w")
    await expect(page.locator("#speed")).not.toHaveText("0")
    await page.keyboard.up("w")
    await page.keyboard.press("Tab")
    await expect(page.locator("#language")).toBeFocused()
  })
}

test("free mode: hold-to-fire starts on the second press and stops on release", async ({
  page,
}) => {
  await page.locator("#free").click()
  const stage = page.locator("#stage")
  await expect(stage).toBeFocused()
  const reticle = page.locator("#reticle")
  const shots = await reticle.evaluateHandle((el) => {
    const state = { count: 0 }
    new MutationObserver(() => {
      const burst = el.getAttribute("data-burst")
      if (burst === "pending" || burst === "miss") state.count++
    }).observe(el, { attributes: true, attributeFilter: ["data-burst"] })
    return state
  })

  await page.mouse.move(480, 320)
  await page.mouse.down()
  await expect(stage).toHaveAttribute("data-locked", "")
  await page.mouse.move(510, 320)
  await page.mouse.up()
  expect(await shots.evaluate((s) => s.count)).toBe(0)
  await page.mouse.click(510, 320)
  await page.waitForFunction((s) => s.count === 1, shots)
  await expect(reticle).not.toHaveAttribute("data-burst")

  await page.mouse.down()
  await page.waitForFunction((s) => s.count >= 3, shots)
  // Holding right changes the left release from pointerup to pointermove.
  await page.mouse.down({ button: "right" })
  await page.mouse.up()
  const after = await shots.evaluate((s) => s.count)
  await expect(reticle).not.toHaveAttribute("data-burst")
  expect(await shots.evaluate((s) => s.count)).toBe(after)
  await page.mouse.up({ button: "right" })
})

test("free mode shows the left-click hint only while the pointer is locked", async ({ page }) => {
  await page.locator("#free").click()
  const stage = page.locator("#stage")
  await expect(stage).toBeFocused()
  const mouse = page.locator('[data-i18n="fireMouse"]')
  const keyboard = page.locator("#keys .keyboard")
  await page.keyboard.press("ArrowRight")
  await expect(keyboard).toBeVisible()
  await expect(mouse).toBeHidden()
  await stage.click()
  await expect(mouse).toBeVisible()
  await expect(keyboard).toBeHidden()
})

test("a free-mode right click throws only on release; drags, sky and cancelled gestures do not", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 600 })
  await page.locator("#free").click()
  const stage = page.locator("#stage")
  await expect(stage).toBeFocused()
  const book = page.locator("#bookHud")
  await expect(book).toBeVisible()
  await expect(book).toHaveText("")
  await expect(book).toHaveCSS("width", "34px")
  await expect(book).toHaveCSS("height", "34px")
  await expect(page.locator("#bookProgress")).toHaveAttribute("aria-valuetext", "Ready")
  const cooldown = () => book.getAttribute("data-cooldown")
  await page.evaluate(() => {
    document.addEventListener("contextmenu", (e) =>
      document.body.toggleAttribute("data-blocked", e.defaultPrevented),
    )
  })
  await page.mouse.click(480, 35, { button: "right" })
  await expect(page.locator("body")).toHaveAttribute("data-blocked", "")
  await page.mouse.move(630, 410)
  await page.mouse.down({ button: "right" })
  await page.mouse.move(636, 410)
  await page.mouse.move(630, 410)
  await page.mouse.up({ button: "right" })
  await page.mouse.down({ button: "right" })
  await page.keyboard.press("Escape")
  await page.mouse.up({ button: "right" })
  await page.locator("#resume").click()
  await page.mouse.move(630, 410)
  await page.mouse.down({ button: "right" })
  await page.mouse.move(633, 414)
  await page.evaluate(() => new Promise(requestAnimationFrame))
  expect(await cooldown()).toBe("0")
  await page.mouse.up({ button: "right" })
  await expect(book).toHaveText(/^\s*(?:10|[1-9])\s*$/)
  await expect(page.locator("#bookProgress")).toHaveAttribute("aria-valuetext", /^\d+ s$/)
  await expect(stage).not.toHaveAttribute("data-aiming")
  await page.keyboard.press("r")
  await expect(book).toHaveAttribute("data-cooldown", "0")
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new Error("denied"))
  })
  await stage.click()
  await expect(stage).toHaveAttribute("data-aiming", "")
  await expect(stage).not.toHaveAttribute("data-locked")
  // Even when the free cursor is over the sky, the fallback reticle aims at the ground.
  await page.mouse.move(480, 35)
  await page.mouse.down({ button: "right" })
  await expect(book).not.toHaveAttribute("data-cooldown", "0")
  await page.mouse.up({ button: "right" })
})

for (const angle of [45, 60, 90]) {
  test(`overhead ${angle}°: right click locks a landing point and keeps firing through the throw`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 600 })
    await openOptions(page, "overhead")
    await page.selectOption("#overheadAngle", String(angle))
    await page.click("#back")
    await page.click("#overhead")
    await page.waitForFunction(() => window.run?.shots.length > 0)
    await page.mouse.move(660, 300)
    await page.mouse.down({ button: "right" })
    const target = await page.evaluate(() => window.run.book.checkpoint()?.target)
    expect(target).toBeDefined()
    const before = await page.evaluate(() => window.run.lastShot)
    await page.mouse.up({ button: "right" })
    await page.mouse.move(360, 300)
    await page.evaluate(() => {
      const { run, car } = window
      const point = run.book.checkpoint()?.target
      if (!point || point.x <= car.x) throw new Error("Expected a target to the right of the tank")
      const enemy = run.enemies[0]
      // Keep the target inside the blast but off the incoming and outgoing lines of fire.
      Object.assign(enemy, { x: point.x, z: point.z + 10, speed: 0, hp: 600, maxHp: 600 })
      run.enemies = [enemy]
    })
    await page.waitForFunction(
      () => window.run.book.cooldown > 0 && !window.run.book.checkpoint()?.target,
    )
    expect(await page.evaluate(() => window.run.enemies[0].hp)).toBe(100)
    expect(await page.evaluate(() => window.run.lastShot)).toBeGreaterThan(before)
    await page.keyboard.press("Escape")
    await expect(page.locator("#pauseDialog")).toBeVisible()
    const frozen = await page.evaluate(() => window.run.book.cooldown)
    await page.click("#backToMenu")
    await page.click("#overhead")
    await page.waitForFunction((value) => window.run.book.cooldown < value, frozen)
    expect(await page.evaluate(() => window.run.book.cooldown)).toBeGreaterThan(0)
    expect(await page.evaluate(() => window.run.enemies[0].hp)).toBe(100)
  })
}

test("an empty cannon still allows a throw; upgrades freeze it and retry clears it", async ({
  page,
}) => {
  await setAmmoLimit(page, true)
  await start(page)
  await page.evaluate(() => {
    window.run.progress.ammo = 0
  })
  await page.locator("#stage").click({ button: "right" })
  await levelUp(page, { limited: true })
  const frozen = await page.evaluate(() => window.run.book.checkpoint())
  expect(frozen?.target).toBeDefined()
  await page.evaluate(() => new Promise(requestAnimationFrame))
  expect(await page.evaluate(() => window.run.book.checkpoint())).toEqual(frozen)
  await page.locator("#savePoints").click()
  await page.waitForFunction(() => !window.run.book.checkpoint()?.target)
  expect(await page.evaluate(() => window.run.book.cooldown)).toBeGreaterThan(0)
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await page.locator("#retry").click()
  await expect(page.locator("#bookHud")).toHaveAttribute("data-cooldown", "0")
  expect(await page.evaluate(() => window.run.book.checkpoint())).toBeUndefined()
})

test("survival: hold-to-fire respects upgrades and ammo while driving and aiming", async ({
  page,
}) => {
  await setAmmoLimit(page, true)
  await start(page)
  const stage = page.locator("#stage")
  await stage.click()
  await expect(stage).toHaveAttribute("data-locked", "")
  const shots = await page.evaluateHandle(() => {
    const { run } = window
    const { progress } = run
    progress.ranks.rate = 5
    progress.ammo = 2
    const state = { refillStart: run.time, times: [] as number[] }
    const fire = progress.fire.bind(progress)
    progress.fire = () => {
      if (!fire()) return false
      state.times.push(run.time)
      return true
    }
    return state
  })
  const before = await page.evaluate(() => ({ z: window.car.z, angle: window.car.azimuth }))
  await page.keyboard.down("w")
  await page.mouse.down()
  await stage.evaluate((el) => el.dispatchEvent(new MouseEvent("mousemove", { movementX: 100 })))
  await page.waitForFunction((s) => s.times.length >= 2, shots)
  await page.keyboard.up("w")
  const [first, second] = (await shots.jsonValue()).times
  // The first frame after cooldown can be up to one 100 ms simulation step late.
  expect(second - first).toBeGreaterThanOrEqual(1 / 1.8 - 1e-9)
  expect(second - first).toBeLessThanOrEqual(1 / 1.8 + 0.1)
  expect(await page.evaluate(() => window.car.z)).not.toBe(before.z)
  expect(await page.evaluate(() => window.car.azimuth)).not.toBe(before.angle)
  await expect(page.locator("#ammo")).toHaveText("0/10")

  // Still held: wait for the next round to regenerate and fire, not just the cooldown.
  await page.waitForFunction((s) => s.times.length >= 3, shots)
  const { refillStart, times } = await shots.jsonValue()
  expect(times[2] - refillStart).toBeGreaterThanOrEqual(4 - 1e-9)
  await page.keyboard.press("Tab")
  await expect(stage).not.toHaveAttribute("data-locked")
  const time = await page.evaluate(() => {
    window.run.progress.ammo = 5
    return window.run.time
  })
  await page.waitForFunction((t) => window.run.time > t + 1, time)
  await page.mouse.up()
  expect((await shots.jsonValue()).times).toHaveLength(3)
})

test("a locked right click throws without consuming ammunition or blocking cannon fire", async ({
  page,
}) => {
  await setAmmoLimit(page, true)
  await start(page)
  const stage = page.locator("#stage")
  const ammo = page.locator("#ammo")
  await stage.click()
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id)).toBe("stage")
  await stage.click({ button: "right" })
  await expect(page.locator("#bookHud")).not.toHaveAttribute("data-cooldown", "0")
  expect(await ammo.textContent()).toBe("10/10")
  await stage.click()
  await expect(ammo).toHaveText("9/10")
})

test("capped upgrades keep their slot but reject clicks and shortcuts and skip focus", async ({
  page,
}) => {
  await configureDeveloper(page, { pointsPerLevel: 4, maxRank: 2 })
  await start(page, 3)
  await levelUp(page)
  const rate = page.locator("#choices [data-stat=rate]")
  const damage = page.locator("#choices [data-stat=damage]")
  const radius = page.locator("#choices [data-stat=radius]")
  const points = page.locator("#available")
  await expect(page.locator("#choices [data-stat=speed] .rank")).toHaveText("Rank 0/2")
  await rate.click()
  await expect(rate.locator(".rank")).toHaveText("Rank 1/2")
  await rate.click()
  await expect(damage).toBeEnabled()
  await expect(rate).toBeDisabled()
  await expect(rate.locator(".rank")).toHaveText("Max 2/2")
  await expect(rate.locator("strong")).toHaveText("1.32")
  await expectUpgrades(page, false)
  await rate.click({ force: true })
  await page.keyboard.press("2")
  await page.keyboard.press("0")
  await page.keyboard.press("8")
  await expect(points).toHaveText("2")
  await expect(damage).toBeEnabled()
  await damage.focus()
  await page.keyboard.press("ArrowRight")
  await expect(radius).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(damage).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(radius).toBeFocused()
  await page.keyboard.press("3")
  await expect(points).toHaveText("1")
  await expect(radius.locator(".rank")).toHaveText("Rank 1/2")
  await page.locator("#savePoints").click()
  await expect(page.locator("#stage")).toBeFocused()
  await levelUp(page)
  await expect(points).toHaveText("5")
  await expect(rate).toBeDisabled()
  await expectUpgrades(page, false)
})

test("Tab stays in the upgrade dialog while the remaining actions are locked", async ({ page }) => {
  await start(page)
  await page.evaluate(() => window.run.progress.earn(80 + 110 + 140))
  const title = page.locator("#upgradeTitle")
  const first = page.locator("#choices button").first()
  await expect(title).toBeFocused()
  const frozen = await page.evaluate(() => window.run.time)
  await page.keyboard.press("1")
  await page.keyboard.press("Tab")
  await expect(title).toBeFocused()
  await expect(page.locator("#available")).toHaveText("2")
  await expect(first).toBeEnabled()
  await page.keyboard.press("Tab")
  await expect(first).toBeFocused()

  await page.keyboard.down("Enter")
  await page.keyboard.press("Shift+Tab")
  await expect(title).toBeFocused()
  await expect(page.locator("#available")).toHaveText("1")
  await page.keyboard.up("Enter")
  await expect(first).toBeEnabled()
  expect(await page.evaluate(() => window.run.time)).toBe(frozen)
  await page.keyboard.press("ArrowRight")
  await expect(first).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.locator("#stage")).toBeFocused()
  await expect(page.locator("#points")).toHaveText("0")
})

test("upgrade restores pointer lock or waits for an explicit unlocked resume", async ({ page }) => {
  await setAmmoLimit(page, true)
  await start(page)
  const locked = () => page.evaluate(() => document.pointerLockElement?.id ?? null)
  await page.locator("#stage").click()
  await expect.poll(locked).toBe("stage")
  await levelUp(page, { limited: true })
  await expect.poll(locked).toBeNull()
  await page.locator("#savePoints").click()
  await expect.poll(locked).toBe("stage")
  await levelUp(page, { limited: true })
  await expect.poll(locked).toBeNull()
  const deny = () =>
    page.evaluate(() => {
      window.run.progress.armor = 50
      window.run.progress.ammo = 2
      HTMLCanvasElement.prototype.requestPointerLock = () =>
        Promise.reject(new DOMException("Denied"))
    })
  await deny()
  await page.keyboard.press("1")
  await page.locator("#choices button").first().click()
  await expect(page.locator("#lockDenied")).toBeVisible()
  await expect(page.locator("#resume")).toBeFocused()
  const snapshot = () =>
    page.evaluate(() => {
      const { time, progress } = window.run
      return [time, progress.armor, progress.ammo]
    })
  const frozen = await snapshot()
  await page.keyboard.press("Escape")
  await page.keyboard.press("r")
  expect(await snapshot()).toEqual(frozen)
  await page.locator("#resume").click()
  await expect(page.locator("#stage")).toBeFocused()
  await expect.poll(locked).toBeNull()
  await expect.poll(snapshot).not.toEqual(frozen)
  await page.evaluate(() =>
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "requestPointerLock"),
  )
  await page.locator("#stage").click()
  await expect.poll(locked).toBe("stage")
  await levelUp(page, { limited: true })
  await expect.poll(locked).toBeNull()
  await deny()
  await page.locator("#savePoints").click()
  await expect(page.locator("#lockDenied")).toBeVisible()
  await page.locator("#resume").click()
  await levelUp(page, { limited: true })
  await page.locator("#savePoints").click()
  await expect(page.locator("#pauseDialog")).toBeHidden()
  await expect(page.locator("#stage")).toBeFocused()
})

test("returning from a hidden tab skips elapsed time even without a hidden frame", async ({
  page,
}) => {
  await start(page)
  await page.keyboard.down("w")
  await expect(page.locator("#speed")).not.toHaveText("0")
  const frames = await page.evaluate(async () => {
    const { run, car } = window
    const state = () => ({ time: run.time, z: car.z, speed: car.speed })
    await new Promise(requestAnimationFrame)
    const before = state()
    // Headless Chromium keeps tabs visible. Dispatch both events between frames.
    Object.defineProperty(document, "hidden", { configurable: true, value: true })
    document.dispatchEvent(new Event("visibilitychange"))
    Reflect.deleteProperty(document, "hidden")
    document.dispatchEvent(new Event("visibilitychange"))
    await new Promise(requestAnimationFrame)
    const first = state()
    await new Promise(requestAnimationFrame)
    return { before, first, second: state() }
  })
  await page.keyboard.up("w")
  expect(frames.first).toEqual(frames.before)
  expect(frames.second.time).toBeGreaterThan(frames.first.time)
  expect(frames.second.speed).toBeLessThan(frames.first.speed)
})

test("WebGL loss freezes the run and drops driving input until recovery", async ({ page }) => {
  await start(page)
  const stage = page.locator("#stage")
  await stage.click()
  await expect(stage).toHaveAttribute("data-locked", "")
  const loss = await page.evaluateHandle(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>("#stage")
    const ext = canvas?.getContext("webgl2")?.getExtension("WEBGL_lose_context")
    if (!canvas || !ext) throw new Error("WEBGL_lose_context is unavailable")
    const lost = new Promise<void>((resolve) => {
      canvas.addEventListener("webglcontextlost", () => resolve(), { once: true })
    })
    ext.loseContext()
    await lost
    return { ext, time: window.run.time, z: window.car.z }
  })
  await expect(page.locator("#notice")).toHaveAttribute("data-i18n", "contextLost")
  await page.keyboard.down("w")
  const before = await loss.evaluate(async ({ time, z }) => {
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
    return { time, z }
  })
  expect(await page.evaluate(() => ({ time: window.run.time, z: window.car.z }))).toEqual(before)
  await expect(stage).not.toHaveAttribute("data-locked")
  await loss.evaluate(({ ext }) => ext.restoreContext())
  await expect(page.locator("#notice")).toBeEmpty()
  await page.waitForFunction((t) => window.run.time > t, before.time)
  expect(await page.evaluate(() => window.car.z)).toBe(before.z)
  await page.keyboard.up("w")
  await page.keyboard.down("w")
  await expect(page.locator("#speed")).not.toHaveText("0")
  await page.keyboard.up("w")
})

test("armor reads full only when a repair kit would be left in place", async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    const { run } = window
    const step = run.step.bind(run)
    run.step = (_, car, visible) => step(0, car, visible)
    run.progress.armor = 99.5
  })
  const bar = page.locator("#armorBar")
  await expect(page.locator("#armor")).toHaveText("99/100")
  await expect(bar).toHaveAttribute("value", "99")
  await page.evaluate(() => {
    const { run, car } = window
    run.progress.supplies.push(
      { kind: "repair", x: car.x - 2, z: car.z },
      { kind: "repair", x: car.x + 2, z: car.z },
    )
  })
  await expect(page.locator("#armor")).toHaveText("100/100")
  await expect(bar).toHaveAttribute("value", "100")
  expect(await page.evaluate(() => window.run.progress.supplies.length)).toBe(1)
})

test("results include a best saved in another tab even without a wave clear", async ({ page }) => {
  await start(page)
  const other = await page.context().newPage()
  await other.goto("/")
  await other.evaluate(async (url) => {
    const { recordBest } = await import(url)
    recordBest(8)
  }, "/src/survival/scores.ts")
  await other.close()
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await expect(page.locator("#resultsTitle")).toBeFocused()
  await expect(page.locator("#cleared")).toHaveText("0")
  expect(await page.locator("#best").textContent()).toBe("8")
})

test("nearby zombies remain visible around the player arrow", async ({ page }) => {
  await start(page)
  await page.evaluate(async (url) => {
    const { enemyAt } = await import(url)
    const { run, car } = window
    Object.assign(car, { x: 0, z: 13, heading: 0 })
    run.enemies = [
      { x: 0, z: 9.7 },
      { x: 0, z: 16.3 },
      { x: -3.3, z: 13 },
      { x: 3.3, z: 13 },
    ].map((point) => enemyAt(point, car, 1, run.time, Math.random, "walker"))
  }, "/src/survival/enemies.ts")
  const colors = (...offsets: [number, number][]) =>
    page.locator("#map").evaluate((canvas: HTMLCanvasElement, points) => {
      const c = canvas.getContext("2d")
      if (!c) throw new Error("Missing map context")
      return points.map(([x, y]) =>
        Array.from(c.getImageData(210 + x, 210 + y, 1, 1).data.slice(0, 3)),
      )
    }, offsets)
  const red = [255, 101, 76]
  await expect
    .poll(() => colors([0, -26], [0, 26], [-26, 0], [26, 0], [0, 0]))
    .toEqual([red, red, red, red, [255, 208, 110]])
  await page.evaluate(() => {
    Object.assign(window.run.enemies[0], { x: 0, z: 13 })
  })
  await expect.poll(() => colors([0, 0])).toEqual([red])

  // The local map stays centered on the tank after leaving the starting area.
  await page.evaluate(() => {
    Object.assign(window.car, { x: 82, z: 125 })
    Object.assign(window.run.enemies[0], { x: 83, z: 126 })
  })
  const diagonal = 26 / Math.SQRT2
  await expect.poll(() => colors([diagonal, diagonal])).toEqual([red])
})

test("map range, wave 5 mutual defeat and best score after reload", async ({ page }) => {
  await setAmmoLimit(page, true)
  await start(page)
  await page.evaluate(async (url) => {
    const { enemyAt } = await import(url)
    const { run, car } = window
    run.wave = 5
    run.cleared = 4
    const survivor = enemyAt({ x: 45, z: car.z }, car, 4, run.time, Math.random, "walker")
    const boss = enemyAt({ x: 0, z: 60 }, car, 5, run.time, Math.random, "walker", "exemplar")
    survivor.speed = boss.speed = 0
    boss.abilityAt = run.time + 60
    run.enemies = [survivor, boss]
    run.progress.supplies.push({ kind: "repair", x: -60, z: 12 }, { kind: "ammo", x: 60, z: 12 })
  }, "/src/survival/enemies.ts")
  await expect(page.locator("#bossHp")).toBeVisible()
  const colors = () =>
    page.locator("#map").evaluate((canvas: HTMLCanvasElement) => {
      const c = canvas.getContext("2d")
      if (!c) throw new Error("Missing map context")
      const rgb = (x: number, z: number) => {
        const pixel = c.getImageData(
          210 + 1.17 * (x - window.car.x),
          210 + 1.17 * (z - window.car.z),
          1,
          1,
        ).data
        return Array.from(pixel.slice(0, 3))
      }
      return [rgb(45, 12), rgb(0, 60), rgb(-60, 12), rgb(55, 12)]
    })
  const fixed = [
    [211, 12, 57],
    [82, 243, 179],
    [255, 208, 110],
  ]
  await expect.poll(colors).toEqual([[255, 101, 76], ...fixed])
  await page.evaluate(() => {
    window.run.enemies[0].x += 0.01
  })
  await expect.poll(colors).not.toEqual([[255, 101, 76], ...fixed])
  expect((await colors()).slice(1)).toEqual(fixed)
  await page.evaluate(() => {
    const { run, car } = window
    const boss = run.boss
    if (!boss) throw new Error("Missing boss")
    run.progress.level = 6
    run.progress.armor = boss.damage
    Object.assign(boss, { x: car.x, z: car.z, hp: 100 })
    run.step(0, car, () => false, boss)
  })
  await expect(page.locator("#resultsTitle")).toBeFocused()
  await expect(page.locator("#upgradeDialog")).toBeHidden()
  await expect(page.locator("#cleared")).toHaveText("5")
  await expect(page.locator("#finalLevel")).toHaveText("6 → 7")
  expect(await page.evaluate(() => window.run.progress.xp)).toBe(100)
  await page.reload()
  expect(
    await page.evaluate(() => localStorage.getItem("tiananmen-tank-simulator.survival.best")),
  ).toBe("5")
})

async function checkReadouts(page: Page, compact: boolean, limited: boolean) {
  const layout = await page.evaluate(() => {
    const rect = (id: string) => document.getElementById(id)?.getBoundingClientRect()
    const resources = rect("resources")
    const growth = rect("growth")
    const armor = rect("armorBar")
    const ammo = rect("ammoBar")
    if (!resources || !growth || !armor || !ammo) throw new Error("Missing status bar")
    return {
      inline: armor.top === ammo.top,
      armorWidth: armor.width,
      width: resources.width,
      height: Math.max(growth.bottom, resources.bottom) - resources.top,
    }
  })
  if (limited) expect(layout.inline).toBe(compact)
  else if (compact) expect(layout.armorWidth).toBeGreaterThan(layout.width * 0.85)
  await expect(page.locator("#ammoRow")).toBeVisible({ visible: limited })
  await expect(page.locator("#ammoBar")).toBeVisible({ visible: limited })
  expect(layout.width).toBeLessThanOrEqual(compact ? 250 : 310)
  expect(layout.height).toBeLessThanOrEqual(compact ? 38 : 72)
  for (const id of ["armorBar", "experience", "points", "level"]) {
    await expect(page.locator(`#${id}`)).toBeVisible()
  }
}

async function checkHud(page: Page) {
  const issues = await page.evaluate(() => {
    const selectors = [
      "#runStatus",
      "#growth",
      "#fps",
      "#boss",
      "#warning",
      "#resources",
      "#locator",
      "#bookHud",
      ".instruments",
      "nav",
      "#reticle",
      "#fire",
      "#driveStick",
      "#aimStick",
    ]
    const issues: string[] = []
    const boxes = selectors.map((selector) => {
      const element = document.querySelector(selector)
      if (!element) throw new Error(`Missing HUD element: ${selector}`)
      return element.getBoundingClientRect()
    })
    for (const [index, box] of boxes.entries()) {
      if (
        !box.width ||
        !box.height ||
        box.x < 0 ||
        box.y < 0 ||
        box.right > innerWidth ||
        box.bottom > innerHeight
      ) {
        issues.push(`Out of bounds: ${selectors[index]}`)
      }
      for (let i = 0; i < index; i++) {
        const other = boxes[i]
        // The badge sits in the transparent corner of the circular minimap.
        if (selectors[index] === "#bookHud" && selectors[i] === "#locator") {
          const dx = box.x + box.width / 2 - (other.x + other.width / 2)
          const dy = box.y + box.height / 2 - (other.y + other.height / 2)
          const gap = Math.hypot(dx, dy) - (box.width + other.width) / 2
          if (dx <= 0 || dy >= 0 || gap < 2 || gap > 4) issues.push("Misplaced book badge")
          continue
        }
        if (
          box.x < other.right &&
          box.right > other.x &&
          box.y < other.bottom &&
          box.bottom > other.y
        ) {
          issues.push(`${selectors[index]} overlaps ${selectors[i]}`)
        }
      }
    }
    return issues
  })
  expect(issues).toEqual([])
}

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  async function stick(page: Page, id: "driveStick" | "aimStick", x: number, y: number) {
    const box = await page.locator(`#${id}`).boundingBox()
    if (!box) throw new Error(`Missing ${id}`)
    return {
      x: box.x + box.width * (0.5 + x * 0.38),
      y: box.y + box.height * (0.5 + y * 0.38),
      id: id === "driveStick" ? 1 : 2,
    }
  }

  test("chase tolerates touch drift but releases after a deliberate swipe", async ({ page }) => {
    await start(page)
    await page.evaluate(() => {
      const { run, car } = window
      run.enemies = [1, -11].map((x, i) => ({ ...run.enemies[i], x, z: car.z - 27, speed: 0 }))
    })
    const cdp = await page.context().newCDPSession(page)
    const drag = (x: number, type: "touchStart" | "touchMove" = "touchMove") =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y: 300, id: 1 }] })
    await drag(180, "touchStart")
    await drag(185)
    await page.waitForFunction(() => window.car.azimuth === Math.atan2(1, 27))
    await drag(195)
    await page.evaluate(() => {
      window.run.enemies[0].x = 2
      window.run.enemies[1].z = window.car.z
    })
    await page.waitForFunction(() => window.car.azimuth === Math.atan2(2, 27))
    await drag(200)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await page.waitForFunction(() => window.car.azimuth > Math.atan2(2, 27) + 0.02)
    const before = await page.evaluate(() => window.run.time)
    await page.waitForFunction((t) => window.run.time > t + 0.25, before)
    expect(await page.evaluate(() => window.car.azimuth)).toBeGreaterThan(Math.atan2(2, 27) + 0.02)
  })

  test("hold Fire and pause without releasing the drive stick", async ({ page }) => {
    await setAmmoLimit(page, true)
    await start(page)
    const cdp = await page.context().newCDPSession(page)
    const drive = await stick(page, "driveStick", 0.5, -0.8)
    const point = async (selector: string, id: number) => {
      const box = await page.locator(selector).boundingBox()
      if (!box) throw new Error(`Missing ${selector}`)
      return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    const fire = await point("#fire", 2)
    const pause = await point("#pause", 3)
    const ammo = await page.evaluate(() => window.run.progress.ammo)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drive] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drive, fire] })
    await page.waitForFunction((before) => window.run.progress.ammo <= before - 2, ammo)
    expect(await page.evaluate(() => window.car.speed > 0 && window.car.turnRate > 0)).toBe(true)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [fire] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drive, pause] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [pause] })
    await expect(page.locator("#pauseDialog")).toBeVisible()
    await expect(page.locator(".stick.active")).toHaveCount(0)
    await expect(page.locator('[data-i18n="touchFire"]')).toBeVisible()
    await expect(page.locator("#aimInput")).toBeHidden()
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    const [remaining, time] = await page.evaluate(() => [window.run.progress.ammo, window.run.time])
    await page.locator("#resume").tap()
    await page.waitForFunction((then) => window.run.time > then + 1.2, time)
    expect(await page.evaluate(() => window.run.progress.ammo)).toBeGreaterThanOrEqual(remaining)
    await expect(page.locator("#speed")).toHaveText("0")
  })

  test("resource bars fit between the sticks as the available width changes", async ({ page }) => {
    await page.locator("#language").selectOption("en")
    await setAmmoLimit(page, true)
    await start(page)
    for (const [width, height, labels, numbers] of [
      [320, 480, false, false],
      [412, 568, false, true],
      [568, 320, true, true],
    ] as const) {
      await page.setViewportSize({ width, height })
      for (const name of ["armor", "ammo"]) {
        const progress = page.locator(`#${name}Bar`)
        await expect(progress).toBeVisible()
        await expect(progress).toHaveAccessibleName(new RegExp(name, "i"))
        await expect(page.locator(`#${name}`)).toBeVisible({ visible: numbers })
        await expect(page.locator(`label[for="${name}Bar"]`)).toHaveCSS(
          "clip-path",
          labels ? "none" : "inset(50%)",
        )
      }
      const [bar, left, right, fire] = await Promise.all(
        ["#resources", "#driveStick", "#aimStick", "#fire"].map((id) =>
          page.locator(id).boundingBox(),
        ),
      )
      if (!bar || !left || !right || !fire) throw new Error("Missing touch HUD")
      expect(bar.x + bar.width / 2).toBeCloseTo(width / 2, 0)
      expect(bar.x).toBeGreaterThan(left.x + left.width)
      expect(bar.x + bar.width).toBeLessThan(right.x)
      expect(bar.y).toBeGreaterThan(fire.y + fire.height)
      expect(bar.y + bar.height).toBeCloseTo(left.y + left.height, 0)
    }
  })

  test("releasing the right stick never pulls either mode back to a distant bearing", async ({
    page,
  }) => {
    const cdp = await page.context().newCDPSession(page)
    for (const mode of ["#start", "#overhead"]) {
      await page.locator(mode).tap()
      await expect(page.locator("#stage")).toBeFocused()
      await page.waitForFunction(
        (overhead) => window.run?.overhead === overhead && window.run.enemies.length > 0,
        mode === "#overhead",
      )
      await page.evaluate(() => {
        const { run, car } = window
        run.enemies.length = 1
        Object.assign(run.enemies[0], {
          x: car.x + (run.overhead ? 10 : 1),
          z: car.z - (run.overhead ? 0 : 27),
          speed: 0,
          hp: 100000,
          maxHp: 100000,
        })
      })
      if (mode === "#overhead") {
        await page.touchscreen.tap(352, 422)
        await page.waitForFunction(() => window.car.azimuth === Math.PI / 2)
      } else {
        await page.locator("#fire").tap()
        await page.waitForFunction(() => window.car.azimuth === Math.atan2(1, 27))
      }
      const aim = await stick(page, "aimStick", -1, 0)
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [aim] })
      if (mode === "#overhead") {
        await page.waitForFunction(() =>
          window.run.shots.some((s) => Math.abs(s.angle + Math.PI / 2) < 0.01),
        )
      } else {
        await page.waitForFunction(() => window.car.azimuth < -0.2)
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
      const before = await page.evaluate(() => window.run.time)
      await page.waitForFunction((t) => window.run.time > t + 0.3, before)
      expect(await page.evaluate(() => window.car.azimuth)).toBeLessThan(-0.2)
      await page.locator("#pause").tap()
      await page.locator("#backToMenu").tap()
    }
    await page.locator("#options").tap()
    await page.locator("#tab-overhead").tap()
    await expect(page.locator("#autoAim")).toBeChecked()
    await page.locator("#tab-survival").tap()
    await expect(page.locator("#autoAim")).toBeChecked()
  })

  test("overhead auto-aim waits for a nearby touch and fires at that target", async ({ page }) => {
    await page.locator("#options").tap()
    await page.locator("#tab-overhead").tap()
    await expect(page.locator("#autoAim")).toBeChecked()
    await page.locator("#autoAim").tap()
    await page.locator("#back").tap()
    await page.locator("#overhead").tap()
    await page.waitForFunction(() => window.run?.overhead && window.run.enemies.length > 0)
    await page.locator("#pause").tap()
    await page.locator("#pauseOptions").tap()
    await page.locator("#autoAim").tap()
    await page.locator("#back").tap()
    await expect(page.locator("#pauseOptions")).toBeFocused()
    await page.locator("#resume").tap()
    await page.evaluate(() => {
      const { run, car } = window
      run.shots = []
      run.enemies.length = 1
      Object.assign(run.enemies[0], { x: car.x + 6, z: car.z, speed: 0, hp: 400, maxHp: 400 })
      car.azimuth = 0
    })
    await page.waitForFunction(() => window.run.shots.length > 0)
    expect(await page.evaluate(() => window.car.azimuth)).toBe(0)
    await page.touchscreen.tap(293, 410)
    await page.waitForFunction(() => window.run.shots.some((shot) => shot.angle === Math.PI / 2))
    await page.waitForFunction(() => window.run.kills > 0)
    await expect(page.locator("#speed")).toHaveText("0")
  })

  test("overhead: aim and move independently with two fingers", async ({ page }) => {
    await page.locator("#options").tap()
    await page.locator("#tab-overhead").tap()
    await page.locator("#autoAim").tap()
    await page.reload()
    await observeRun(page)
    await page.locator("#options").tap()
    await page.locator("#tab-overhead").tap()
    await expect(page.locator("#autoAim")).not.toBeChecked()
    await page.locator("#back").tap()
    await page.locator("#overhead").tap()
    await expect(page.locator("#stage")).toBeFocused()
    await expect(page.locator("#fire")).toBeHidden()
    await page.waitForFunction(() => window.run?.overhead)
    const button = page.locator("#driveStick")
    const drive = await stick(page, "driveStick", 1, 0)
    const aim = await stick(page, "aimStick", 0, -1)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drive, aim] })
    await page.waitForFunction(() => window.car.x > 0 && Math.abs(window.car.azimuth) < 0.01)
    Object.assign(aim, await stick(page, "aimStick", -1, 0))
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [drive, aim] })
    await page.waitForFunction(() =>
      window.run.shots.some((s) => Math.abs(s.angle + Math.PI / 2) < 0.01),
    )
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await expect(page.locator("#speed")).toHaveText("0")
    await expect(button).not.toHaveClass(/active/)
    expect(await page.evaluate(() => window.car.heading)).toBeCloseTo(Math.PI / 2)
    expect(await page.evaluate(() => window.car.azimuth)).toBeCloseTo(-Math.PI / 2)
    await page.touchscreen.tap(195, 200)
    await page.waitForFunction(() => Math.abs(window.car.azimuth) < 0.01)
  })

  test("all locales: touch upgrades and saving points in overhead survival", async ({ page }) => {
    await page.tap("#overhead")
    await page.waitForFunction(() => window.run?.overhead)
    const radius = page.locator("#choices [data-stat=radius]")
    for (const [index, locale] of locales.entries()) {
      await page.selectOption("#language", locale)
      for (const landscape of [false, true]) {
        await page.setViewportSize(
          landscape ? { width: 568, height: 320 } : { width: 320, height: 568 },
        )
        await page.evaluate(() => {
          const p = window.run.progress
          p.earn(p.target - p.xp)
          p.earn(p.target)
        })
        await expect(page.locator("#upgradeTitle")).toBeFocused()
        await expectUpgrades(page, false)
        await expect(radius.locator("b")).toHaveText(
          ["Blast radius", "爆発範囲", "爆炸半徑"][index],
        )
        await expect(radius).toBeInViewport({ ratio: 1 })
        await expect(page.locator("#savePoints")).toBeInViewport({ ratio: 1 })
        await radius.tap()
        await page.tap("#savePoints")
        await expect(page.locator("#upgradeDialog")).toBeHidden()
        await expect(page.locator("#stage")).toBeFocused()
      }
    }
  })

  test("all locales: developer upgrades reach the last card by touch in both orientations", async ({
    page,
  }) => {
    test.slow()
    const mode = page.locator("#developerMode")
    const cards = page.locator("#choices button")
    for (const [i, locale] of locales.entries()) {
      const width = [390, 320, 375][i]
      const height = [844, 568, 667][i]
      await page.setViewportSize({ width, height })
      await page.locator("#language").selectOption(locale)
      await page.locator("#options").tap()
      await page.locator("#tab-survival").tap()
      await expect(mode).toHaveAccessibleName(["Developer mode", "開発者モード", "開發者模式"][i])
      if (i === 0) await mode.tap()
      await page.locator("#developerFields details:has(input[name=pointsPerLevel]) > summary").tap()
      const input = page.locator("#developer-pointsPerLevel")
      await input.tap()
      await expect(input).toBeFocused()
      await input.fill("2")
      await expect(input).toHaveAccessibleName(
        ["Points per level", "レベルごとの獲得ポイント", "每級獲得點數"][i],
      )
      await page.locator("#applyDeveloper").tap()
      await expect(page.locator("#developerActive")).toBeInViewport()

      for (const count of [9, 7]) {
        await page.locator("#options").tap()
        await page.locator("#tab-survival").tap()
        await page.locator("#ammoLimited").tap()
        const summary = page.locator("#survivalRules:not([open]) > summary")
        if (await summary.count()) await summary.tap()
        await expect(page.locator("#rules")).toBeVisible()
        const summaryText = [
          `Choose any of ${count} stats`,
          `全 ${count} 項目から自由に選択`,
          `${count} 項自由配點`,
        ]
        await expect(page.locator("#rules")).toContainText(summaryText[i])
        await page.locator("#back").tap()
        await page.locator("#start").tap()
        await expectStarted(page, 3)
        for (const size of [
          { width, height },
          { width: height, height: width },
        ]) {
          await page.setViewportSize(size)
          await levelUp(page, { limited: count === 9 })
          await expect(
            page.locator("#choices [data-stat=capacity], #choices [data-stat=refill]"),
          ).toHaveCount(count === 9 ? 2 : 0)
          const last = cards.last()
          await expect(last).toBeInViewport({ ratio: 0.98 })
          await expect(page.locator("#savePoints")).toBeInViewport({ ratio: 1 })
          await last.tap()
          await expect(last.locator(".rank")).toContainText(size.width === width ? "1/15" : "2/15")
          await page.locator("#savePoints").tap()
          await expect(page.locator("#upgradeDialog")).toBeHidden()
        }
        await page.evaluate(() => {
          window.run.progress.armor = 0
        })
        await expect(page.locator("#best")).toContainText(
          ["Not ranked", "記録対象外", "不列入歷史最佳"][i],
        )
        await page.locator("#resultsMenu").tap()
      }
    }
  })

  test("free mode sticks: drive in high view and clear both sticks on pause", async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 })
    await page.locator("#free").tap()
    await expect(page.locator("#stage")).toBeFocused()
    await page.locator("#camera").tap()
    await expect(page.locator("#reticle")).toBeHidden()
    const cdp = await page.context().newCDPSession(page)
    const drive = await stick(page, "driveStick", 0, -1)
    const aim = await stick(page, "aimStick", 0.5, 0.5)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drive, aim] })
    await expect(page.locator("#reticle")).toBeVisible()
    await expect(page.locator("#speed")).not.toHaveText("0")
    await expect(page.locator(".stick.active")).toHaveCount(2)
    await page.locator("#pause").click()
    await expect(page.locator("#pauseDialog")).toBeVisible()
    await expect(page.locator(".stick.active")).toHaveCount(0)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await page.locator("#pauseOptions").tap()
    await page.locator("#back").tap()
    await expect(page.locator("#pauseOptions")).toBeFocused()
    await page.locator("#resume").tap()
    await expect(page.locator("#speed")).toHaveText("0")
    await expect(page.locator("#reticle")).toBeHidden()
  })

  test("manual sticks: keep driving while aiming, releasing and tapping Fire", async ({ page }) => {
    await page.locator("#options").tap()
    await page.locator("#tab-survival").tap()
    await page.locator("#ammoLimited").check()
    await page.locator("#autoAim").uncheck()
    await page.locator("#back").tap()
    await start(page)
    const cdp = await page.context().newCDPSession(page)
    const drive = await stick(page, "driveStick", 0, -1)
    const aim = await stick(page, "aimStick", 0.6, -0.4)
    const ammo = await page.evaluate(() => window.run.progress.ammo)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drive, aim] })
    await page.waitForFunction(() => window.car.speed > 0 && window.car.azimuth > 0.2)
    await expect(page.locator("#stage")).toHaveAttribute("data-aiming", "")
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [aim] })
    await expect(page.locator("#aimStick")).not.toHaveClass(/active/)
    const angle = await page.evaluate(() => window.car.azimuth)
    expect(await page.evaluate(() => window.run.progress.ammo)).toBe(ammo)
    const box = await page.locator("#fire").boundingBox()
    if (!box) throw new Error("Missing fire button")
    const fire = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 3 }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [drive, fire] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [fire] })
    await page.waitForFunction((before) => window.run.progress.ammo < before, ammo)
    await expect(page.locator("#driveStick")).toHaveClass(/active/)
    expect(await page.evaluate(() => window.car.azimuth)).toBe(angle)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  })

  test("switching fingers on the drive stick keeps driving", async ({ page }) => {
    await start(page)
    const cdp = await page.context().newCDPSession(page)
    const button = page.locator("#driveStick")
    const first = await stick(page, "driveStick", 0, -1)
    const second = { ...first, y: first.y + 5, id: 2 }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first, second] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [first] })
    expect(await button.evaluate((b) => b.classList.contains("active"))).toBe(true)
    const speed = await page.evaluate(() => window.car.speed)
    await page.waitForFunction((before) => window.car.speed > before, speed)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await expect(button).not.toHaveClass(/active/)
    await expect(page.locator("#speed")).toHaveText("0")
  })

  test("lifting one finger after orbit does not start a new one-finger gesture", async ({
    page,
  }) => {
    await page.locator("#options").tap()
    await page.locator("#tab-survival").tap()
    await page.locator("#autoAim").uncheck()
    await page.locator("#back").tap()
    await start(page)
    const cdp = await page.context().newCDPSession(page)
    const first = { x: 130, y: 200, id: 1 }
    const second = { x: 200, y: 200, id: 2 }
    const angle = await page.evaluate(() => window.car.azimuth)
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first, second] })
    first.x += 30
    second.x += 30
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [first, second] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [second] })
    first.x++
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [first] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    expect(await page.locator("#stage").getAttribute("data-aiming")).toBeNull()
    expect(await page.evaluate(() => window.car.azimuth)).toBe(angle)

    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first] })
    first.x += 30
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [first] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await expect(page.locator("#stage")).toHaveAttribute("data-aiming", "")
  })

  test("a failed load leaves the error and retry controls in view on short screens", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 480 })
    await page.route("**/models/kestrel.glb", (route) => route.abort(), { times: 1 })
    await page.locator("#language").selectOption("ja")
    await page.locator("#free").tap()
    const error = page.locator("#loadError")
    await expect(error).toBeVisible()
    await expect(page.locator("#free")).toBeFocused()
    for (const locale of locales) {
      await page.locator("#language").selectOption(locale)
      for (const height of [480, 360]) {
        await page.setViewportSize({ width: 320, height })
        for (const selector of [
          "#loadError",
          "#start",
          "#overhead",
          "#free",
          "#itasha",
          "#options",
        ]) {
          await expect(page.locator(selector)).toBeInViewport({ ratio: 1 })
        }
      }
    }
    await page.locator("#free").tap()
    await expect(page.locator("#stage")).toBeFocused()
    await expect(error).toBeHidden()
  })

  for (const limited of [false, true]) {
    const mode = limited ? "limited" : "unlimited"
    test(`all locales: ${mode} ammo, boss, warnings, pause, gestures and upgrades in both orientations`, async ({
      page,
    }) => {
      test.slow()
      if (limited) await setAmmoLimit(page, true)
      await checkTouchSurvival(page, limited)
    })
  }

  async function checkTouchSurvival(page: Page, limited: boolean) {
    await page.tap("#options")
    await page.check("#showFps")
    await page.tap("#back")
    await start(page)
    await expect(page.locator("#fps")).toBeVisible()
    const cdp = await page.context().newCDPSession(page)
    const swipe = async (fingers: number) => {
      const points = Array.from({ length: fingers }, (_, i) => ({ x: 162 + i * 50, y: 170 }))
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points })
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: points.map(({ x, y }) => ({ x: x + 40, y })),
      })
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    }
    // Keep the dash warning and empty-ammo state fixed while rotating the viewport.
    await page.evaluate(async (url) => {
      const { enemyAt } = await import(url)
      const { run, car } = window
      run.wave = run.progress.ammoLimited ? 60 : 10
      run.cleared = run.wave - 1
      run.kills = 42
      run.progress.armor = 10
      run.progress.ammo = 0
      const point = { x: 0, z: -8 }
      const boss = run.progress.ammoLimited
        ? enemyAt(point, car, run.wave, run.time, Math.random, "runner", "duality")
        : enemyAt(point, car, run.wave, run.time, Math.random, "brute", "driller")
      boss.abilityAt = run.time
      run.enemies = [boss]
      const step = run.step.bind(run)
      run.step = (_, car, visible) => step(0, car, visible)
    }, "/src/survival/enemies.ts")
    for (const [i, locale] of locales.entries()) {
      await page.locator("#language").selectOption(locale)
      for (const landscape of [false, true]) {
        const width = [390, 320, 375][i]
        const height = [844, 568, 667][i]
        await page.setViewportSize(landscape ? { width: height, height: width } : { width, height })
        await expect(page.locator("#bossName")).toHaveText(
          limited
            ? ["Black and White Cat King", "黒白の猫王", "黑白貓王"][i]
            : ["Iron Giant", "鋼鉄の巨人", "鋼鐵巨人"][i],
        )
        await expect(page.locator("#bossStatus")).toHaveText(
          limited
            ? ["Enhanced · Black Cat · Attack", "強化 · 黒猫・攻撃", "強化版 · 黑貓型態・攻擊"][i]
            : "",
        )
        await expect(page.locator("#warning")).toHaveText(
          ["Incoming charge!", "突進に注意！", "衝撞警告！"][i],
        )
        await expect(page.locator("#armorLow")).toBeVisible()
        await expect(page.locator("#ammoEmpty")).toBeVisible({ visible: limited })
        await expect(page.locator("#kills")).toBeHidden()
        await expect(page.locator("#time")).toBeHidden()
        await expect(page.locator("#fps")).toBeVisible()
        await checkHud(page)
        await checkReadouts(page, true, limited)
        if (locale === "zh-TW") {
          await page.screenshot({
            path: test.info().outputPath(landscape ? "landscape.png" : "portrait.png"),
          })
        }
        await swipe(1)
        await expect(page.locator("#stage")).toHaveAttribute("data-aiming", "")
        await swipe(2)
        await expect(page.locator("#stage")).not.toHaveAttribute("data-aiming")
        await page.locator("#pause").tap()
        await expect(page.locator("#pauseTitle")).toBeFocused()
        await expect(page.locator("#ammoLegend")).toBeVisible({ visible: limited })
        await expect(page.locator("#pauseKills")).toHaveText("42")
        await expect(page.locator("#pauseTime")).toHaveText(/\d+:\d{2}/)
        const options = page.locator("#pauseOptions")
        await expect(options).toBeInViewport({ ratio: 1 })
        await options.tap()
        await expect(page.locator("#back")).toBeInViewport({ ratio: 1 })
        await page.locator("#back").tap()
        await expect(options).toBeFocused()
        await expect(page.locator("#restartRun")).toBeInViewport({ ratio: 1 })
        await page.locator("#restartRun").tap()
        await expect(page.locator("#confirmRestart")).toBeInViewport({ ratio: 1 })
        await page.locator("#cancelRestart").tap()
        await page.locator("#resume").tap()
        await levelUp(page, { limited })
        const grid = page.locator("#choices")
        expect(
          await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length),
        ).toBe(landscape ? 3 : 2)
        await expect(page.locator("#choices [data-stat=speed] .rank")).toContainText("0/5")
        await page.locator("#choices button").first().tap()
        await expect(page.locator("#upgradeDialog")).toBeHidden()
      }
    }
  }
})

test("leaving old results keeps the run another tab saved after game over", async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await expect(page.locator("#resultsDialog")).toBeVisible()
  const other = await page.context().newPage()
  await other.goto("/")
  await observeRun(other)
  await start(other)
  await other.click("#pause")
  await other.click("#backToMenu")
  const saved = await stored(other, survivalSave)
  expect(saved).not.toBeNull()
  await other.close()

  await page.click("#resultsMenu")
  await expect(page.locator("#start")).toBeVisible()
  expect(await stored(page, survivalSave)).toBe(saved)
})

test("resumes a saved wave and pending upgrade after reload, then clears the completed run", async ({
  page,
}) => {
  const key = gameSaveKey("/", "survival")
  await setAmmoLimit(page, true)
  await start(page)
  await page.evaluate(() => {
    const run = window.run
    run.wave = 4
    run.cleared = 3
    run.progress.armor = 71
    run.progress.ammo = 4
    window.car.x = -6
    run.progress.earn(80)
  })
  await expect(page.locator("#upgradeDialog")).toBeVisible()
  const before = await page.evaluate(() => ({
    time: window.run.time,
    offers: [...window.run.progress.choices],
    enemyCount: window.run.enemies.length,
  }))
  await page.reload()
  await observeRun(page)
  await page.locator("#start").click()
  await expect(page.locator("#upgradeDialog")).toBeVisible()
  expect(
    await page.evaluate(() => ({
      wave: window.run.wave,
      cleared: window.run.cleared,
      time: window.run.time,
      offers: window.run.progress.choices,
      ammo: window.run.progress.ammo,
      armor: window.run.progress.armor,
      x: window.car.x,
      enemyCount: window.run.enemies.length,
    })),
  ).toEqual({ ...before, wave: 4, cleared: 3, ammo: 4, armor: 71, x: -6 })

  await page.locator("#choices button").first().click()
  await expect(page.locator("#upgradeDialog")).toBeHidden()
  await page.evaluate(() => {
    window.run.progress.armor = 0
  })
  await expect(page.locator("#resultsDialog")).toBeVisible()
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), key)).toBeNull()

  await page.reload()
  await observeRun(page)
  await start(page)
  await expect(page.locator("#upgradeDialog")).toBeHidden()
})
