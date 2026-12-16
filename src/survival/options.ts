import { get } from "../dom"
import { messages as m } from "../i18n"
import { openDeveloper, readDeveloper, saveDeveloper } from "./developer"
import { isAmmoField, rules, statKeys, type Tuning } from "./rules"

export let developerSettings: Tuning | undefined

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

export function setupOptions() {
  const dialog = get<HTMLDialogElement>("#optionsDialog")
  const bars = get<HTMLInputElement>("#bars")
  bars.checked = preferences.bars
  bars.onchange = () => set("bars", bars.checked)
  let saved = readDeveloper()
  let syncDeveloper: (() => void) | undefined
  const ammoLimited = get<HTMLInputElement>("#ammoLimited")
  ammoLimited.checked = preferences.ammoLimited
  ammoLimited.onchange = () => {
    set("ammoLimited", ammoLimited.checked)
    syncDeveloper?.()
    showRules()
  }
  for (const input of dialog.querySelectorAll<HTMLInputElement>('input[name="numbers"]')) {
    const value = input.value as Preferences["numbers"]
    input.checked = value === preferences.numbers
    input.onchange = () => set("numbers", value)
  }
  get("#options").onclick = () => {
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
    dialog.showModal()
    get(".scrollPanel", dialog).scrollTop = 0
  }
}
