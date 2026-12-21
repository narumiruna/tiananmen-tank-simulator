import * as T from "three"

// A seamless field of turbulent density shared by the clouds, smoke and light shafts.
export function turbulence() {
  const size = 256
  const field = new Float32Array(size * size)
  let seed = 425
  for (let cells = 8; cells <= size; cells *= 2) {
    const grid = Float32Array.from({ length: cells ** 2 }, () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647 - 0.5
    })
    const gain = 0.58 * (8 / cells) ** 0.68
    for (let y = 0; y < size; y++) {
      const v = (y * cells) / size
      const lo = Math.floor(v) * cells
      const hi = (lo + cells) % grid.length
      const t = T.MathUtils.smoothstep(v % 1, 0, 1)
      for (let x = 0; x < size; x++) {
        const u = (x * cells) / size
        const a = Math.floor(u)
        const b = (a + 1) % cells
        const s = T.MathUtils.smoothstep(u % 1, 0, 1)
        const p = T.MathUtils.lerp(grid[lo + a], grid[lo + b], s)
        const q = T.MathUtils.lerp(grid[hi + a], grid[hi + b], s)
        field[y * size + x] += gain * T.MathUtils.lerp(p, q, t)
      }
    }
  }
  const data = Uint8Array.from(field, (v) => T.MathUtils.clamp(128 + 255 * v, 0, 255))
  const map = new T.DataTexture(data, size, size, T.RedFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// Keep small, bright highlights in the reflections without lighting all of the shadows.
// Three prefilters this HDR panorama once for the different roughness levels on wet metal.
export function reflections() {
  const width = 256
  const height = width / 2
  const data = new Uint16Array(width * height * 4)
  let index = 0
  for (let y = 0; y < height; y++) {
    const elevation = Math.PI * ((y + 0.5) / height - 0.5)
    const sky = 0.013 + 0.024 * T.MathUtils.smoothstep(elevation, -0.12, 0.12)
    for (let x = 0; x < width; x++) {
      const azimuth = 2 * Math.PI * ((x + 0.5) / width - 0.5)
      const moon = (azimuth + 1.14) ** 2 + (elevation - 0.4) ** 2
      const blue = sky + 0.38 * Math.exp(-moon * 9) + 5 * Math.exp(-moon * 220)
      const windows = Math.sin(azimuth * 13) ** 16 * Math.cos(azimuth * 5) ** 6
      const amber = 3.3 * windows * Math.exp(-((elevation - 0.18) ** 2) * 225)
      data[index++] = T.DataUtils.toHalfFloat(blue * 0.48 + amber)
      data[index++] = T.DataUtils.toHalfFloat(blue * 0.69 + amber * 0.34)
      data[index++] = T.DataUtils.toHalfFloat(blue + amber * 0.1)
      data[index++] = T.DataUtils.toHalfFloat(1)
    }
  }
  const map = new T.DataTexture(data, width, height, T.RGBAFormat, T.HalfFloatType)
  map.mapping = T.EquirectangularReflectionMapping
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
