import { expect, type Page, test } from "@playwright/test"
import { driveSaveKey } from "../src/drive-save"
import { flagZ, type Simulation, startHeading, startZ } from "../src/game"

const key = driveSaveKey("/")
type DriveWindow = Window & { driveCar?: Simulation }

async function observeDrive(page: Page) {
  // Observe Vite's real simulation without exposing a debug API in production.
  await page.evaluate(async (url) => {
    const { Simulation } = await import(url)
    const step = Simulation.prototype.step
    Simulation.prototype.step = function (
      this: Simulation,
      ...args: Parameters<Simulation["step"]>
    ) {
      ;(window as DriveWindow).driveCar = this
      return step.apply(this, args)
    }
  }, "/src/game.ts")
}

async function freeDrive(page: Page) {
  await page.locator("#free").click()
  await expect(page.locator("#stage")).toBeFocused()
  await page.waitForFunction(() => !!(window as DriveWindow).driveCar)
}

function pose(page: Page) {
  return page.evaluate(() => {
    const { x, z, heading } = (window as DriveWindow).driveCar as Simulation
    return { x, z, heading }
  })
}

function saved(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), key)
}

for (const [index, distance] of [14, 20].entries()) {
  test(`resuming ${distance} units from the start restores the crushed ${index ? "cone" : "crate"}`, async ({
    page,
  }) => {
    await page.goto("/")
    await observeDrive(page)
    const parked = {
      x: distance * Math.sin(startHeading),
      z: startZ - distance * Math.cos(startHeading),
      heading: startHeading,
    }
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [key, JSON.stringify(parked)],
    )
    await freeDrive(page)
    expect(await pose(page)).toEqual(parked)
    const crushed = () =>
      page.evaluate(() => {
        const car = (window as DriveWindow).driveCar as Simulation
        return car.props.flatMap((prop, i) => (prop.crushed ? [i] : []))
      })
    expect(await crushed()).toEqual([index])
    await page.keyboard.press("r")
    await expect.poll(crushed).toEqual([])
  })
}

test("driving into camp topples the banner and collapses the tents, then reset restores them", async ({
  page,
}) => {
  await page.goto("/")
  await observeDrive(page)
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [key, JSON.stringify({ x: -11.65, z: 16, heading: 0 })],
  )
  await freeDrive(page)
  const flattened = () =>
    page.evaluate(() =>
      (window as DriveWindow).driveCar?.props.filter((p) => p.crushed).map((p) => p.kind),
    )
  expect(await flattened()).toEqual([])
  await page.keyboard.down("w")
  await expect.poll(flattened).toEqual(expect.arrayContaining(["banner", "tent"]))
  await page.keyboard.up("w")
  await page.keyboard.press("r")
  await expect.poll(flattened).toEqual([])
})

test("an off-centre push turns the articulated bus, then reset restores its pose", async ({
  page,
}) => {
  await page.goto("/")
  await observeDrive(page)
  await page.evaluate(
    ([slot, value]) => localStorage.setItem(slot, value),
    [key, JSON.stringify({ x: -12.2, z: -7, heading: 0 })],
  )
  await freeDrive(page)
  const bus = () =>
    page.evaluate(() =>
      (window as DriveWindow).driveCar?.props.find((p) => p.kind === "articulated"),
    )
  const rest = await bus()
  expect(rest?.dent).toBeUndefined()
  await page.keyboard.down("w")
  await expect.poll(async () => (await bus())?.z).toBeLessThan(-17.5)
  await page.keyboard.up("w")
  const struck = await bus()
  expect(struck?.dent?.depth).toBeGreaterThan(0)
  expect(struck?.angle).toBeGreaterThan(0.23)
  await page.keyboard.press("r")
  await expect.poll(bus).toEqual(rest)
})

test("migrates the old bridge stop once and resumes on a distant street", async ({ page }) => {
  const oldKey = "tiananmen-tank-simulator.drive.v1:/"
  const old = JSON.stringify({ x: 13, z: -88.75, heading: 0.1 })
  await page.goto("/")
  await observeDrive(page)
  await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [oldKey, old])
  await freeDrive(page)
  const bridge = { x: 13, z: -99.25, heading: 0.1 }
  expect(await pose(page)).toEqual(bridge)
  expect(await saved(page)).toEqual(bridge)
  const street = { x: 1754, z: -41, heading: Math.PI / 2 }
  await page.evaluate((street) => {
    Object.assign((window as DriveWindow).driveCar as Simulation, street)
  }, street)
  await page.keyboard.press("Escape")
  await page.locator("#backToMenu").click()
  expect(await saved(page)).toEqual(street)
  await page.reload()
  await observeDrive(page)
  await freeDrive(page)
  expect(await pose(page)).toEqual(street)
  expect(await page.evaluate((key) => localStorage.getItem(key), oldKey)).toBe(old)
})

test("a cannon hit knocks down the central pole again after R", async ({ page }) => {
  await page.goto("/")
  await observeDrive(page)
  await freeDrive(page)
  const fallen = () =>
    page.evaluate(() => (window as DriveWindow).driveCar?.flagFallAngle !== undefined)
  for (let i = 0; i < 2; i++) {
    // The initial camera looks due north. Put the pole in the center of the reticle.
    await page.evaluate((z) => {
      const car = (window as DriveWindow).driveCar as Simulation
      car.z = z
    }, flagZ + 10)
    expect(await fallen()).toBe(false)
    await page.keyboard.press("Enter")
    await expect.poll(fallen).toBe(true)
    await page.keyboard.press("r")
    await expect.poll(fallen).toBe(false)
  }
})

test("free drive remembers position and heading across the menu and reload, and saves reset", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto("/")
  await observeDrive(page)
  await freeDrive(page)
  const start = { x: 0, z: startZ, heading: startHeading }
  expect(await pose(page)).toEqual(start)

  await page.keyboard.down("w")
  await page.keyboard.down("d")
  await expect.poll(async () => (await pose(page)).x).toBeGreaterThan(1)
  await page.keyboard.up("w")
  await page.keyboard.up("d")
  // Pause stops simulation ticks, so we can compare exact coordinates.
  await page.keyboard.press("Escape")
  const parked = await pose(page)
  expect(parked.heading).not.toBe(startHeading)
  await page.locator("#pauseOptions").press("Enter")
  await expect(page.locator("#tab-free")).toBeFocused()
  const slider = page.locator("#mouseSensitivity")
  await slider.press("End")
  await expect(slider).toHaveValue("200")
  await page.locator("#tab-survival").click()
  await expect(slider).toHaveValue("100")
  await page.keyboard.press("Escape")
  await expect(page.locator("#pauseOptions")).toBeFocused()
  expect(await pose(page)).toEqual(parked)
  await page.locator("#backToMenu").click()
  expect(await saved(page)).toEqual(parked)
  await freeDrive(page)
  expect(await pose(page)).toEqual(parked)

  // Ensure the reload itself flushes the pose, not a stale periodic write.
  await page.evaluate((key) => localStorage.removeItem(key), key)
  // Change the pose to make it dirty without waiting for the periodic tick.
  await page.evaluate(() => {
    const car = (window as DriveWindow).driveCar as Simulation
    car.heading += 0.03
  })
  const finalPose = await pose(page)
  await page.reload()
  await observeDrive(page)
  await freeDrive(page)
  expect(await pose(page)).toEqual(finalPose)
  await page.keyboard.press("r")
  expect(await saved(page)).toEqual(start)
  await page.reload()
  await observeDrive(page)
  await freeDrive(page)
  expect(await pose(page)).toEqual(start)
  expect(errors).toEqual([])
})
