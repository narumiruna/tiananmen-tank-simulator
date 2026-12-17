import { Vector2 } from "three"

const deadZone = 0.12

export function bindStick(
  button: HTMLButtonElement,
  paused: () => boolean,
  onDirection?: (direction: Vector2) => void,
) {
  const fingers = new Map<number, Vector2>()
  const value = new Vector2()

  function update() {
    // The first finger owns the stick until it lifts. Keep the next finger's latest position.
    const first = fingers.values().next().value
    if (first) value.copy(first)
    else value.set(0, 0)
    button.classList.toggle("active", !!first)
    button.style.setProperty("--stick-x", `${value.x * 64}%`)
    button.style.setProperty("--stick-y", `${value.y * 64}%`)
    if (value.lengthSq()) onDirection?.(value)
  }

  function move(e: PointerEvent) {
    const finger = fingers.get(e.pointerId)
    if (!finger || paused()) return
    const box = button.getBoundingClientRect()
    finger.set(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2)
    const distance = Math.min(1, finger.length() / (box.width * 0.37))
    if (distance <= deadZone) finger.set(0, 0)
    else finger.setLength((distance - deadZone) / (1 - deadZone))
    update()
  }
  button.onpointerdown = (e) => {
    if (paused() || e.button !== 0) return
    button.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, new Vector2())
    move(e)
  }
  button.onpointermove = move
  function release(e: PointerEvent) {
    if (fingers.delete(e.pointerId)) update()
  }
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = release
  return {
    value,
    clear() {
      if (!fingers.size) return
      fingers.clear()
      update()
    },
  }
}
