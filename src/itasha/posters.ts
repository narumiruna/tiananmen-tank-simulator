import { createDesign, type Design } from "./design"
import { loadDesign, type Summary } from "./storage"

// Older summaries contain flat painted panels. Upgrade visible cards in memory,
// one at a time, without moving the player's camera or rewriting the collection.
export function setupPosters(signal: AbortSignal, images: HTMLImageElement[], items: Summary[]) {
  const pending = new Set<HTMLImageElement>()
  const urls = new Map<HTMLImageElement, string>()
  let render: ((design: Design) => Promise<Blob | null>) | undefined
  let running = false
  function show(image: HTMLImageElement, blob: Blob) {
    const old = urls.get(image)
    if (old) URL.revokeObjectURL(old)
    const url = URL.createObjectURL(blob)
    urls.set(image, url)
    image.src = url
  }

  async function fill() {
    if (running || !render || signal.aborted) return
    running = true
    for (const image of pending) {
      pending.delete(image)
      const item = items[images.indexOf(image) - 1]
      try {
        const design = item ? await loadDesign(item.id) : createDesign()
        if (signal.aborted) return
        const poster = await render(design)
        if (signal.aborted) return
        if (poster) show(image, poster)
      } catch {
        // The original thumbnail and name still work if a layer is unavailable.
      }
      observer.unobserve(image)
    }
    running = false
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const image = entry.target as HTMLImageElement
      if (!entry.isIntersecting) pending.delete(image)
      else pending.add(image)
    }
    void fill()
  })
  images.forEach((image, index) => {
    const item = items[index - 1]
    image.loading = "lazy"
    if (item?.poster) {
      image.onerror = () => {
        image.onerror = null
        show(image, item.thumbnail)
        observer.observe(image)
      }
      show(image, item.poster)
    } else {
      if (item) show(image, item.thumbnail)
      observer.observe(image)
    }
  })
  signal.addEventListener("abort", () => {
    observer.disconnect()
    pending.clear()
    for (const image of images) image.onerror = null
    for (const url of urls.values()) URL.revokeObjectURL(url)
    urls.clear()
  })
  return (poster: (design: Design) => Promise<Blob | null>) => {
    render = poster
    void fill()
  }
}
