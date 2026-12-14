export function get<E extends HTMLElement | SVGElement = HTMLElement>(selector: string) {
  const element = document.querySelector<E>(selector)
  if (!element) throw new Error(`Missing element: ${selector}`)
  return element
}

export function context2D(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas unavailable")
  return ctx
}
