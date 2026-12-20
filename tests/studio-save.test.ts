import { afterEach, expect, test, vi } from "vitest"
import { setupLibrary } from "../src/itasha/library"

afterEach(() => {
  vi.unstubAllGlobals()
})

test.each(["#openSave", "#saveDialog"])("%s blocks Enter repeats outside IME input", (id) => {
  const target = new EventTarget()
  vi.stubGlobal("document", {
    createElement: () => ({}),
    querySelector: (selector: string) => (selector === id ? target : new EventTarget()),
  })
  setupLibrary({} as HTMLElement, vi.fn(), vi.fn(), vi.fn())

  function prevented(key: string, repeat: boolean, isComposing = false) {
    const event = new Event("keydown", { cancelable: true })
    target.dispatchEvent(Object.assign(event, { key, repeat, isComposing }))
    return event.defaultPrevented
  }
  expect(prevented("Enter", true)).toBe(true)
  expect(prevented("Enter", false)).toBe(false)
  expect(prevented("Enter", true, true)).toBe(false)
  for (const key of ["Escape", " ", "Tab", "ArrowLeft", "Backspace", "a"]) {
    expect(prevented(key, true)).toBe(false)
  }
})
