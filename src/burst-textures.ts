import * as T from "three"
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js"

const size = 192

function texture(data: Uint8ClampedArray) {
  const map = new T.DataTexture(new Uint8Array(data.buffer), size, size)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// A hot pressure front with torn jets and a soft halo. Keep it separate from the
// persistent fire and smoke textures shared by the impact and the book blast.
export function muzzleTexture() {
  const data = new Uint8ClampedArray(size * size * 4)
  const noise = new ImprovedNoise()
  const { smoothstep } = T.MathUtils
  for (let i = 0; i < size * size; i++) {
    const x = (2 * (i % size)) / size - 1
    const y = (2 * Math.floor(i / size)) / size - 1
    const r = Math.hypot(x, y)
    const a = Math.atan2(y, x)
    const turbulence = noise.noise(6 * x, 6 * y, 1.2) + 0.45 * noise.noise(28 * x, 28 * y, 0.3)
    const jets = noise.noise(4 * Math.cos(a), 4 * Math.sin(a), 1.2 + turbulence)
    const heat = 0.37 + 0.31 * jets + 0.48 * turbulence - r
    const halo = (1 - r) ** 3
    const j = i * 4
    data[j] = 255
    data[j + 1] = 58 + 205 * smoothstep(heat, -0.06, 0.19)
    data[j + 2] = 12 + 243 * smoothstep(heat, 0.04, 0.28)
    data[j + 3] = 255 * (1 - smoothstep(r, 0.75, 1)) * (halo + smoothstep(heat, -0.1, 0.08))
  }
  return texture(data)
}

// Bake the ragged silhouette and lit folds once, not in the animation loop.
export function burstTextures() {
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
  return { fire: texture(fire), smoke: texture(smoke) }
}
