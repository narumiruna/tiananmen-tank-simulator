import * as T from "three"

const { smoothstep } = T.MathUtils
const size = 384

// Periodic value noise. Leave the simulation's random stream alone, including in the garage.
function grain() {
  let seed = 27
  const tile = Float32Array.from({ length: size * size }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 - 0.5
  })
  return (x: number, y: number, width: number, height = width) => {
    const u = x / width
    const v = y / height
    const left = Math.floor(u)
    const right = (left + 1) % (size / width)
    const top = Math.floor(v) * size
    const bottom = (top + size) % ((size / height) * size)
    const dx = smoothstep(u - left, 0, 1)
    const dy = smoothstep(v - Math.floor(v), 0, 1)
    const a = tile[top + left] * (1 - dx) + tile[top + right] * dx
    const b = tile[bottom + left] * (1 - dx) + tile[bottom + right] * dx
    return a * (1 - dy) + b * dy
  }
}

function texture(pixels: Uint8ClampedArray) {
  const map = new T.DataTexture(new Uint8Array(pixels.buffer), size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// The red, green and blue channels drive Three's bump, roughness and metalness samplers.
// A chip breaks through the paint to smoother metal; its oxidized rim stays rough.
function bake(welded: boolean) {
  const noise = grain()
  const paint = new Uint8ClampedArray(size * size * 4)
  const relief = new Uint8ClampedArray(paint.length)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x)
      const grit = noise(x, y, 1)
      const cast = noise(x, y, 3) + grit * 0.75
      const stains = noise(x, y, 96) + 0.62 * noise(x, y, 24) + 0.36 * noise(x, y, 8)
      const streak = noise(x, y, 4, 96) + 0.5 * noise(x, y, 2, 24)
      const wear = stains * 0.56 + cast * 0.68 + streak * 0.32
      const steel = smoothstep(wear, 0.42, 0.53)
      const rust = smoothstep(wear, 0.32, 0.46) * (1 - steel)
      const wet = smoothstep(stains + streak * 0.32, -0.33, 0.37)
      let bead = 0
      let seam = 0
      if (welded) {
        // The turret's shoulder and skirt are 690 mm apart. Scalloped bead and heat stain.
        const d = Math.min(y, size - y) + cast * 1.5
        bead = (1 - smoothstep(d, 2, 7)) * (0.78 + 0.22 * Math.sin((x * Math.PI) / 4 + d))
        seam = 1 - smoothstep(d, 6, 15)
      }
      const shade = 219 + 54 * stains + 36 * streak + 66 * cast - 80 * seam + 150 * bead
      paint[i] = shade - 148 * steel - 26 * rust
      paint[i + 1] = shade - 138 * steel - 128 * rust
      paint[i + 2] = shade - 116 * steel - 166 * rust
      paint[i + 3] = 255
      relief[i] = 113 + 115 * cast - 104 * steel + 121 * bead
      relief[i + 1] = 165 - 94 * wet + 57 * cast + 105 * rust - 32 * steel - 33 * bead
      relief[i + 2] = 78 + 38 * wet - 44 * rust + 157 * steel + 115 * bead
      relief[i + 3] = 255
    }
  }
  // Broken cuts leave a dark trough beside a fine polished lip.
  for (let mark = 0; mark < 48; mark++) {
    const start = 48 + ((mark * 121) % 288)
    const slope = 1.4 * noise(mark, 6, 1)
    const length = 9 + ((mark * 11) % 36)
    for (let t = 0; t < length; t++) {
      if (noise(mark, t, 1) > 0.23) continue
      const y = 48 + ((mark * 67) % 288) + Math.round(slope * t)
      const i = 4 * (y * size + start + t)
      paint.set([95, 86, 82], i)
      relief.set([48, 135, 170], i)
      paint.set([246, 248, 255], i + size * 4)
      relief.set([201, 54, 220], i + size * 4)
    }
  }
  const map = texture(paint)
  map.colorSpace = T.SRGBColorSpace
  return { map, relief: texture(relief) }
}

// Stock enamel is muted olive, not bare metal. Keep the GLB slot names for wrap selection.
const finishes: Record<string, [color: number, roughness: number, metalness: number]> = {
  "Sage enamel": [0x818779, 0.79, 0.55],
  "Faded enamel": [0x909689, 0.75, 0.54],
  "Dark green": [0x596353, 0.8, 0.6],
  Steel: [0xb2b0a6, 0.61, 0.71],
  Manganese: [0x817f78, 0.76, 0.6],
  "Weathered edges": [0xc4bcaf, 0.52, 0.76],
  Ivory: [0xfffae8, 0.94, 0.15],
  "Safety ochre": [0xc58b48, 0.92, 0.15],
}

// GLB hard edges split the chamfer vertices from the plate. Keep the baked occlusion,
// but scuff those facets and warm the grime in the recesses of the running gear.
function surface(mesh: T.Mesh, turret: boolean) {
  const g = mesh.geometry
  const p = g.getAttribute("position")
  const n = g.getAttribute("normal")
  const ao = g.getAttribute("color")
  const gear = /^(Pad|Wheel)/.test(mesh.parent?.name ?? "")
  const uv = new T.BufferAttribute(new Float32Array(2 * p.count), 2)
  const tint = new T.BufferAttribute(new Float32Array(3 * p.count), 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const nx = Math.abs(n.getX(i))
    const ny = Math.abs(n.getY(i))
    const nz = Math.abs(n.getZ(i))
    // Map each half of the curved casting from front to back, without a stretched seam.
    if (turret && y < 1.05) {
      // Above the shoulder the casting curves inward more than it rises.
      const height = y + Math.max(0, y - 0.914) * 1.45
      uv.setXY(i, Math.atan2(Math.abs(x), -z) * 1.3, (height - 0.224) / 0.69)
    } else if (ny > 0.83) uv.setXY(i, x, z)
    else if (nx > 0.83) uv.setXY(i, z, y)
    else if (nz > 0.83) uv.setXY(i, x, y)
    else uv.setXY(i, x + z * 0.89, y + z * 0.23 - x * 0.16)
    const edge = !turret && Math.max(nx, ny, nz) < 0.79 && Math.min(nx, ny, nz) < 0.05
    const occlusion = ao.getX(i)
    const light = occlusion * (edge ? 2.75 : 1)
    const dirt = gear ? 0.42 + (1 - Math.abs(x) * 2) * 0.4 : 0
    tint.setXYZ(i, light * (1 + dirt * 0.34), light * (1 - dirt * 0.14), light * (1 - dirt * 0.4))
  }
  g.setAttribute("uv", uv)
  g.setAttribute("color", tint)
}

export function weather(model: T.Object3D, patina: T.Texture) {
  patina.wrapS = patina.wrapT = T.RepeatWrapping
  patina.colorSpace = T.SRGBColorSpace
  patina.anisotropy = 4
  const plate = bake(false)
  const casting = bake(true)
  // Studio teardown and context loss both release the original patina.
  patina.addEventListener("dispose", () => {
    for (const { map, relief } of [plate, casting]) {
      map.dispose()
      relief.dispose()
    }
  })
  const finished = new Set<T.MeshStandardMaterial>()
  model.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    mesh.castShadow = mesh.receiveShadow = true
    const turret = mesh.parent?.name === "TurretPaint" && mesh.material.name === "Sage enamel"
    // Pad/wheel geometry is shared. The barrel already has its own UVs.
    if (!mesh.geometry.hasAttribute("uv")) surface(mesh, turret)
    if (turret) mesh.material = mesh.material.clone()
    const m: T.MeshStandardMaterial = mesh.material
    if (finished.has(m)) return
    finished.add(m)
    const finish = finishes[m.name]
    if (finish) {
      const [color, roughness, metalness] = finish
      const { map, relief } = turret ? casting : plate
      m.color.setHex(color)
      m.map = map
      m.aoMap = patina
      m.aoMapIntensity = 0.36
      m.bumpMap = m.roughnessMap = relief
      m.bumpScale = turret ? 0.012 : 0.009
      m.roughness = roughness
      m.metalness = metalness
      if (m.name.includes("enamel") || m.name === "Dark green") m.metalnessMap = relief
    } else {
      m.map = m.bumpMap = patina
      m.bumpScale = 0.004
      if (m.name === "Canvas") m.color.setHex(0x745f4c)
      if (m.name === "Ruby" || m.name === "Amber") m.emissive.copy(m.color).multiplyScalar(0.32)
    }
  })
}
