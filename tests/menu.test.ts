import { afterEach, expect, test, vi } from "vitest"
import { createSession } from "../src/session"
import { createSurvival } from "../src/survival/mode"

vi.mock("../src/session", () => ({ createSession: vi.fn() }))
vi.mock("../src/survival/options", () => ({ setupOptions() {} }))
vi.mock("../src/survival/mode", () => ({ createSurvival: vi.fn() }))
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
  const start = { ...free, focus: vi.fn() }
  const options = { disabled: false }
  const back = { onclick() {} }
  const error = { hidden: true }
  const stage = { focus: vi.fn() }
  const audio = {
    pressed: "true",
    onclick() {},
    setAttribute(name: string, value: string) {
      if (name === "aria-pressed") this.pressed = value
    },
  }
  const elements = new Map<string, object>([
    ["#menu", menu],
    ["#game", game],
    ["#free", free],
    ["#start", start],
    ["#options", options],
    ["#backToMenu", back],
    ["#sound", audio],
    ["#loadError", error],
    ["#stage", stage],
  ])
  vi.stubGlobal("window", {})
  vi.stubGlobal("document", { querySelector: (selector: string) => elements.get(selector) })
  await import("../src/index")
  return { menu, game, start, options, free, back, error, stage, audio }
}

test("the menu restores only explicit mute and removes it when sound is enabled", async () => {
  const data = new Map([["tiananmen-tank-simulator.muted", "invalid"]])
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  })
  const { audio } = await openMenu()
  expect(audio.pressed).toBe("true")
  expect([...data.values()]).toEqual(["invalid"])
  audio.onclick()
  expect(audio.pressed).toBe("false")
  vi.resetModules()
  const next = await openMenu()
  expect(next.audio.pressed).toBe("false")
  vi.mocked(createSession).mockResolvedValue({ start: vi.fn(), stop: vi.fn() })
  await next.free.onclick()
  const [engine] = vi.mocked(createSession).mock.calls[0]
  expect(engine.enabled).toBe(false)
  next.audio.onclick()
  expect(engine.enabled).toBe(true)
  expect(next.audio.pressed).toBe("true")
  expect(data.size).toBe(0)
})

test("mute and unmute still work when storage is unavailable", async () => {
  function denied() {
    throw new DOMException("Storage denied", "SecurityError")
  }
  vi.stubGlobal("localStorage", { getItem: denied, setItem: denied, removeItem: denied })
  const { audio } = await openMenu()
  expect(audio.pressed).toBe("true")
  audio.onclick()
  expect(audio.pressed).toBe("false")
  audio.onclick()
  expect(audio.pressed).toBe("true")
})

test("Free Mode loads once on demand, stops on return and starts again without a second scene", async () => {
  const session = { start: vi.fn(), stop: vi.fn() }
  vi.mocked(createSession).mockResolvedValue(session)
  const { menu, game, free, back, stage } = await openMenu()
  expect(createSession).not.toHaveBeenCalled()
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
  expect(createSession).toHaveBeenCalledOnce()
  expect(session.start).toHaveBeenCalledTimes(2)
})

test("one click starts survival; mode changes reuse the scene without concurrent loads", async () => {
  const session = { start: vi.fn(), stop: vi.fn() }
  vi.mocked(createSession).mockResolvedValue(session)
  const { start, options, free, back, stage } = await openMenu()
  const loading = start.onclick()
  expect(free.disabled && options.disabled && start.disabled).toBe(true)
  await free.onclick()
  await loading
  expect(session.start).toHaveBeenCalledExactlyOnceWith(createSurvival)
  expect(stage.focus).toHaveBeenCalledOnce()
  back.onclick()
  expect(start.focus).toHaveBeenCalledOnce()
  await free.onclick()
  expect(session.start).toHaveBeenLastCalledWith(undefined)
  back.onclick()
  await start.onclick()
  expect(session.start).toHaveBeenLastCalledWith(createSurvival)
  expect(createSession).toHaveBeenCalledOnce()
  expect(session.stop).toHaveBeenCalledTimes(2)
})

test("a failed load keeps the menu usable and permits a retry", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const start = vi.fn()
  vi.mocked(createSession).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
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
