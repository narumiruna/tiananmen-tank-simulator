import "./picker.css"

export function setupPicker(
  signal: AbortSignal,
  toggle: HTMLButtonElement,
  panel: HTMLElement,
  choices: NodeListOf<HTMLButtonElement>,
  dismissOnly: HTMLElement,
  select: (button: HTMLButtonElement) => void,
) {
  const native = Object.hasOwn(HTMLElement.prototype, "popover")
  function show(open: boolean) {
    toggle.ariaExpanded = String(open)
    if (!native) {
      panel.hidden = !open
      if (open) panel.querySelector<HTMLButtonElement>("[aria-pressed=true]")?.focus()
    }
  }
  function close() {
    if (native) panel.hidePopover()
    else show(false)
    toggle.focus()
  }
  show(false)
  if (native) panel.onbeforetoggle = (event) => show(event.newState === "open")
  else toggle.onclick = () => show(!!panel.hidden)

  document.addEventListener(
    "keydown",
    (event) => {
      if (toggle.ariaExpanded !== "true" || event.key !== "Escape") return
      event.preventDefault()
      close()
    },
    { signal },
  )

  // Light dismissal must not also draw, rotate or press a button behind the picker.
  let dismissed = false
  document.addEventListener(
    "pointerdown",
    (event) => {
      dismissed = false
      if (toggle.ariaExpanded !== "true" || !(event.target instanceof Element)) return
      if (panel.contains(event.target) || toggle.contains(event.target)) return
      if (dismissOnly.contains(event.target)) {
        dismissed = true
        event.preventDefault()
        event.stopPropagation()
      }
      close()
    },
    { signal, capture: true },
  )
  dismissOnly.addEventListener(
    "click",
    (event) => {
      if (dismissed && event.detail) {
        dismissed = false
        event.preventDefault()
        event.stopPropagation()
      }
    },
    { signal, capture: true },
  )

  panel.onkeydown = (event) => {
    const i = Array.from(choices).indexOf(event.target as HTMLButtonElement)
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key]
    if (i < 0 || !step) return
    event.preventDefault()
    choices[(i + step + choices.length) % choices.length].focus()
  }
  for (const button of choices) {
    button.onclick = () => {
      select(button)
      close()
    }
  }
}
