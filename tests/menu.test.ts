import { afterEach, expect, test, vi } from "vitest"
import { openGarage } from "../src/itasha/garage"
import { activeDesign } from "../src/itasha/storage"
import { createSession } from "../src/session"
import { prepareSurvival } from "../src/survival/mode"

const createSurvival = vi.hoisted(() => vi.fn())

vi.mock("../src/itasha/garage", () => ({ openGarage: vi.fn() }))
vi.mock("../src/itasha/storage", () => ({ activeDesign: vi.fn(async () => null) }))
vi.mock("../src/session", () => ({ createSession: vi.fn() }))
vi.mock("../src/survival/options", () => ({ setupOptions() {} }))
vi.mock("../src/survival/mode", () => ({
  prepareSurvival: vi.fn(() => ({ create: createSurvival, needsConfirmation: false })),
}))
vi.mock("../src/i18n", () => ({ setupLanguage() {}, translate() {} }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  vi.clearAllMocks()
})

async function openMenu() {
  const menu = { hidden: false }
  const stage = { dataset: { label: "stage", overheadLabel: "overheadStage" }, focus: vi.fn() }
  const left = { dataset: { label: "driveStick", overheadLabel: "moveStick" } }
  const game = { hidden: true, querySelectorAll: () => [stage, left] }
  const free = { disabled: false, onclick: async () => {}, focus: vi.fn() }
  const start = { ...free, focus: vi.fn() }
  const overhead = { ...free, focus: vi.fn() }
  const options = { disabled: false }
  const itasha = { ...free, focus: vi.fn() }
  const back = { onclick() {} }
  const error = { hidden: true, dataset: { i18n: "loadError" } }
  const replace = Object.assign(new EventTarget(), { returnValue: "replace", showModal: vi.fn() })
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
    ["#aimInput", { dataset: {} }],
    ["#fireMouse", { dataset: {} }],
    ["#fireInput", { dataset: {} }],
    ["#overheadAim", { dataset: {} }],
    ["#free", free],
    ["#itasha", itasha],
    ["#start", start],
    ["#overhead", overhead],
    ["#options", options],
    ["#pauseOptions", {}],
    ["#backToMenu", back],
    ["#sound", audio],
    ["#optionsSound", { ...audio }],
    ["#muted", {}],
    ["#loadError", error],
    ["#stage", stage],
    ["#replaceDialog", replace],
  ])
  vi.stubGlobal("window", {})
  vi.stubGlobal("document", { querySelector: (selector: string) => elements.get(selector) })
  await import("../src/index")
  return {
    menu,
    game,
    start,
    overhead,
    options,
    free,
    itasha,
    back,
    error,
    stage,
    left,
    audio,
    replace,
  }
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

test("the garage opens on demand without a session and restores focus", async () => {
  const { itasha, free, game, menu } = await openMenu()
  expect(openGarage).not.toHaveBeenCalled()
  const loading = itasha.onclick()
  expect(free.disabled).toBe(true)
  await free.onclick()
  await loading
  expect(openGarage).toHaveBeenCalledOnce()
  expect(createSession).not.toHaveBeenCalled()
  expect(menu.hidden && game.hidden).toBe(true)
  vi.mocked(openGarage).mock.calls[0][0]()
  expect(menu.hidden).toBe(false)
  expect(itasha.focus).toHaveBeenCalledOnce()
})

test("one click starts survival; mode changes reuse the scene without concurrent loads", async () => {
  const session = { start: vi.fn(), stop: vi.fn() }
  vi.mocked(createSession).mockResolvedValue(session)
  const { start, options, free, back, stage } = await openMenu()
  const loading = start.onclick()
  expect(free.disabled && options.disabled && start.disabled).toBe(true)
  await free.onclick()
  await loading
  expect(session.start).toHaveBeenCalledExactlyOnceWith(createSurvival, null, false)
  expect(stage.focus).toHaveBeenCalledOnce()
  back.onclick()
  expect(start.focus).toHaveBeenCalledOnce()
  const design = { color: "#abcdef", panels: {} } as Awaited<ReturnType<typeof activeDesign>>
  vi.mocked(activeDesign).mockResolvedValueOnce(design)
  await free.onclick()
  expect(session.start).toHaveBeenLastCalledWith(undefined, design, false)
  back.onclick()
  await start.onclick()
  expect(session.start).toHaveBeenLastCalledWith(createSurvival, null, false)
  expect(createSession).toHaveBeenCalledOnce()
  expect(session.stop).toHaveBeenCalledTimes(2)
})

test("overhead survival uses the active design and restores labels and focus on mode changes", async () => {
  const session = { start: vi.fn(), stop: vi.fn() }
  vi.mocked(createSession).mockResolvedValue(session)
  const design = { color: "#abcdef", panels: {} } as Awaited<ReturnType<typeof activeDesign>>
  vi.mocked(activeDesign).mockResolvedValueOnce(design)
  const { overhead, start, free, back, stage, left } = await openMenu()
  const loading = overhead.onclick()
  expect(overhead.disabled && start.disabled && free.disabled).toBe(true)
  await start.onclick()
  await loading
  expect(session.start).toHaveBeenCalledExactlyOnceWith(createSurvival, design, true)
  expect(stage.focus).toHaveBeenCalledOnce()
  expect(stage.dataset.label).toBe("overheadStage")
  expect(left.dataset.label).toBe("moveStick")
  back.onclick()
  expect(overhead.focus).toHaveBeenCalledOnce()
  await start.onclick()
  expect(session.start).toHaveBeenLastCalledWith(createSurvival, null, false)
  expect(stage.dataset.label).toBe("stage")
  expect(left.dataset.label).toBe("driveStick")
  expect(createSession).toHaveBeenCalledOnce()
})

test("a mismatched test run requires a fresh confirmation before starting the session", async () => {
  const session = { start: vi.fn(), stop: vi.fn() }
  vi.mocked(createSession).mockResolvedValue(session)
  const { start, replace, menu, game } = await openMenu()
  for (const result of ["cancel", "replace"]) {
    vi.mocked(prepareSurvival).mockReturnValueOnce({
      create: createSurvival,
      needsConfirmation: true,
    })
    const request = start.onclick()
    await vi.waitFor(() => expect(replace.showModal).toHaveBeenCalledOnce())
    expect(replace.returnValue).toBe("cancel")
    expect(createSession).not.toHaveBeenCalled()
    expect(session.start).not.toHaveBeenCalled()
    replace.returnValue = result
    replace.dispatchEvent(new Event("close"))
    await request
    if (result === "cancel") {
      expect(start.focus).toHaveBeenCalledOnce()
      expect(menu.hidden).toBe(false)
      expect(game.hidden).toBe(true)
    }
    replace.showModal.mockClear()
  }
  expect(session.start).toHaveBeenCalledExactlyOnceWith(createSurvival, null, false)
})

test("a failed map conversion keeps the menu open and distinguishes a preserved save from a load error", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const { free, game, menu, error } = await openMenu()
  const { MapMigrationError } = await import("../src/save-key")
  vi.mocked(createSession)
    .mockRejectedValueOnce(new MapMigrationError())
    .mockRejectedValueOnce(new Error("offline"))
  await free.onclick()
  expect(error.dataset.i18n).toBe("migrationError")
  expect(error.hidden).toBe(false)
  expect(menu.hidden).toBe(false)
  expect(game.hidden).toBe(true)
  await free.onclick()
  expect(error.dataset.i18n).toBe("loadError")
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
