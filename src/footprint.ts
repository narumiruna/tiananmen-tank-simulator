const halfWidth = 1.75
const halfLength = 3.05

export function footprint(heading: number) {
  const cos = Math.cos(heading)
  const sin = Math.sin(heading)
  const absCos = Math.abs(cos)
  const absSin = Math.abs(sin)
  const halfX = halfWidth * absCos + halfLength * absSin
  const halfZ = halfWidth * absSin + halfLength * absCos
  return {
    halfX,
    halfZ,
    touchesCircle(dx: number, dz: number, radius: number) {
      if (Math.abs(dx) > halfX + radius || Math.abs(dz) > halfZ + radius) return false
      // Distance from the center to the closest point on the rotated body.
      const across = Math.max(0, Math.abs(dx * cos + dz * sin) - halfWidth)
      const along = Math.max(0, Math.abs(dx * sin - dz * cos) - halfLength)
      return across ** 2 + along ** 2 <= radius ** 2
    },
    // Test both world axes and both body axes. The world bounds alone
    // would block an angled vehicle that clears the corner of a flower bed.
    touches(dx: number, dz: number, w: number, d: number) {
      return (
        Math.abs(dx) <= w + halfX &&
        Math.abs(dz) <= d + halfZ &&
        Math.abs(dx * cos + dz * sin) <= halfWidth + w * absCos + d * absSin &&
        Math.abs(dx * sin - dz * cos) <= halfLength + w * absSin + d * absCos
      )
    },
  }
}
