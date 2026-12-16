// A selection is a preview, not a write to the active design.
type Id = string | null
export function garageSelection(ids: string[], active: Id, preferred?: Id) {
  const order = [null, ...ids]
  let index = order.indexOf(preferred === undefined ? active : preferred)
  if (index < 0) index = Math.max(0, order.indexOf(active))
  let revision = 0

  return {
    get index() {
      return index
    },
    get selected() {
      return order[index]
    },
    get active() {
      return active
    },
    select(next: number) {
      index = (next + order.length) % order.length
      revision++
    },
    relative(i: number) {
      const distance = (i - index + order.length) % order.length
      return distance > order.length / 2 ? distance - order.length : distance
    },
    async apply(commit: (id: Id) => Promise<void>) {
      const id = order[index]
      await commit(id)
      active = id
    },
    async load<T>(read: (id: Id) => Promise<T>) {
      const request = ++revision
      try {
        const value = await read(order[index])
        if (request === revision) return value
      } catch (error) {
        if (request === revision) throw error
      }
    },
  }
}
