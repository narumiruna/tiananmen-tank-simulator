import { get } from "../dom"
import { messages as m } from "../i18n"
import { openDeveloper, readDeveloper, saveDeveloper } from "./developer"
import { isAmmoField, rules, statKeys, type Tuning } from "./rules"

export let developerSettings: Tuning | undefined

export type OverheadAngle = 60 | 90 | 45

type Preferences = {
  numbers: "off" | "all" | "boss"
  bars: boolean
  autoAim: boolean
  ammoLimited: boolean
  mouseSensitivity: number
  overheadAngle: OverheadAngle
  best: number
  overheadBest: number
}

const prefix = "tiananmen-tank-simulator.survival."

function read(key: keyof Preferences) {
  try {
    return localStorage.getItem(prefix + key)
  } catch {
    return null
  }
}

function set<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  preferences[key] = value
  try {
    localStorage.setItem(prefix + key, String(value))
  } catch {
    // Private browsing may allow only in-memory changes.
  }
}

function parseAutoAim(raw: string | null) {
  if (raw === "true" || raw === "false") return raw === "true"
  return globalThis.matchMedia?.("(pointer: coarse)").matches ?? false
}

function parseSensitivity(raw: string | null) {
  const percent = Number(raw)
  return percent >= 25 && percent <= 200 && percent % 5 === 0 ? percent : 100
}

function parseAngle(value: string | null): OverheadAngle {
  if (value === "90") return 90
  if (value === "45") return 45
  return 60
}

function parseBest(raw: string | null) {
  const best = Number(raw)
  return Number.isSafeInteger(best) && best > 0 ? best : 0
}

const numbers = read("numbers")
export const preferences: Preferences = {
  numbers: numbers === "all" || numbers === "boss" ? numbers : "off",
  bars: read("bars") === "true",
  autoAim: parseAutoAim(read("autoAim")),
  ammoLimited: read("ammoLimited") === "true",
  mouseSensitivity: parseSensitivity(read("mouseSensitivity")),
  overheadAngle: parseAngle(read("overheadAngle")),
  best: parseBest(read("best")),
  overheadBest: parseBest(read("overheadBest")),
}

export function recordBest(cleared: number, overhead = false) {
  const key = overhead ? "overheadBest" : "best"
  preferences[key] = Math.max(preferences[key], parseBest(read(key)))
  if (cleared > preferences[key]) set(key, cleared)
}

// A storage event can reach this tab after its final frame was rendered.
export function watchBest(overhead: boolean, signal: AbortSignal, show: (score: number) => void) {
  const key = overhead ? "overheadBest" : "best"
  window.addEventListener(
    "storage",
    (event) => {
      if (event.key !== prefix + key) return
      const score = parseBest(event.newValue)
      if (score <= preferences[key]) return
      preferences[key] = score
      show(score)
    },
    { signal },
  )
}

function showRules() {
  const list = get("#rules")
  list.replaceChildren()
  function row(label: string, ...parts: (string | false)[]) {
    const term = document.createElement("dt")
    const description = document.createElement("dd")
    term.textContent = label
    description.textContent = parts.filter(Boolean).join(" · ")
    list.append(term, description)
  }
  const tuning = developerSettings ?? rules
  const { ammoLimited } = preferences
  const choices = Math.min(
    tuning.choices,
    statKeys.filter((stat) => ammoLimited || !isAmmoField(stat)).length,
  )
  const repairChance = ammoLimited ? tuning.repairChance : 100
  const interval = tuning.supplyEvery === rules.supplyEvery ? m.medium : m.supplyInterval
  row(m.mode, m.endless, developerSettings ? m.developerMode : m.normal)
  row(m.clearWave, m.boss)
  row(
    m.bosses,
    tuning.majorEvery > 1 && m.minor,
    tuning.majorEvery === 1 ? m.majorOnly : m.major.replace("{n}", String(tuning.majorEvery)),
  )
  row(m.survivors, m.carryOver)
  row(
    m.upgrades,
    choices === 1 ? m.singleUpgrade : m.random.replace("{n}", String(choices)),
    m.canSave,
    m.pauses,
    `XP ×${tuning.xpMultiplier}`,
  )
  row(
    m.armorLabel,
    tuning.regen > 0 && m.continuous,
    developerSettings !== undefined && `${m.regen}: ${tuning.regen}`,
  )
  row(
    m.ammoLabel,
    ammoLimited ? tuning.refill > 0 && m.autoRefill : m.unlimited,
    ammoLimited && developerSettings !== undefined && `${m.refill}: ${tuning.refill}`,
    repairChance < 100 && m.ammoBoxes,
  )
  row(
    m.supplies,
    repairChance < 100 && `${m.ammoBoxes} +${tuning.ammoBox} (${100 - repairChance}%)`,
    repairChance > 0 && `${m.repairBoxes} +${tuning.repair} (${repairChance}%)`,
    interval.replace("{n}", String(tuning.supplyEvery)),
  )
}

export function setupOptions(onAimChange?: () => void) {
  const dialog = get<HTMLDialogElement>("#optionsDialog")
  const bars = get<HTMLInputElement>("#bars")
  bars.checked = preferences.bars
  bars.onchange = () => set("bars", bars.checked)
  const autoAim = get<HTMLInputElement>("#autoAim")
  autoAim.checked = preferences.autoAim
  autoAim.onchange = () => {
    set("autoAim", autoAim.checked)
    onAimChange?.()
  }
  const sensitivity = get<HTMLInputElement>("#mouseSensitivity")
  const sensitivityValue = get("#mouseSensitivityValue")
  function showSensitivity() {
    const percent = `${sensitivity.value}%`
    sensitivityValue.textContent = percent
    sensitivity.ariaValueText = percent
  }
  sensitivity.value = String(preferences.mouseSensitivity)
  showSensitivity()
  sensitivity.oninput = () => {
    set("mouseSensitivity", Number(sensitivity.value))
    showSensitivity()
  }
  const angle = get<HTMLSelectElement>("#overheadAngle")
  angle.value = String(preferences.overheadAngle)
  angle.onchange = () => set("overheadAngle", parseAngle(angle.value))
  let saved = readDeveloper()
  let syncDeveloper: (() => void) | undefined
  const ammoLimited = get<HTMLInputElement>("#ammoLimited")
  ammoLimited.checked = preferences.ammoLimited
  ammoLimited.onchange = () => {
    set("ammoLimited", ammoLimited.checked)
    syncDeveloper?.()
    showRules()
  }
  const radios = dialog.querySelectorAll<HTMLInputElement>('input[name="numbers"]')
  for (const input of radios) {
    const value = input.value as Preferences["numbers"]
    input.checked = value === preferences.numbers
    input.onchange = () => set("numbers", value)
  }
  const main = get("#options")
  const pause = get("#pauseOptions")
  main.onclick = () => open(main)
  pause.onclick = () => open(pause)

  function open(button: HTMLElement) {
    get("#back").textContent = button === pause ? m.backToPause : m.backToMenu
    showRules()
    syncDeveloper = openDeveloper(
      saved,
      developerSettings !== undefined,
      ammoLimited,
      (settings) => {
        developerSettings = settings
        get("#developerActive").hidden = !settings
        if (settings) {
          saved = settings
          saveDeveloper(settings)
        }
      },
    )
    for (const input of radios) input.autofocus = input.checked
    // Touch and pointer clicks don't focus buttons in every browser.
    button.focus()
    dialog.showModal()
    get(".scrollPanel", dialog).scrollTop = 0
  }
}
