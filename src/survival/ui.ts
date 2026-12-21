import { get } from "../dom"
import { messages as m } from "../i18n"
import { isAmmoField, rankLimit, type Stat, statKeys } from "./rules"
import type { Enemy, Run } from "./run"
import { recordBest, scores, watchBest } from "./scores"

const icons: Record<Stat, string> = {
  damage: "M13 2 4 14h7l-1 8 10-13h-8z",
  rate: "m4 5 7 7-7 7m9-14 7 7-7 7",
  radius: "M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3",
  capacity: "M3 5h18v14H3zM8 9v6m4-6v6m4-6v6",
  refill: "M4 10a8 8 0 1 1 2 8M4 4v6h6m2-1v6m-3-3h6",
  armor: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5z",
  regen: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  speed: "M4 18a10 10 0 1 1 16 0H4zm8-4 5-6M7 11l-1-1m6-3V6",
  crush: "M3 21h18M4 4l8 6 8-6M4 11l8 6 8-6",
}

export function armorReadout(current: number, max: number) {
  // Keep a fraction of a point visible, but reserve a full bar for a full repair.
  return current < max ? Math.min(Math.ceil(current), max - 1) : max
}

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
}

// Keep DOM lookups out of the render loop and only write when a readout changes.
function readout(selector: string) {
  const element = get(selector)
  return (value: string | number) => {
    const text = String(value)
    if (element.textContent !== text) element.textContent = text
  }
}

function bar(selector: string) {
  const element = get<HTMLProgressElement>(selector)
  return (current: number, max: number) => {
    if (element.max !== max) {
      element.max = max
      element.style.setProperty("--max", String(max))
    }
    if (!element.hasAttribute("value") || element.value !== current) element.value = current
  }
}

function phaseLabel(phase: number) {
  return m.phase.replace("{n}", String(phase))
}

function encounterStatus({ boss, encounter }: Enemy) {
  if (!encounter) return ""
  const { phase, revives, enhanced } = encounter
  let detail = ""
  if (boss === "duality") detail = phase === 1 ? m.blackCat : m.whiteCat
  if (boss === "emperor") {
    detail = `${phaseLabel(phase)} · ${m.revives.replace("{n}", String(revives))}`
  }
  if (boss === "redSun") detail = `${phaseLabel(phase)}/4`
  if (!enhanced) return detail
  return detail ? `${m.enhanced} · ${detail}` : m.enhanced
}

const finale = ["barrage", "frenzy", "sunfall", "rampage"] as const

function warningText(run: Run, boss: Enemy | undefined) {
  const { warning } = run
  if (!warning) return ""
  if (warning === "arrival") return boss?.boss ? m.arrival.replace("{title}", m[boss.boss]) : ""
  if (warning === "switchForm") {
    return m.switchForm.replace("{form}", boss?.encounter?.phase === 1 ? m.whiteCat : m.blackCat)
  }
  if (warning === "phaseChange") {
    if (!boss?.encounter) return ""
    // During the transition the encounter already holds the incoming phase.
    const { phase } = boss.encounter
    if (boss.boss === "emperor") return m.revival.replace("{phase}", phaseLabel(phase))
    return m.phaseChange.replace("{phase}", m[finale[phase - 1]])
  }
  if (warning === "wreck") {
    const wreck = run.effects.find((e) => e.kind === "wreck" && e.active > run.time)
    return wreck ? m.wreck.replace("{n}", String(Math.ceil(wreck.active - run.time))) : ""
  }
  return m[warning]
}

function createHud(run: Run) {
  get("#ammoRow").hidden = !run.progress.ammoLimited
  get("#ammoLegend").hidden = !run.progress.ammoLimited
  const wave = readout("#wave")
  const kills = readout("#kills")
  const time = readout("#time")
  const pauseTime = readout("#pauseTime")
  const pauseKills = readout("#pauseKills")
  const intermission = get("#intermission")
  const nextWave = readout("#nextWave")
  const bossPanel = get("#boss")
  const bossName = readout("#bossName")
  const bossStatus = readout("#bossStatus")
  const bossHp = bar("#bossHp")
  const warning = readout("#warning")
  const armor = readout("#armor")
  const ammo = readout("#ammo")
  const armorBar = bar("#armorBar")
  const ammoBar = bar("#ammoBar")
  const armorLow = get("#armorLow")
  const ammoEmpty = get("#ammoEmpty")
  const level = readout("#level")
  const experience = bar("#experience")
  const xp = readout("#xp")
  const points = readout("#points")
  return () => {
    const { progress, boss, intermission: remaining } = run
    const elapsed = clock(run.time)
    wave(run.wave)
    time(elapsed)
    kills(run.kills)
    pauseTime(elapsed)
    pauseKills(run.kills)
    intermission.toggleAttribute("hidden", remaining <= 0)
    if (remaining > 0) nextWave(m.nextWave.replace("{n}", String(Math.ceil(remaining))))
    bossPanel.toggleAttribute("hidden", !boss)
    if (boss?.boss) {
      bossName(m[boss.boss])
      bossStatus(encounterStatus(boss))
      bossHp(boss.hp, boss.maxHp)
    }
    warning(warningText(run, boss))
    const maxArmor = progress.stat("armor")
    const current = armorReadout(progress.armor, maxArmor)
    armor(`${current}/${maxArmor}`)
    armorBar(current, maxArmor)
    armorLow.toggleAttribute("hidden", current > maxArmor / 4)
    if (progress.ammoLimited) {
      const capacity = progress.stat("capacity")
      ammo(`${progress.ammo}/${capacity}`)
      ammoBar(progress.ammo, capacity)
      ammoEmpty.toggleAttribute("hidden", progress.ammo > 0)
    }
    const target = progress.target
    level(progress.level)
    experience(progress.xp, target)
    xp(`${progress.xp}/${target} XP`)
    points(progress.points)
  }
}

function showResults(run: Run) {
  const { level } = run.progress
  get("#cleared").textContent = String(run.cleared)
  get("#reached").textContent = String(run.wave)
  get("#best").textContent = run.developer
    ? m.notRanked
    : String(run.overhead ? scores.overheadBest : scores.best)
  get("#finalTime").textContent = clock(run.time)
  get("#finalKills").textContent = String(run.kills)
  get("#finalLevel").textContent =
    run.finalLevelFrom < level ? `${run.finalLevelFrom} → ${level}` : String(level)
}

function card(stat: Stat, index: number, progress: Run["progress"]) {
  const rank = progress.ranks[stat]
  const limit = rankLimit(stat, progress.tuning)
  const capped = rank >= limit
  const template = get<HTMLTemplateElement>("#upgradeCard")
  const fragment = document.importNode(template.content, true)
  const button = get<HTMLButtonElement>("button", fragment)
  button.dataset.stat = stat
  button.disabled = capped
  button.toggleAttribute("data-capped", capped)
  button.style.setProperty("--rank", `${(rank / limit) * 100}%`)
  button.setAttribute("aria-keyshortcuts", String(index + 1))
  get("kbd", button).textContent = String(index + 1)
  get("path", button).setAttribute("d", icons[stat])
  get("b span", button).textContent = m[stat]
  get(".rank", button).textContent = `${capped ? m.maxed : m.rank} ${rank}/${limit}`
  const unit = stat === "speed" ? "%" : stat === "radius" ? " m" : ""
  const current = `${progress.stat(stat)}${unit}`
  get("strong", button).textContent = capped
    ? current
    : `${current} → ${progress.stat(stat, rank + 1)}${unit}`
  return button
}

type Actions = {
  checkpoint: () => void
  retry: () => void
  menu: () => void
  suspend: () => void
  resume: () => void
}

export function createSurvivalUI(run: Run, actions: Actions) {
  const hud = createHud(run)
  const { progress } = run
  const restart = get<HTMLDialogElement>("#restartDialog")
  const upgrade = get<HTMLDialogElement>("#upgradeDialog")
  const results = get<HTMLDialogElement>("#resultsDialog")
  const choices = get("#choices")
  // Slots and shortcuts stay fixed even as stats reach their limits.
  const slots = statKeys.filter((stat) => progress.ammoLimited || !isAmmoField(stat))
  const save = get<HTMLButtonElement>("#savePoints")
  const events = new AbortController()
  const { signal } = events
  let buttons: HTMLButtonElement[] = []
  let heldKey = ""
  let timer = 0

  function unlock() {
    if (!timer && !heldKey) {
      for (const button of buttons) button.disabled = false
    }
  }
  function draw(redraw: boolean) {
    get("#upgradeLevel").textContent = String(progress.level)
    get("#available").textContent = get("#saveCount").textContent = String(progress.points)
    const cards = slots.map((stat, index) => {
      const button = card(stat, index, progress)
      button.onclick = () => choose(stat)
      return button
    })
    choices.replaceChildren(...cards)
    // Only available actions participate in arrow navigation and the repeat lock.
    buttons = cards.filter((button) => !button.disabled)
    buttons.push(save)
    if (redraw) {
      get("#upgradeTitle").focus()
      for (const button of buttons) button.disabled = true
      timer = window.setTimeout(() => {
        timer = 0
        unlock()
      }, 350)
    } else {
      upgrade.showModal()
    }
  }
  function choose(stat: Stat | null) {
    progress.choose(stat)
    actions.checkpoint()
    hud()
    if (progress.choices.length) draw(true)
    else {
      heldKey = ""
      upgrade.close()
      actions.resume()
    }
  }

  // Mouse and touch clicks arrive on release. Enter and number keys act on keydown,
  // so a redraw must wait for the triggering key to come up as well as the timer.
  for (const dialog of [upgrade, results]) {
    dialog.addEventListener("cancel", (event) => event.preventDefault(), { signal })
    dialog.addEventListener(
      "keydown",
      (event) => {
        if (event.repeat) event.preventDefault()
      },
      { signal },
    )
  }
  upgrade.addEventListener(
    "keydown",
    (event) => {
      if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey)
        return
      const { key } = event
      if (save.disabled) {
        // With no enabled buttons, Tab would move focus out of the game.
        if (key === "Tab") event.preventDefault()
        return
      }
      const index = event.target instanceof HTMLButtonElement ? buttons.indexOf(event.target) : -1
      if (key === "Enter" && index >= 0) heldKey = event.code || key
      if (key.startsWith("Arrow")) {
        event.preventDefault()
        const forward = key === "ArrowRight" || key === "ArrowDown"
        const next = index < 0 ? (forward ? 0 : -1) : (index + (forward ? 1 : -1)) % buttons.length
        buttons.at(next)?.focus()
      }
      const stat = slots[Number(key) - 1]
      if (stat && progress.choices.includes(stat)) {
        event.preventDefault()
        event.stopPropagation()
        heldKey = event.code || key
        choose(stat)
      }
    },
    { signal },
  )
  function release() {
    heldKey = ""
    unlock()
  }
  window.addEventListener(
    "keyup",
    (event) => {
      if ((event.code || event.key) === heldKey) release()
    },
    { signal },
  )
  window.addEventListener("blur", release, { signal })
  save.addEventListener("click", () => choose(null), { signal })
  get("#restartRun").addEventListener("click", () => restart.showModal(), { signal })
  get("#confirmRestart").addEventListener("click", actions.retry, { signal })
  get("#retry").addEventListener("click", actions.retry, { signal })
  get("#resultsMenu").addEventListener("click", actions.menu, { signal })
  get("#stage").setAttribute(
    "aria-describedby",
    run.overhead ? "survivalTip overheadShortcuts" : "survivalTip shortcuts",
  )

  return {
    revealUpgrades: () => draw(false),
    update(showImpact = false) {
      hud()
      if (upgrade.open || results.open) return
      // Save new records before a possible menu exit; recheck other tabs at game over.
      const best = run.overhead ? scores.overheadBest : scores.best
      if (!run.developer && (run.cleared > best || run.over)) recordBest(run.cleared, run.overhead)
      if (run.over) {
        actions.suspend()
        showResults(run)
        if (!run.developer) watchBest(run.overhead, signal, readout("#best"))
        results.showModal()
      } else if (progress.choices.length) {
        actions.suspend()
        if (!showImpact) draw(false)
      }
    },
    dispose() {
      events.abort()
      window.clearTimeout(timer)
      restart.close()
      results.close()
      upgrade.close()
      choices.replaceChildren()
      save.disabled = false
      get("#stage").setAttribute("aria-describedby", "keys")
    },
  }
}
