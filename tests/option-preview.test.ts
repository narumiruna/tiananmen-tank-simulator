import { afterEach, expect, test, vi } from "vitest"
import { setupPreview } from "../src/option-preview"
import { defaults, preferences } from "../src/preferences"

afterEach(() => {
  Object.assign(preferences, structuredClone(defaults))
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function range() {
  vi.useFakeTimers()
  const dialog = new EventTarget()
  const details = {} as HTMLDetailsElement
  const before = {} as HTMLInputElement
  const after = {} as HTMLInputElement
  const fire = { setPointerCapture: vi.fn() } as unknown as HTMLButtonElement
  const aim = { clientWidth: 100, clientHeight: 100 } as HTMLInputElement
  const mark = { style: {}, classList: { toggle: vi.fn() } }
  const impact = { style: {}, hidden: true }
  const counter = { textContent: "" }
  const fps = { hidden: true }
  const scene = {
    dataset: {},
    toggleAttribute: vi.fn(),
    querySelector: () => ({ querySelector: () => ({}) }),
  }
  const elements = new Map<string, object>([
    ["#optionsDialog", dialog],
    ["#effectPreview", details],
    ["#aimScene", scene],
    ["#practiceAim", aim],
    ["#previewMark", mark],
    ["#previewStatus", {}],
    ["#previewImpact", impact],
    ["#previewBefore", before],
    ["#previewAfter", after],
    ["#previewFire", fire],
    ["#previewShots", counter],
    ["#previewFps", fps],
  ])
  vi.stubGlobal("matchMedia", () => ({ matches: false }))
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), { querySelector: (id: string) => elements.get(id) }),
  )
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), { setTimeout, clearTimeout, setInterval, clearInterval }),
  )
  const preview = setupPreview()
  preview.open()
  preview.update("survival")
  const pointer = { button: 0, pointerId: 1 } as PointerEvent
  function compare() {
    after.checked = false
    before.onchange?.(new Event("change"))
  }
  return {
    preview,
    compare,
    scene,
    aim,
    mark,
    fps,
    fire,
    pointer,
    impact,
    counter,
    details,
    dialog,
  }
}

test("Before uses the same mouse position with the mode and shared settings from opening", () => {
  preferences.shared.effectQuality = "low"
  const { preview, compare, scene, aim, mark, fps } = range()
  Object.assign(preferences.shared, { effectQuality: "high", showFps: true })
  Object.assign(preferences.survival, {
    invertMouseY: true,
    mouseSensitivity: 200,
    screenShake: false,
  })
  preview.update("shared")
  preview.update("survival")
  aim.onpointermove?.({ pointerType: "mouse", offsetX: 60, offsetY: 40 } as PointerEvent)
  expect(mark.style).toEqual({ left: "70%", top: "72%" })
  expect(scene.dataset).toEqual({ quality: "high" })
  expect(scene.toggleAttribute).toHaveBeenLastCalledWith("data-shake", false)
  expect(fps.hidden).toBe(false)
  compare()
  expect(mark.style).toEqual({ left: "60%", top: "42%" })
  expect(scene.dataset).toEqual({ quality: "low" })
  expect(scene.toggleAttribute).toHaveBeenLastCalledWith("data-shake", true)
  expect(fps.hidden).toBe(true)
  expect(preferences.shared.effectQuality).toBe("high")
  preview.open()
  preview.update("shared")
  compare()
  expect(scene.dataset).toEqual({ quality: "high" })
})

test("a single press flashes once; comparing the previous hold setting repeats until capture loss", () => {
  const { preview, compare, fire, pointer, counter, impact } = range()
  preferences.survival.holdToFire = false
  preview.update("survival")
  fire.onpointerdown?.(pointer)
  expect(impact.hidden).toBe(false)
  vi.advanceTimersByTime(1000)
  expect(impact.hidden).toBe(true)
  expect(counter.textContent).toBe("1")
  fire.onpointerup?.(pointer)
  compare()
  fire.onpointerdown?.(pointer)
  vi.advanceTimersByTime(500)
  expect(counter.textContent).toBe("3")
  fire.onlostpointercapture?.(pointer)
  vi.advanceTimersByTime(1000)
  expect(counter.textContent).toBe("3")
})

test.each(["blur", "close", "collapse", "tab"])("%s interrupts held keyboard fire", (action) => {
  const { preview, fire, dialog, details, counter } = range()
  fire.onkeydown?.({ key: " ", preventDefault() {} } as KeyboardEvent)
  vi.advanceTimersByTime(500)
  expect(counter.textContent).toBe("2")
  if (action === "blur") window.dispatchEvent(new Event("blur"))
  if (action === "close") dialog.dispatchEvent(new Event("close"))
  if (action === "collapse") {
    details.open = false
    details.ontoggle?.(new Event("toggle") as ToggleEvent)
  }
  if (action === "tab") preview.update("overhead")
  vi.advanceTimersByTime(1000)
  expect(counter.textContent).toBe(action === "tab" ? "0" : "2")
})
