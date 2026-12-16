import { get } from "../dom"
import { messages as m } from "../i18n"
import { rules } from "./rules"

type Preferences = {
  numbers: "off" | "all" | "boss"
  bars: boolean
  ammoLimited: boolean
  best: number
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

function readBest() {
  const best = Number(read("best"))
  return Number.isSafeInteger(best) && best > 0 ? best : 0
}

const numbers = read("numbers")
export const preferences: Preferences = {
  numbers: numbers === "all" || numbers === "boss" ? numbers : "off",
  bars: read("bars") === "true",
  ammoLimited: read("ammoLimited") === "true",
  best: readBest(),
}

export function recordBest(cleared: number) {
  preferences.best = Math.max(preferences.best, readBest())
  if (cleared > preferences.best) set("best", cleared)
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
  row(m.mode, m[rules.goal], m[rules.difficulty])
  row(m.clearWave, m[rules.clear])
  row(m.bosses, rules.minorBosses && m.minor, m.major.replace("{n}", String(rules.majorEvery)))
  row(m.survivors, rules.keepEnemies && m.carryOver)
  row(
    m.upgrades,
    m[rules.growth].replace("{n}", String(rules.choices)),
    rules.savePoints && m.canSave,
    rules.pauseOnLevel && m.pauses,
    `XP ×${rules.xpMultiplier}`,
  )
  row(m.armorLabel, m[rules.armorRegen])
  const { ammoLimited } = preferences
  row(m.ammoLabel, ammoLimited ? m.autoRefill : m.unlimited, ammoLimited && m.ammoBoxes)
  row(
    m.supplies,
    ammoLimited && m.ammoBoxes,
    m.repairBoxes,
    m[rules.supplyFrequency].replace("{n}", String(rules.supplyEvery)),
  )
}

export function setupOptions() {
  const dialog = get<HTMLDialogElement>("#optionsDialog")
  const bars = get<HTMLInputElement>("#bars")
  bars.checked = preferences.bars
  bars.onchange = () => set("bars", bars.checked)
  const ammoLimited = get<HTMLInputElement>("#ammoLimited")
  ammoLimited.checked = preferences.ammoLimited
  ammoLimited.onchange = () => {
    set("ammoLimited", ammoLimited.checked)
    showRules()
  }
  for (const input of dialog.querySelectorAll<HTMLInputElement>('input[name="numbers"]')) {
    const value = input.value as Preferences["numbers"]
    input.checked = value === preferences.numbers
    input.onchange = () => set("numbers", value)
  }
  get("#options").onclick = () => {
    showRules()
    dialog.showModal()
  }
}
