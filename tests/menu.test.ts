import { afterEach, expect, test, vi } from "vitest"
import { createFreeMode } from "../src/free-mode"

vi.mock("../src/free-mode", () => ({ createFreeMode: vi.fn() }))
vi.mock("../src/i18n", () => ({ setupLanguage() {} }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  vi.clearAllMocks()
})

async function openMenu() {
  const menu = { hidden: false }
  const game = { hidden: true }
  const free = { disabled: false, onclick: async () => {}, focus: vi.fn() }
  const back = { onclick() {} }
  const error = { hidden: true }
  const stage = { focus: vi.fn() }
  const elements = new Map<string, object>([
    ["#menu", menu],
    ["#game", game],
    ["#free", free],
    ["#backToMenu", back],
    ["#sound", {}],
    ["#loadError", error],
    ["#stage", stage],
  ])
  vi.stubGlobal("window", {})
  vi.stubGlobal("document", { querySelector: (selector: string) => elements.get(selector) })
  await import("../src/index")
  return { menu, game, free, back, error, stage }
}

test("Free Mode loads once on demand, stops on return and starts again without a second scene", async () => {
  const session = { start: vi.fn(), stop: vi.fn() }
  vi.mocked(createFreeMode).mockResolvedValue(session)
  const { menu, game, free, back, stage } = await openMenu()
  expect(createFreeMode).not.toHaveBeenCalled()
  const loading = free.onclick()
  expect(free.disabled).toBe(true)
  await free.onclick()
  await loading
  expect(session.start).toHaveBeenCalledOnce()
  expect(game.hidden).toBe(false)
  expect(menu.hidden).toBe(true)
  expect(stage.focus).toHaveBeenCalledOnce()

  back.onclick()
  expect(session.stop).toHaveBeenCalledOnce()
  expect(game.hidden).toBe(true)
  expect(menu.hidden).toBe(false)
  expect(free.focus).toHaveBeenCalledOnce()
  await free.onclick()
  expect(createFreeMode).toHaveBeenCalledOnce()
  expect(session.start).toHaveBeenCalledTimes(2)
})

test("a failed load keeps the menu usable and permits a retry", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const start = vi.fn()
  vi.mocked(createFreeMode).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
    start,
    stop: vi.fn(),
  })
  const { free, game, menu, error } = await openMenu()
  await free.onclick()
  expect(error.hidden).toBe(false)
  expect(menu.hidden).toBe(false)
  expect(game.hidden).toBe(true)
  expect(free.disabled).toBe(false)
  await free.onclick()
  expect(error.hidden).toBe(true)
  expect(start).toHaveBeenCalledOnce()
})
