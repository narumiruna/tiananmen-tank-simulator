export function get<E extends HTMLElement | SVGElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
) {
  const element = root.querySelector<E>(selector)
  if (!element) throw new Error(`Missing element: ${selector}`)
  return element
}

export function context2D(canvas: HTMLCanvasElement, settings?: CanvasRenderingContext2DSettings) {
  const ctx = canvas.getContext("2d", settings)
  if (!ctx) throw new Error("Canvas unavailable")
  return ctx
}
