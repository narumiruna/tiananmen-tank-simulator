import { get } from "../dom"

function clamp(value: number, max: number) {
  return Math.max(0, Math.min(value, max))
}

function setupLayoutPicker(signal: AbortSignal, select: (layout: string) => void) {
  const toggle = get<HTMLButtonElement>("#layoutToggle")
  const panel = get("#studioLayouts")
  const choices = Array.from(panel.querySelectorAll<HTMLButtonElement>("[data-layout-choice]"))
  const native = Object.hasOwn(HTMLElement.prototype, "popover")

  function show(open: boolean) {
    toggle.ariaExpanded = String(open)
    if (!native) panel.hidden = !open
  }
  function close() {
    if (native) panel.hidePopover()
    else show(false)
  }
  if (native) {
    panel.onbeforetoggle = (event) => show(event.newState === "open")
  } else {
    show(false)
    toggle.onclick = () => show(!!panel.hidden)
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && !panel.hidden) {
          close()
          toggle.focus()
        }
      },
      { signal },
    )
  }
  // Dismissing the picker on the vehicle must not paint or move a sticker.
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (toggle.ariaExpanded !== "true" || !(event.target instanceof Element)) return
      if (panel.contains(event.target) || toggle.contains(event.target)) return
      if (event.target.id === "modelPreview") event.stopPropagation()
      close()
    },
    { signal, capture: true },
  )
  panel.onkeydown = (event) => {
    const i = choices.indexOf(event.target as HTMLButtonElement)
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key]
    if (i < 0 || !step) return
    event.preventDefault()
    choices[(i + step + choices.length) % choices.length].focus()
  }
  for (const button of choices) {
    button.onclick = () => {
      select(button.dataset.layoutChoice ?? "c")
      close()
      toggle.focus()
    }
  }
  return choices
}

// All three layouts move the same controls. Neither the design nor the camera belongs here.
export function setupPalette(root: HTMLElement, signal: AbortSignal) {
  const workspace = get(".studioWorkspace")
  const palette = get("#palette")
  const tools = get("#studioTools")
  const grip = get("#grip")
  const options = get("#toolOptions")
  const fold = get("#foldTools")
  const actions = get(".studioActions")
  const choices = setupLayoutPicker(signal, layout)
  let position: { x: number; y: number } | undefined
  let drag: { id: number; dx: number; dy: number } | undefined

  function place() {
    const vertical = tools.offsetHeight > tools.offsetWidth
    tools.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal")
    if (root.dataset.layout !== "c" || !workspace.clientWidth) return
    const width = workspace.clientWidth
    const height = workspace.clientHeight
    const freeX = width - palette.offsetWidth
    const freeY = height - palette.offsetHeight
    const minY = actions.offsetTop + actions.offsetHeight + 8
    const x = clamp(position?.x ?? (vertical ? freeX - 12 : freeX / 2), freeX)
    const y = clamp(Math.max(minY, position?.y ?? (vertical ? freeY / 2 : freeY - 60)), freeY)
    palette.style.left = `${x}px`
    palette.style.top = `${y}px`
    if (options.hidden) return

    // Prefer the space beside the handle, flipping at the middle of the viewport.
    const w = options.offsetWidth
    const h = options.offsetHeight
    const left = x >= freeX / 2 ? x - w - 10 : x + palette.offsetWidth + 10
    const top = y >= freeY / 2 ? y - h - 10 : y + palette.offsetHeight + 10
    options.style.left = `${clamp(vertical ? left : x + (palette.offsetWidth - w) / 2, width - w) - x}px`
    const panelY = vertical ? y + (palette.offsetHeight - h) / 2 : top
    options.style.top = `${clamp(Math.max(minY, panelY), height - h) - y}px`
  }

  function expand(open: boolean) {
    options.hidden = !open && root.dataset.layout !== "a"
    fold.setAttribute("aria-expanded", String(!options.hidden))
    place()
  }

  function layout(next: string) {
    root.dataset.layout = next
    for (const button of choices) {
      const active = button.dataset.layoutChoice === next
      button.ariaPressed = String(active)
      button.autofocus = active
    }
    expand(next !== "c" || root.hasAttribute("data-sticker"))
  }
  fold.onclick = () => expand(!!options.hidden)
  get("#closeTools").onclick = () => expand(false)
  get("#modelPreview").addEventListener(
    "pointerdown",
    () => {
      if (root.dataset.layout === "c" && !root.hasAttribute("data-sticker")) expand(false)
    },
    { signal },
  )

  function move(x: number, y: number) {
    position = { x, y }
    place()
  }
  grip.onpointerdown = (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    grip.setPointerCapture(event.pointerId)
    drag = {
      id: event.pointerId,
      dx: event.clientX - palette.offsetLeft,
      dy: event.clientY - palette.offsetTop,
    }
  }
  grip.onpointermove = (event) => {
    if (drag?.id === event.pointerId) move(event.clientX - drag.dx, event.clientY - drag.dy)
  }
  grip.onlostpointercapture = () => {
    drag = undefined
  }
  grip.onkeydown = (event) => {
    const delta = {
      ArrowLeft: [-16, 0],
      ArrowRight: [16, 0],
      ArrowUp: [0, -16],
      ArrowDown: [0, 16],
    }[event.key]
    if (!delta) return
    event.preventDefault()
    move(palette.offsetLeft + delta[0], palette.offsetTop + delta[1])
  }

  function toolButtons() {
    return Array.from(tools.querySelectorAll<HTMLButtonElement>("button")).filter(
      (button) => !button.disabled && button.offsetWidth,
    )
  }
  function tabStop(selected?: HTMLElement) {
    const buttons = toolButtons()
    const active = selected ?? buttons.find((button) => button.ariaPressed === "true") ?? buttons[0]
    for (const button of buttons) button.tabIndex = button === active ? 0 : -1
  }
  tools.addEventListener("focusin", (event) => tabStop(event.target as HTMLElement), { signal })
  tools.onkeydown = (event) => {
    const buttons = toolButtons()
    const i = buttons.indexOf(event.target as HTMLButtonElement)
    const n = buttons.length
    const index = {
      Home: 0,
      End: n - 1,
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
    }[event.key]
    if (index === undefined || i === -1) return
    event.preventDefault()
    buttons[(index + n) % n].focus()
  }
  const resize = new ResizeObserver(() => {
    place()
    tabStop()
  })
  for (const element of [workspace, actions, palette, options]) resize.observe(element)
  signal.addEventListener("abort", () => resize.disconnect())
  layout("c")
  return {
    show(panel: "brush" | "images" | "base" | "edit", open = true) {
      root.dataset.panel = panel
      expand(open)
      tabStop()
      if (root.dataset.layout === "a") {
        palette.scrollTop =
          panel === "images" ? get("#imageTools").offsetTop - get("#toolStrip").offsetHeight : 0
      }
    },
  }
}
