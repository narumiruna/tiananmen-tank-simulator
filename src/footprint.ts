export const halfWidth = 1.75
export const halfLength = 3.05

// Project the body onto the world axes for both deck limits and railing contact.
export function footprint(heading: number) {
  const cos = Math.cos(heading)
  const sin = Math.sin(heading)
  return {
    cos,
    sin,
    halfX: halfWidth * Math.abs(cos) + halfLength * Math.abs(sin),
    halfZ: halfWidth * Math.abs(sin) + halfLength * Math.abs(cos),
  }
}
