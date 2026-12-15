import { clear, limits, type Position } from "../game"

// Use the same conservative clearance for supplies, spawns and pursuit. Pad the
// grid with one closed cell on every side so a route can never wrap across a row.
const spacing = 2
const left = Math.floor(limits.west / spacing) * spacing - spacing
const top = Math.floor(limits.north / spacing) * spacing - spacing
const width = Math.ceil((limits.east - left) / spacing) + 2
const height = Math.ceil((limits.south - top) / spacing) + 2
const cells = Array.from({ length: width * height }, (_, i) => {
  const x = left + (i % width) * spacing
  const z = top + Math.floor(i / width) * spacing
  return clear(x, z, 0) ? { x, z } : undefined
})
const neighbors = [1, -1, width, -width]

function index(x: number, z: number) {
  return Math.round((x - left) / spacing) + Math.round((z - top) / spacing) * width
}

export function distance(a: Position, b: Position) {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

// The player may fit closer to a corner at a different heading.
function nearest(p: Position) {
  const center = index(p.x, p.z)
  if (cells[center]) return center
  let best = 0
  let shortest = Infinity
  for (let row = -width; row <= width; row += width) {
    for (let i = center + row - 1; i <= center + row + 1; i++) {
      const cell = cells[i]
      if (cell && distance(cell, p) < shortest) {
        best = i
        shortest = distance(cell, p)
      }
    }
  }
  return best
}

export function direct(from: Position, to: Position) {
  const steps = Math.ceil(distance(from, to))
  if (steps <= 4) return true
  const dx = (to.x - from.x) / steps
  const dz = (to.z - from.z) / steps
  for (let i = 1; i < steps - 2; i++) {
    // Only cut across an open grid square. Rounding to its nearest vertex can
    // steer an enemy into the inside of a corner with no path back out.
    const x = Math.floor((from.x + i * dx - left) / spacing)
    const z = Math.floor((from.z + i * dz - top) / spacing)
    const j = x + z * width
    if (!cells[j] || !cells[j + 1] || !cells[j + width] || !cells[j + width + 1]) return false
  }
  return true
}

export class Paths {
  private goal = 0
  private detours = new WeakMap<Position, { center: number; next: number }>()
  private next = new Int16Array(cells.length)
  private queue = new Int16Array(cells.length)

  // One reverse breadth-first search serves every pursuer, even at the cap.
  follow(player: Position) {
    const goal = nearest(player)
    if (goal === this.goal) return
    this.goal = goal
    this.next.fill(0)
    this.next[goal] = goal
    this.queue[0] = goal
    let size = 1
    for (let head = 0; head < size; head++) {
      const current = this.queue[head]
      for (const offset of neighbors) {
        const cell = current + offset
        if (!cells[cell] || this.next[cell]) continue
        this.next[cell] = current
        this.queue[size++] = cell
      }
    }
  }

  spawn(
    player: Position,
    min: number,
    max: number,
    random: () => number,
    accept: (p: Position) => boolean,
  ) {
    let i = Math.floor(random() * cells.length)
    // A prime stride larger than either dimension visits each cell once, even
    // with a constant RNG. Never fall back to spawning in view or out of bounds.
    for (let n = 0; n < cells.length; n++, i = (i + 197) % cells.length) {
      const p = cells[i]
      if (!p || !this.next[i]) continue
      const d = distance(player, p)
      if (d >= min && d <= max && accept(p)) return p
    }
  }

  move(enemy: Position & { heading: number }, player: Position, travel: number, straight: boolean) {
    const advance = (to: Position) => {
      const d = distance(enemy, to)
      if (!d) return false
      const used = Math.min(travel, d)
      const ratio = used / d
      const x = enemy.x + (to.x - enemy.x) * ratio
      const z = enemy.z + (to.z - enemy.z) * ratio
      if (!clear(x, z, 0)) return false
      enemy.heading = Math.atan2(to.x - enemy.x, enemy.z - to.z)
      enemy.x = x
      enemy.z = z
      travel -= used
      return true
    }
    // Finish a whole grid edge before retrying a shortcut to avoid oscillating
    // at corners. Spend any distance left in this tick on the next leg.
    while (travel > 0 && (enemy.x !== player.x || enemy.z !== player.z)) {
      let route = this.detours.get(enemy)
      if (!route) {
        if (straight && advance(player)) return
        const center = nearest(enemy)
        route = { center, next: this.next[center] }
        this.detours.set(enemy, route)
      }
      const center = cells[route.center]
      if (center && distance(enemy, center) > 1e-6 && advance(center)) continue
      route.center = 0
      const target = cells[route.next]
      if (!target || !advance(target)) {
        this.detours.delete(enemy)
        return
      }
      if (distance(enemy, target) < 1e-6) this.detours.delete(enemy)
      if (travel > 0) straight = direct(enemy, player)
    }
  }
}
