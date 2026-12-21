import { cityBounds } from "../city"
import { clear, type Position, startZ } from "../game"

// Keep the original 2 m clearance grid. A closed border prevents row wrapping;
// align the rows so that a 16 x 16 tile never straddles the end of a row.
const spacing = 2
const side = 16
const tile = side * spacing
const left = Math.floor((cityBounds.west - spacing) / tile) * tile
const top = Math.floor((cityBounds.north - spacing) / tile) * tile
const width = Math.ceil((cityBounds.east + 2 * spacing - left) / tile) * side
const height = Math.ceil((cityBounds.south + 2 * spacing - top) / tile) * side
const neighbors = [1, -1, width, -width]

function index(x: number, z: number) {
  return Math.round((x - left) / spacing) + Math.round((z - top) / spacing) * width
}

function point(i: number): Position {
  return { x: left + (i % width) * spacing, z: top + Math.floor(i / width) * spacing }
}

function local(i: number) {
  return (i % side) + (Math.floor(i / width) % side) * side
}

export function distance(a: Position, b: Position) {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

// Label only the ground connected to the start. Each connected part of a tile
// gets its own region, so e.g. two bridge decks in one tile never form a link.
// The static labels and crossings are shared by all runs, including reloads.
let region: Int32Array
const exits: Map<number, number[]>[] = [new Map()]
const queue = new Int32Array(side * side)

// Test each discovered cell once, including cells shared by two tile frontiers.
function label(cell: number, id: number) {
  const x = left + (cell % width) * spacing
  const z = top + Math.floor(cell / width) * spacing
  region[cell] = clear(x, z, 0) ? id : -1
  return region[cell] > 0
}

// Each link stores consecutive (exit cell, entrance cell) pairs.
function connect(from: number, to: number) {
  const links = exits[region[from]]
  const target = region[to]
  const cells = links.get(target)
  if (cells) cells.push(from, to)
  else links.set(target, [from, to])
}

function buildRegions() {
  // One integer per coordinate, no positions or per-run routes for empty city blocks.
  region = new Int32Array(width * height) // zero means unvisited; negative means blocked
  const pending = [index(0, startZ)]
  for (let k = 0; k < pending.length; k++) {
    const seed = pending[k]
    const id = exits.length
    if (region[seed] || !label(seed, id)) continue
    exits.push(new Map())
    queue[0] = seed
    let size = 1
    const origin = seed - (seed % side) - (Math.floor(seed / width) % side) * width
    for (let head = 0; head < size; head++) {
      const current = queue[head]
      for (const offset of neighbors) {
        const cell = current + offset
        if (region[cell] === id || region[cell] < 0) continue
        if (region[cell]) {
          connect(current, cell)
          connect(cell, current)
          continue
        }
        const relative = cell - origin
        if (relative < 0 || relative >= width * side || relative % width >= side) {
          pending.push(cell)
        } else if (label(cell, id)) queue[size++] = cell
      }
    }
  }
}

// The player may fit closer to a corner at a different heading.
function nearest(p: Position) {
  const center = index(p.x, p.z)
  if (region[center] > 0) return center
  let best = 0
  let shortest = Infinity
  for (let row = -width; row <= width; row += width) {
    for (let i = center + row - 1; i <= center + row + 1; i++) {
      if (!(region[i] > 0)) continue
      const d = distance(point(i), p)
      if (d < shortest) {
        best = i
        shortest = d
      }
    }
  }
  return best
}

export function direct(from: Position, to: Position) {
  const steps = Math.ceil(distance(from, to))
  if (steps <= 4) return true
  if (!region) buildRegions()
  const dx = (to.x - from.x) / steps
  const dz = (to.z - from.z) / steps
  for (let i = 1; i < steps - 2; i++) {
    // Only cut across an open grid square. Rounding to its nearest vertex can
    // steer an enemy into the inside of a corner with no path back out.
    const x = Math.floor((from.x + i * dx - left) / spacing)
    const z = Math.floor((from.z + i * dz - top) / spacing)
    const j = x + z * width
    if (!(region[j] > 0 && region[j + 1] > 0 && region[j + width] > 0 && region[j + width + 1] > 0))
      return false
  }
  return true
}

export class Paths {
  private goal = 0
  private detours = new WeakMap<Position, { center?: Position; next: Position }>()
  private shortcuts = new WeakMap<Position, { start: number; goal: number; open: boolean }>()
  private toward = new Int32Array(0)
  private fields = new Map<number, Int32Array>()

  follow(player: Position) {
    if (!region) buildRegions()
    const goal = nearest(player)
    if (goal === this.goal) return
    const previous = region[this.goal]
    this.goal = goal
    const end = region[goal]
    if (end === previous) {
      this.fields.delete(end)
      return
    }
    // One reverse search over regions serves every pursuer. Reuse their fine
    // directions while the player stays in the same 32 m region.
    this.fields.clear()
    this.toward = new Int32Array(exits.length)
    this.toward[end] = end
    const pending = [end]
    for (let head = 0; head < pending.length; head++) {
      const current = pending[head]
      for (const id of exits[current].keys()) {
        if (this.toward[id]) continue
        this.toward[id] = current
        pending.push(id)
      }
    }
  }

  // Keep combat and spawn distances exact. For distant survivors don't trace
  // kilometres of the same road each frame. Movement still checks every step.
  straight(enemy: Position, player: Position) {
    if (Math.abs(enemy.x - player.x) < 128 && Math.abs(enemy.z - player.z) < 128)
      return direct(enemy, player)
    const start = index(enemy.x, enemy.z)
    const cached = this.shortcuts.get(enemy)
    if (cached?.start === start && cached.goal === this.goal) return cached.open
    const open = direct(enemy, player)
    this.shortcuts.set(enemy, { start, goal: this.goal, open })
    return open
  }

  // Only regions containing a detouring enemy need a fine field. Start at
  // every usable crossing into the next region (or at the player themselves).
  private next(center: number) {
    const id = region[center]
    if (!id) return 0
    const cached = this.fields.get(id)
    if (cached) return cached[local(center)]
    const field = new Int32Array(side * side)
    const links = exits[id].get(this.toward[id])
    let size = 0
    if (links) {
      for (let i = 0; i < links.length; i += 2) {
        const from = links[i]
        field[local(from)] = links[i + 1]
        queue[size++] = from
      }
    } else {
      field[local(this.goal)] = this.goal
      queue[size++] = this.goal
    }
    for (let head = 0; head < size; head++) {
      const current = queue[head]
      for (const offset of neighbors) {
        const cell = current + offset
        if (region[cell] !== id || field[local(cell)]) continue
        field[local(cell)] = current
        queue[size++] = cell
      }
    }
    this.fields.set(id, field)
    return field[local(center)]
  }

  spawn(
    player: Position,
    min: number,
    max: number,
    random: () => number,
    accept: (p: Position) => boolean,
  ) {
    if (!this.goal) return
    const radius = Math.ceil(max / spacing)
    const span = radius * 2 + 1
    const count = span * span
    const center = point(index(player.x, player.z))
    let i = Math.floor(random() * count)
    // 197 is prime and larger than the widest spawn window (87 cells). Even a
    // constant RNG visits every local candidate once, never the rest of town.
    for (let n = 0; n < count; n++, i = (i + 197) % count) {
      const x = center.x + ((i % span) - radius) * spacing
      const z = center.z + (Math.floor(i / span) - radius) * spacing
      if (x < cityBounds.west || x > cityBounds.east || !(region[index(x, z)] > 0)) continue
      const d = (x - player.x) ** 2 + (z - player.z) ** 2
      if (d >= min * min && d <= max * max && accept({ x, z })) return { x, z }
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
      // A boss can finish a leap or a dash far from its previous edge.
      if (route && distance(enemy, route.center ?? route.next) > 4) {
        this.detours.delete(enemy)
        route = undefined
      }
      if (!route) {
        if (straight && advance(player)) return
        if (!this.goal) return
        const center = nearest(enemy)
        const next = this.next(center)
        if (!next) return
        route = { center: point(center), next: point(next) }
        this.detours.set(enemy, route)
      }
      if (route.center) {
        if (distance(enemy, route.center) > 1e-6 && advance(route.center)) continue
        route.center = undefined
      }
      if (!advance(route.next)) {
        this.detours.delete(enemy)
        return
      }
      if (distance(enemy, route.next) < 1e-6) this.detours.delete(enemy)
      if (travel > 0) straight = this.straight(enemy, player)
    }
  }
}
