import { afterEach, expect, test, vi } from "vitest"
import { Simulation } from "../src/game"
import { controls } from "../src/input"
import { Engine } from "../src/sound"

afterEach(() => {
  vi.unstubAllGlobals()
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
