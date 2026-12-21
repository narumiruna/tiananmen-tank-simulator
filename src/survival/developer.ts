import { get } from "../dom"
import { messages as m } from "../i18n"
import { gameSaveKey } from "../save-key"
import {
  type Field,
  growthFields,
  isAmmoField,
  limits,
  parseTuning,
  problem,
  rankLimit,
  rules,
  type Stat,
  statKeys,
  supplyFields,
  type Tuning,
  tuningFields,
  value,
  waveFields,
} from "./rules"

export function readDeveloper() {
  try {
    const raw = localStorage.getItem(gameSaveKey(location.pathname, "developer-settings"))
    if (raw) return parseTuning(JSON.parse(raw)) ?? rules
  } catch {
    // Ignore inaccessible storage and corrupt settings.
  }
  return rules
}

export function saveDeveloper(tuning: Tuning) {
  try {
    localStorage.setItem(
      gameSaveKey(location.pathname, "developer-settings"),
      JSON.stringify(tuning),
    )
  } catch {
    // The applied settings still work for this page.
  }
}

function rangeHint(field: Field) {
  const { min, max, step } = limits[field]
  return m.fieldRange
    .replace("{min}", String(min))
    .replace("{max}", String(max))
    .replace("{step}", String(step))
}

function statName(stat: Stat) {
  return stat === "speed" ? `${m.speed} (%)` : m[stat]
}

function caption(id: string, text: string) {
  const span = document.createElement("span")
  span.id = id
  span.textContent = text
  return span
}

export function openDeveloper(
  saved: Tuning,
  active: boolean,
  ammoLimited: HTMLInputElement,
  apply: (settings?: Tuning) => void,
  onDraft: (dirty: boolean) => void,
) {
  const form = get<HTMLFormElement>("#developerForm")
  const mode = get<HTMLInputElement>("#developerMode")
  const fields = get("#developerFields")
  const groups = get("#developerGroups")
  const inputs = {} as Record<Field, HTMLInputElement>
  const outputs = {} as Record<Stat, HTMLOutputElement>
  groups.replaceChildren()

  function group(title: keyof typeof m) {
    const details = document.createElement("details")
    const summary = document.createElement("summary")
    summary.dataset.i18n = title
    summary.textContent = m[title]
    details.append(summary)
    groups.append(details)
    return details
  }

  function input(field: Field) {
    const control = document.createElement("input")
    const { min, max, step } = limits[field]
    control.type = "number"
    control.name = field
    control.id = `developer-${field}`
    control.min = String(min)
    control.max = String(max)
    control.step = String(step)
    control.inputMode = step < 1 ? "decimal" : "numeric"
    control.required = true
    control.setAttribute("aria-invalid", "false")
    control.title = rangeHint(field)
    control.value = String(saved[field])
    inputs[field] = control
    return control
  }

  const stats = group("playerStats")
  stats.open = true
  const heading = document.createElement("div")
  heading.className = "statRow statHead"
  const rank = caption("statMax", "")
  const baseLabel = caption("statBase", m.statBase)
  const stepLabel = caption("statStep", m.statStep)
  baseLabel.dataset.i18n = "statBase"
  stepLabel.dataset.i18n = "statStep"
  heading.append(baseLabel, stepLabel, rank)
  stats.append(heading)
  for (const stat of statKeys) {
    const row = document.createElement("div")
    row.className = "statRow"
    const name = caption(`stat-${stat}`, statName(stat))
    const base = input(stat)
    const step = input(`${stat}Step`)
    const output = document.createElement("output")
    base.setAttribute("aria-labelledby", `${name.id} statBase`)
    step.setAttribute("aria-labelledby", `${name.id} statStep`)
    output.setAttribute("aria-labelledby", `${name.id} statMax`)
    output.dataset.stat = stat
    outputs[stat] = output
    row.append(name, base, step, output)
    stats.append(row)
  }

  function addFields(
    title: keyof typeof m,
    keys: typeof growthFields | typeof supplyFields | typeof waveFields,
  ) {
    const details = group(title)
    for (const field of keys) {
      const control = input(field)
      const label = document.createElement("label")
      label.htmlFor = control.id
      const text = document.createElement("span")
      text.dataset.i18n = field
      text.textContent = m[field]
      label.append(text, control)
      details.append(label)
    }
  }
  addFields("growthFields", growthFields)
  addFields("supplies", supplyFields)
  addFields("waveFields", waveFields)

  const hint = document.createElement("p")
  hint.className = "ammoHint"
  hint.dataset.i18n = "ammoRequired"
  hint.textContent = m.ammoRequired
  for (const field of ["capacity", "ammoBox"] as const) {
    inputs[field].parentElement?.before(hint.cloneNode(true))
  }
  const error = document.createElement("p")
  error.id = "developerError"
  error.setAttribute("role", "alert")
  let invalid: HTMLInputElement | undefined

  function preview(submit = false) {
    const draft = { ...saved }
    for (const field of tuningFields) {
      if (!inputs[field].disabled) draft[field] = inputs[field].valueAsNumber
    }
    rank.textContent = m.statMax.replace(
      "{n}",
      Number.isFinite(draft.maxRank) ? String(draft.maxRank) : "–",
    )
    for (const stat of statKeys) {
      const max = value(stat, rankLimit(stat, draft), draft)
      const output = outputs[stat]
      const text = Number.isFinite(max) ? String(max) : "–"
      if (output.value !== text) output.value = text
    }
    onDraft(mode.checked !== active || tuningFields.some((field) => draft[field] !== saved[field]))
    const issue = problem(draft)
    const showError = submit || Boolean(invalid)
    if (invalid) {
      invalid.setAttribute("aria-invalid", "false")
      invalid.removeAttribute("aria-describedby")
      error.remove()
      invalid = undefined
    }
    if (!issue) return draft
    if (!showError) return
    const { field, reason } = issue
    const disabled = inputs[field].disabled
    invalid = inputs[disabled ? "maxRank" : field]
    if (reason === "range") error.textContent = rangeHint(field)
    if (reason === "interval") error.textContent = m.delayOrder
    if (reason === "cap") {
      error.textContent = (disabled ? m.ammoCap : m.statCap)
        .replace("{stat}", statName(field as Stat))
        .replace("{max}", String(limits[field].max))
    }
    invalid.parentElement?.after(error)
    invalid.setAttribute("aria-invalid", "true")
    invalid.setAttribute("aria-describedby", error.id)
    if (submit) {
      const details = invalid.closest("details")
      if (details) details.open = true
      invalid.focus()
    }
  }

  function sync(preserveAmmoDraft = false) {
    fields.hidden = !mode.checked
    for (const field of tuningFields) {
      const locked = !ammoLimited.checked && isAmmoField(field)
      if (locked && !preserveAmmoDraft) inputs[field].value = String(saved[field])
      inputs[field].disabled = locked || !mode.checked
    }
    preview()
  }
  mode.checked = active
  mode.onchange = () => {
    sync()
    if (mode.checked) form.scrollIntoView({ block: "start" })
  }
  fields.oninput = () => preview()
  // Editing a number must not implicitly submit the whole draft.
  fields.onkeydown = (event) => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault()
  }
  get("#resetDeveloper").onclick = () => {
    for (const field of tuningFields) {
      if (!inputs[field].disabled) inputs[field].value = String(rules[field])
    }
    preview()
  }
  form.onsubmit = (event) => {
    if (!mode.checked) return apply()
    const draft = preview(true)
    if (!draft) event.preventDefault()
    else apply(Object.freeze(draft))
  }
  sync()
  return {
    sync,
    translate() {
      for (const field of tuningFields) inputs[field].title = rangeHint(field)
      for (const stat of statKeys) get(`#stat-${stat}`).textContent = statName(stat)
      preview()
    },
  }
}
