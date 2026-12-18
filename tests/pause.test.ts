import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { controls } from "../src/input"
import { Engine } from "../src/sound"

afterEach(() => {
  vi.unstubAllGlobals()
})

test.each(["menu", "pause"])("Escape belongs to the dialog above %s, not the game", (opener) => {
  const pause = Object.assign(new EventTarget(), { open: opener === "pause" })
  const game = Object.assign(new EventTarget(), { hidden: opener === "menu" })
  vi.stubGlobal("window", new EventTarget())
  vi.stubGlobal("document", {
    addEventListener() {},
    querySelector(selector: string) {
      if (selector === "#pauseDialog") return pause
      if (selector === "#game") return game
      return new EventTarget()
    },
  })
  controls(new EventTarget() as HTMLCanvasElement, new Simulation(), new Engine(), () => {})
  const event = new Event("keydown", { bubbles: true, cancelable: true })
  window.dispatchEvent(Object.assign(event, { key: "Escape", code: "Escape" }))
  expect(event.defaultPrevented).toBe(false)
})

test("only repeated Escape keydowns lose their default action in the pause dialog", () => {
  const pause = new EventTarget()
  vi.stubGlobal("window", new EventTarget())
  vi.stubGlobal("document", {
    addEventListener() {},
    querySelector: (selector: string) => (selector === "#pauseDialog" ? pause : new EventTarget()),
    querySelectorAll: () => [],
  })
  controls(new EventTarget() as HTMLCanvasElement, new Simulation(), new Engine(), () => {})

  function prevented(key: string, repeat: boolean) {
    const event = new Event("keydown", { bubbles: true, cancelable: true })
    pause.dispatchEvent(Object.assign(event, { key, repeat }))
    return event.defaultPrevented
  }
  expect(prevented("Escape", true)).toBe(true)
  expect(prevented("Escape", false)).toBe(false)
  expect(prevented("Tab", true)).toBe(false)
  expect(prevented("ArrowDown", true)).toBe(false)
})
