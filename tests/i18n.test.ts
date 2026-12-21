import { readFile } from "node:fs/promises"
import { expect, test, vi } from "vitest"
import { clearNotice, resolveLocale, showNotice, withFallback } from "../src/i18n"
import en from "../src/locales/en.json"
import ja from "../src/locales/ja.json"
import zhTW from "../src/locales/zh-TW.json"

test("a supported saved choice overrides the browser's preferences", () => {
  expect(resolveLocale("zh-TW", ["en-US", "ja-JP"])).toBe("zh-TW")
  expect(resolveLocale("en", ["ja-JP"])).toBe("en")
})

test("use the first supported browser language when a saved choice is missing or invalid", () => {
  expect(resolveLocale(null, ["fr", "ja-JP", "en-US"])).toBe("ja")
  expect(resolveLocale("invalid", ["zh-Hant-TW", "ja"])).toBe("zh-TW")
  expect(resolveLocale(null, ["en-GB", "ja"])).toBe("en")
  expect(resolveLocale(null, ["fr-FR"])).toBe("en")
  expect(resolveLocale(null, [])).toBe("en")
})

test("missing messages fall back to English without replacing translated messages", () => {
  const messages = withFallback({ sound: ja.messages.sound })
  expect(messages.sound).toBe(ja.messages.sound)
  expect(messages.pause).toBe(en.messages.pause)
})

test("expiring a temporary notice does not clear a newer status", () => {
  const notice = { dataset: {}, textContent: "" }
  vi.stubGlobal("document", { querySelector: () => notice })
  try {
    showNotice("pointerLockError")
    showNotice("contextLost")
    clearNotice("pointerLockError")
    expect(notice.textContent).toBe(en.messages.contextLost)
    clearNotice("contextLost")
    expect(notice.textContent).toBe("")
    expect(notice.dataset).not.toHaveProperty("i18n")
  } finally {
    vi.unstubAllGlobals()
  }
})

test("each locale preserves the numeric placeholders in survival rules and countdowns", () => {
  for (const { messages } of [en, ja, zhTW]) {
    for (const key of ["major", "medium", "freeUpgrades", "nextWave", "bookSeconds"] as const) {
      expect(messages[key].match(/\{[^}]+\}/g)).toEqual(["{n}"])
    }
  }
})

test("each pause menu explains how to throw the book in both camera modes", () => {
  for (const [messages, action] of [
    [en.messages, "Right-click"],
    [ja.messages, "右クリック"],
    [zhTW.messages, "右鍵"],
  ] as const) {
    expect(messages.bookInput).toContain(action)
    expect(messages.overheadBookInput).toContain(action)
    expect(messages.throwBook).toContain(messages.bookName)
  }
})

test("localized overhead views show the angle players select", () => {
  for (const { messages } of [en, ja, zhTW]) {
    for (const angle of [60, 90, 45] as const) {
      expect(messages[`angle${angle}`]).toContain(`${angle}°`)
    }
  }
})

test("all catalogs cover the UI and provide native language names and eight compass points", async () => {
  expect([en.name, ja.name, zhTW.name]).toEqual(["English", "日本語", "正體中文"])
  const html =
    (await readFile("index.html", "utf8")) +
    (await readFile("src/itasha/studio.html", "utf8")) +
    (await readFile("src/itasha/garage.html", "utf8"))
  for (const [, key] of html.matchAll(/data-(?:i18n|label|overhead-label)="([^"]+)"/g)) {
    expect(en.messages).toHaveProperty(key)
  }
  for (const catalog of [en, ja, zhTW]) {
    expect(Object.keys(catalog.messages).sort()).toEqual(Object.keys(en.messages).sort())
    expect(catalog.compass).toHaveLength(8)
    for (const value of [...catalog.compass, ...Object.values(catalog.messages)]) {
      expect(value.trim()).not.toBe("")
    }
  }
})
