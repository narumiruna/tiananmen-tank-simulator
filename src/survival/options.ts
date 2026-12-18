import { get } from "../dom"
import { messages as m } from "../i18n"
import { setupPreview } from "../option-preview"
import { type GameMode, type OverheadAngle, preferences, setPreference } from "../preferences"
import { openDeveloper, readDeveloper, saveDeveloper } from "./developer"
import { isAmmoField, rules, statKeys, type Tuning } from "./rules"

export let developerSettings: Tuning | undefined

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
  const { ammoLimited } = preferences.survival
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

const modes = ["shared", "survival", "overhead", "free"] as const
type Tab = (typeof modes)[number]

export function setupOptions(currentMode: () => GameMode, onAimChange: () => void) {
  const dialog = get<HTMLDialogElement>("#optionsDialog")
  const panel = get("#optionPanel")
  const tablist = get("#optionTabs")
  const tabs = modes.map((mode) => get<HTMLButtonElement>(`#tab-${mode}`))
  const groups = panel.querySelectorAll<HTMLElement>("[data-modes]")
  const main = get("#options")
  const pause = get("#pauseOptions")
  const back = get("#back")
  const submit = get("#applyDeveloper")
  const status = get("#optionStatus")
  const bars = get<HTMLInputElement>("#bars")
  const autoAim = get<HTMLInputElement>("#autoAim")
  const radios = dialog.querySelectorAll<HTMLInputElement>('input[name="numbers"]')
  const sensitivity = get<HTMLInputElement>("#mouseSensitivity")
  const sensitivityValue = get("#mouseSensitivityValue")
  const angle = get<HTMLSelectElement>("#overheadAngle")
  const ammoLimited = get<HTMLInputElement>("#ammoLimited")
  const preview = setupPreview()
  let tab: Tab = "shared"
  let saved = readDeveloper()
  let developer: ReturnType<typeof openDeveloper> | undefined
  let dirty = false

  function actions() {
    submit.hidden = tab !== "survival" || (!dirty && !developerSettings)
    back.classList.toggle("primary", submit.hidden)
    status.dataset.i18n = dirty ? "optionDraft" : "optionSave"
    status.textContent = dirty ? m.optionDraft : m.optionSave
  }

  function apply(settings?: Tuning) {
    developerSettings = settings
    get("#developerActive").hidden = !settings
    if (settings) {
      saved = settings
      saveDeveloper(settings)
    }
  }

  function showSensitivity() {
    const percent = `${sensitivity.value}%`
    sensitivityValue.textContent = percent
    sensitivity.ariaValueText = percent
  }
  sensitivity.oninput = () => {
    if (tab !== "survival" && tab !== "free") return
    setPreference(tab, "mouseSensitivity", sensitivity.valueAsNumber)
    showSensitivity()
    preview(tab)
  }
  bars.onchange = () => {
    if (tab !== "survival" && tab !== "overhead") return
    setPreference(tab, "bars", bars.checked)
    preview(tab)
  }
  autoAim.onchange = () => {
    if (tab !== "survival" && tab !== "overhead") return
    setPreference(tab, "autoAim", autoAim.checked)
    if (tab === currentMode()) onAimChange()
    preview(tab)
  }
  for (const input of radios) {
    input.onchange = () => {
      if (tab !== "survival" && tab !== "overhead") return
      setPreference(tab, "numbers", input.value as typeof preferences.survival.numbers)
      preview(tab)
    }
  }
  angle.onchange = () => {
    setPreference("overhead", "overheadAngle", Number(angle.value) as OverheadAngle)
    preview(tab)
  }
  ammoLimited.onchange = () => {
    setPreference("survival", "ammoLimited", ammoLimited.checked)
    developer?.sync()
    showRules()
  }

  function select(mode: Tab) {
    tab = mode
    const active = tabs[modes.indexOf(mode)]
    for (const button of tabs) {
      button.tabIndex = button === active ? 0 : -1
      button.setAttribute("aria-selected", String(button === active))
    }
    panel.setAttribute("aria-labelledby", active.id)
    for (const group of groups) group.hidden = !group.dataset.modes?.split(" ").includes(mode)
    if (mode === "survival" || mode === "overhead") {
      const p = preferences[mode]
      autoAim.checked = p.autoAim
      bars.checked = p.bars
      for (const input of radios) input.checked = input.value === p.numbers
    }
    if (mode === "survival" || mode === "free") {
      sensitivity.value = String(preferences[mode].mouseSensitivity)
      showSensitivity()
    }
    if (mode === "overhead") angle.value = String(preferences.overhead.overheadAngle)
    if (mode === "survival") {
      ammoLimited.checked = preferences.survival.ammoLimited
      showRules()
      // Build once per dialog opening, never on a tab or language change.
      developer ??= openDeveloper(saved, !!developerSettings, ammoLimited, apply, (changed) => {
        dirty = changed
        actions()
      })
    }
    actions()
    preview(mode)
    panel.scrollTop = 0
    if (dialog.open) active.focus()
    return active
  }

  for (const [index, button] of tabs.entries()) button.onclick = () => select(modes[index])
  function orient() {
    tablist.setAttribute(
      "aria-orientation",
      getComputedStyle(tablist).flexDirection === "column" ? "vertical" : "horizontal",
    )
  }
  new ResizeObserver(orient).observe(tablist)
  tablist.onkeydown = (event) => {
    const vertical = tablist.getAttribute("aria-orientation") === "vertical"
    let index = modes.indexOf(tab)
    if (event.key === "Home") index = 0
    else if (event.key === "End") index = modes.length - 1
    else if (event.key === (vertical ? "ArrowDown" : "ArrowRight")) index++
    else if (event.key === (vertical ? "ArrowUp" : "ArrowLeft")) index--
    else return
    event.preventDefault()
    select(modes[(index + modes.length) % modes.length])
  }

  function open(button: HTMLElement) {
    developer = undefined
    dirty = false
    const paused = button === pause
    back.dataset.i18n = paused ? "backToPause" : "backToMenu"
    back.textContent = paused ? m.backToPause : m.backToMenu
    get("#optionsRun").hidden = !paused
    const mode = currentMode()
    const caption = get("#optionsMode")
    const key = `${mode}Mode` as const
    caption.dataset.i18n = key
    caption.textContent = m[key]
    const active = select(paused ? mode : "shared")
    // Restore focus to the correct opener even for browsers that don't focus tapped buttons.
    button.focus()
    active.autofocus = true
    dialog.showModal()
    active.autofocus = false
    orient()
  }
  main.onclick = () => open(main)
  pause.onclick = () => open(pause)
  return () => {
    if (!dialog.open) return
    if (tab === "survival") showRules()
    developer?.translate()
    preview(tab)
  }
}
