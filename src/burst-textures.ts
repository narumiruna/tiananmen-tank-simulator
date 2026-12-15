import * as T from "three"
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js"

// Bake the ragged silhouette and lit folds once, not in the animation loop.
export function burstTextures() {
  const size = 192
  const fire = new Uint8ClampedArray(size * size * 4)
  const smoke = new Uint8ClampedArray(fire.length)
  const noise = new ImprovedNoise()
  const { smoothstep } = T.MathUtils
  for (let i = 0; i < size * size; i++) {
    const x = (2 * (i % size)) / size - 1
    const y = (2 * Math.floor(i / size)) / size - 1
    const radius = Math.hypot(x, y)
    let billows = 0
    for (let scale = 3; scale <= 48; scale *= 2) {
      billows += (3 / scale) * noise.noise(x * scale, y * scale, 0.7)
    }
    const density = 0.68 - radius + billows * 0.46
    const edge = 1 - smoothstep(radius, 0.73, 1)
    const heat = density + 0.23 * (1 - radius)
    const j = i * 4
    fire[j] = 255
    fire[j + 1] = 68 + 330 * heat
    fire[j + 2] = 18 + 340 * smoothstep(heat, 0.25, 0.88)
    fire[j + 3] = 255 * edge * smoothstep(heat, -0.1, 0.24)
    const shade = 176 + y * 44 + billows * 110
    smoke[j] = smoke[j + 1] = smoke[j + 2] = shade
    smoke[j + 3] = 255 * edge * smoothstep(density, -0.16, 0.48)
  }
  function texture(data: Uint8ClampedArray) {
    const map = new T.DataTexture(new Uint8Array(data.buffer), size, size)
    map.colorSpace = T.SRGBColorSpace
    map.generateMipmaps = true
    map.minFilter = T.LinearMipmapLinearFilter
    map.magFilter = T.LinearFilter
    map.needsUpdate = true
    return map
  }
  return { fire: texture(fire), smoke: texture(smoke) }
}
