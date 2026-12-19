import { get } from "./dom"
import { followsBrowserLanguage, messages as m, resolveLocale } from "./i18n"
import { defaults, type OptionTab, preferences } from "./preferences"

type Setting = { [Tab in OptionTab]: keyof (typeof defaults)[Tab] }[OptionTab]
type Value = string | number | boolean

function display(value: Value) {
  if (typeof value === "boolean") return value ? m.optionOn : m.optionOff
  if (typeof value === "number") return `${value}%`
  if (value === "all") return m.allEnemies
  if (value === "boss") return m.bossOnly
  if (value === "off") return m.off
  if (value === "low") return m.qualityLow
  if (value === "medium") return m.qualityMedium
  if (value === "high") return m.qualityHigh
  return value
}

export function confirmReset(tab: OptionTab, reset: () => void) {
  const dialog = get<HTMLDialogElement>("#resetOptions")
  const title = tab === "shared" ? m.sharedOptions : m[`${tab}Mode`]
  get("#resetHeading").textContent = m.resetHeading.replace("{name}", title)
  const list = get("#resetChanges")
  list.replaceChildren()
  function row(name: string, current: string, target: string) {
    if (current === target) return
    const term = document.createElement("dt")
    const change = document.createElement("dd")
    term.textContent = name
    change.textContent = `${current} → ${target}`
    list.append(term, change)
  }
  const current: Record<string, Value> = preferences[tab]
  const target: Record<string, Value> = defaults[tab]
  for (const key of Object.keys(target) as Setting[]) {
    const label = key === "numbers" ? m.damageNumbers : key === "bars" ? m.healthBars : m[key]
    const format = (value: Value) => (key === "overheadAngle" ? `${value}°` : display(value))
    row(label, format(current[key]), format(target[key]))
  }
  if (tab === "shared") {
    const language = get<HTMLSelectElement>("#sharedLanguage")
    const browser = resolveLocale(null, navigator.languages)
    const option = Array.from(language.options).find((item) => item.value === browser)
    if (option && !followsBrowserLanguage)
      row(m.language, language.selectedOptions[0].text, `${option.text} (${m.browserDefault})`)
    row(m.mute, display(get<HTMLInputElement>("#muted").checked), m.optionOff)
  }
  const unchanged = !list.childElementCount
  list.hidden = unchanged
  get("#noChanges").hidden = !unchanged
  get<HTMLButtonElement>("#confirmReset").disabled = unchanged
  dialog.returnValue = ""
  dialog.onclose = () => {
    if (dialog.returnValue === "reset") reset()
  }
  dialog.showModal()
  get("#resetDetails").scrollTop = 0
}
