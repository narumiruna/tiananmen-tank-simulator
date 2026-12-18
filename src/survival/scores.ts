const prefix = "tiananmen-tank-simulator.survival."

type ScoreKey = "best" | "overheadBest"

function read(key: ScoreKey) {
  try {
    return localStorage.getItem(prefix + key)
  } catch {
    return null
  }
}

function set(key: ScoreKey, value: number) {
  scores[key] = value
  try {
    localStorage.setItem(prefix + key, String(value))
  } catch {
    // Private browsing may allow only in-memory changes.
  }
}

function parseBest(raw: string | null) {
  const best = Number(raw)
  return Number.isSafeInteger(best) && best > 0 ? best : 0
}

export const scores = {
  best: parseBest(read("best")),
  overheadBest: parseBest(read("overheadBest")),
}

export function recordBest(cleared: number, overhead = false) {
  const key = overhead ? "overheadBest" : "best"
  scores[key] = Math.max(scores[key], parseBest(read(key)))
  if (cleared > scores[key]) set(key, cleared)
}

// A storage event can reach this tab after its final frame was rendered.
export function watchBest(overhead: boolean, signal: AbortSignal, show: (score: number) => void) {
  const key = overhead ? "overheadBest" : "best"
  window.addEventListener(
    "storage",
    (event) => {
      if (event.key !== prefix + key) return
      const score = parseBest(event.newValue)
      if (score <= scores[key]) return
      scores[key] = score
      show(score)
    },
    { signal },
  )
}
