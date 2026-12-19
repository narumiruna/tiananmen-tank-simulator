import { get } from "../dom"
import { messages as m } from "../i18n"
import { setupPreview } from "../option-preview"
import { confirmReset } from "../option-reset"
import { temporaryPreferences } from "../preference-storage"
import {
  type GameMode,
  type OptionTab,
  type OverheadAngle,
  preferences,
  resetPreferences,
  setPreference,
} from "../preferences"
import type { Engine } from "../sound"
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

export function setupOptions(
  currentMode: () => GameMode,
  onControlsChange: () => void,
  sound: Engine,
  resetShared: () => void,
) {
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
  const hold = get<HTMLInputElement>("#holdToFire")
  const invert = get<HTMLInputElement>("#invertMouseY")
  const shake = get<HTMLInputElement>("#screenShake")
  const fps = get<HTMLInputElement>("#showFps")
  const qualities = dialog.querySelectorAll<HTMLInputElement>('input[name="effectQuality"]')
  const testSound = get<HTMLButtonElement>("#testSound")
  const angle = get<HTMLSelectElement>("#overheadAngle")
  const ammoLimited = get<HTMLInputElement>("#ammoLimited")
  const preview = setupPreview()
  let tab: OptionTab = "shared"
  let saved = readDeveloper()
  let developer: ReturnType<typeof openDeveloper> | undefined
  let dirty = false

  function actions() {
    submit.hidden = tab !== "survival" || (!dirty && !developerSettings)
    back.classList.toggle("primary", submit.hidden)
    const message = dirty ? "optionDraft" : temporaryPreferences ? "optionTemporary" : "optionSave"
    status.dataset.i18n = message
    status.textContent = m[message]
  }

  function apply(settings?: Tuning) {
    developerSettings = settings
    get("#developerActive").hidden = !settings
    if (settings) {
      saved = settings
      saveDeveloper(settings)
    }
  }

  function refresh() {
    actions()
    preview.update(tab)
  }

  function showPercent(control: HTMLInputElement, value: number) {
    control.valueAsNumber = value
    const percent = `${value}%`
    get(`#${control.id}Value`).textContent = percent
    control.ariaValueText = percent
  }

  const volumes = ["masterVolume", "effectsVolume"] as const
  function updateSound() {
    const { masterVolume, effectsVolume } = preferences.shared
    sound.setVolume(masterVolume, effectsVolume)
    const level = (masterVolume * effectsVolume) / 100
    get("#soundLevel").textContent = sound.enabled
      ? m.soundLevel.replace("{n}", String(level))
      : m.soundMuted
    testSound.disabled = !sound.enabled || !level
    actions()
  }
  for (const key of volumes) {
    const slider = get<HTMLInputElement>(`#${key}`)
    slider.oninput = () => {
      setPreference("shared", key, slider.valueAsNumber)
      showPercent(slider, preferences.shared[key])
      updateSound()
    }
  }
  get("#optionsSound").addEventListener("click", updateSound)
  get("#muted").addEventListener("change", updateSound)
  testSound.onclick = () => {
    sound.unlock()
    sound.burst()
  }
  for (const input of qualities) {
    input.onchange = () => {
      setPreference(
        "shared",
        "effectQuality",
        input.value as typeof preferences.shared.effectQuality,
      )
      refresh()
    }
  }
  fps.onchange = () => {
    setPreference("shared", "showFps", fps.checked)
    refresh()
  }
  hold.onchange = () => {
    if (tab !== "survival" && tab !== "free") return
    setPreference(tab, "holdToFire", hold.checked)
    if (tab === currentMode()) onControlsChange()
    refresh()
  }
  invert.onchange = () => {
    if (tab !== "survival" && tab !== "free") return
    setPreference(tab, "invertMouseY", invert.checked)
    refresh()
  }
  shake.onchange = () => {
    if (tab === "shared") return
    setPreference(tab, "screenShake", shake.checked)
    refresh()
  }
  sensitivity.oninput = () => {
    if (tab !== "survival" && tab !== "free") return
    setPreference(tab, "mouseSensitivity", sensitivity.valueAsNumber)
    showPercent(sensitivity, sensitivity.valueAsNumber)
    refresh()
  }
  bars.onchange = () => {
    if (tab !== "survival" && tab !== "overhead") return
    setPreference(tab, "bars", bars.checked)
    refresh()
  }
  autoAim.onchange = () => {
    if (tab !== "survival" && tab !== "overhead") return
    setPreference(tab, "autoAim", autoAim.checked)
    if (tab === currentMode()) onControlsChange()
    refresh()
  }
  for (const input of radios) {
    input.onchange = () => {
      if (tab !== "survival" && tab !== "overhead") return
      setPreference(tab, "numbers", input.value as typeof preferences.survival.numbers)
      refresh()
    }
  }
  angle.onchange = () => {
    setPreference("overhead", "overheadAngle", Number(angle.value) as OverheadAngle)
    refresh()
  }
  ammoLimited.onchange = () => {
    setPreference("survival", "ammoLimited", ammoLimited.checked)
    developer?.sync()
    showRules()
    refresh()
  }

  function select(mode: OptionTab) {
    tab = mode
    const active = tabs[modes.indexOf(mode)]
    for (const button of tabs) {
      button.tabIndex = button === active ? 0 : -1
      button.setAttribute("aria-selected", String(button === active))
    }
    panel.setAttribute("aria-labelledby", active.id)
    for (const group of groups) group.hidden = !group.dataset.modes?.split(" ").includes(mode)
    if (mode === "shared") {
      const p = preferences.shared
      fps.checked = p.showFps
      for (const input of qualities) input.checked = input.value === p.effectQuality
      for (const key of volumes) showPercent(get<HTMLInputElement>(`#${key}`), p[key])
      updateSound()
    } else {
      shake.checked = preferences[mode].screenShake
    }
    if (mode === "survival" || mode === "overhead") {
      const p = preferences[mode]
      autoAim.checked = p.autoAim
      bars.checked = p.bars
      for (const input of radios) input.checked = input.value === p.numbers
    }
    if (mode === "survival" || mode === "free") {
      const p = preferences[mode]
      showPercent(sensitivity, p.mouseSensitivity)
      hold.checked = p.holdToFire
      invert.checked = p.invertMouseY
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
    refresh()
    panel.scrollTop = 0
    if (dialog.open) active.focus()
    return active
  }

  get("#resetTab").onclick = () => {
    const scope = tab
    confirmReset(scope, () => {
      resetPreferences(scope)
      if (scope === "shared") resetShared()
      if (scope === currentMode()) onControlsChange()
      select(scope)
      if (scope === "survival") developer?.sync(true)
    })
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
    preview.open()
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
    if (tab === "shared") updateSound()
    developer?.translate()
    refresh()
  }
}
