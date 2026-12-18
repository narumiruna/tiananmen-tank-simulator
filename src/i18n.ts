import { get } from "./dom"
import en from "./locales/en.json"
import ja from "./locales/ja.json"
import zhTW from "./locales/zh-TW.json"

const catalogs = { en, ja, "zh-TW": zhTW }
type Locale = keyof typeof catalogs
type Message = keyof typeof en.messages
type Notice = "contextLost" | "pointerLockError"
const locales = Object.keys(catalogs) as Locale[]
const storageKey = "tiananmen-tank-simulator.language"
export let messages = en.messages
export let compassLabels = en.compass

export function resolveLocale(saved: string | null, languages: readonly string[]): Locale {
  const selected = locales.find((locale) => locale === saved)
  if (selected) return selected
  for (const language of languages) {
    const base = language.toLowerCase().split("-")[0]
    const match = locales.find((locale) => locale.split("-")[0] === base)
    if (match) return match
  }
  return "en"
}

export function withFallback(translations: Partial<typeof en.messages>) {
  return { ...en.messages, ...translations }
}

export function showNotice(key: Notice) {
  const notice = get("#notice")
  notice.dataset.i18n = key
  notice.textContent = messages[key]
}

export function clearNotice(key: Notice) {
  const notice = get("#notice")
  if (notice.dataset.i18n !== key) return
  delete notice.dataset.i18n
  notice.textContent = ""
}

function applyLocale(locale: Locale) {
  const catalog = catalogs[locale]
  messages = withFallback(catalog.messages)
  compassLabels = catalog.compass
  document.documentElement.lang = locale
  translate(document)
}

export function translate(root: ParentNode) {
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    element.textContent = messages[element.dataset.i18n as Message]
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-label]")) {
    const label = messages[element.dataset.label as Message]
    element.setAttribute("aria-label", label)
    if (element.matches("nav button, nav select, .optionHeader button, .optionHeader select")) {
      const shortcut = element.getAttribute("aria-keyshortcuts")
      element.title = shortcut ? `${label} (${shortcut})` : label
    }
  }
}

export function setupLanguage(onChange: () => void) {
  const selectors = document.querySelectorAll<HTMLSelectElement>(
    "#language, #optionsLanguage, #sharedLanguage",
  )
  let saved = null
  try {
    saved = localStorage.getItem(storageKey)
  } catch {
    // Browser privacy settings can block storage access.
  }
  const initial = resolveLocale(saved, navigator.languages)
  function change(locale: Locale) {
    for (const select of selectors) select.value = locale
    applyLocale(locale)
    onChange()
  }
  for (const select of selectors) {
    for (const locale of locales) {
      const option = new Option(catalogs[locale].name, locale)
      option.lang = locale
      select.add(option)
    }
    select.value = initial
    select.onchange = () => {
      const locale = select.value as Locale
      change(locale)
      if (select.id === "language" && !select.matches(":focus-visible")) select.blur()
      try {
        localStorage.setItem(storageKey, locale)
      } catch {
        // Keep the selection for this page even if it cannot be saved.
      }
    }
  }
  applyLocale(initial)
  return () => {
    change(resolveLocale(null, navigator.languages))
    try {
      localStorage.removeItem(storageKey)
    } catch {
      // Revert to the browser language for this page.
    }
  }
}
