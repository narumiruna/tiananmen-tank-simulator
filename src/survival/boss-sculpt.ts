import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"

type Point = [number, number, number]

// One repeatable pitted surface per encounter. The same grooves catch the light
// in the bump map and collect grime in the albedo. No DOM or game RNG required.
export function castingGrain() {
  const n = 128
  const data = new Uint8Array(n * n * 4)
  let seed = 8729
  function noise() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const pits = Array.from({ length: n * n }, noise)
  const sample = (x: number, y: number) => pits[(x & (n - 1)) + (y & (n - 1)) * n]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4
      const streak = sample(x, y >> 3)
      const pock = sample(x, y) + sample(x + 1, y) + streak
      const patch =
        Math.sin(0.2454 * x + 1.6 * Math.sin(y * 0.1473)) *
        Math.cos(0.3927 * y + Math.sin(x * 0.2454))
      const rust = T.MathUtils.clamp(pock + 0.89 * patch - 1.81, 0, 1)
      const grain = 142 + 43 * streak + 69 * noise()
      data[i] = grain - 91 * rust
      data[i + 1] = Math.max(10, grain - rust * 194)
      data[i + 2] = Math.max(8, grain - rust * 205)
      data[i + 3] = 255
    }
  }
  const texture = new T.DataTexture(data, n, n)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

// The original back pieces are untextured. Project in model space, so the
// scale of wear stays consistent across cast plates, veins and salvaged parts.
export function weather(geometry: T.BufferGeometry, base: number) {
  const { position: p, normal } = geometry.attributes
  const uv = new T.BufferAttribute(new Float32Array(p.count * 2), 2)
  const tint = new T.BufferAttribute(new Float32Array(p.count * 3), 3)
  const color = new T.Color(base)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const stain = Math.sin(x * 71 + z * 5) * Math.cos(y * 18 - z * 56)
    const shade = 1.19 + 0.42 * normal.getY(i) + 0.38 * stain
    tint.setXYZ(i, color.r * shade, color.g * shade, color.b * shade)
    uv.setXY(i, 2.2 * x - 1.3 * z, 2.4 * y + 1.6 * z)
  }
  geometry.setAttribute("color", tint)
  geometry.setAttribute("uv", uv)
}

export function sculpt() {
  const metal: T.BufferGeometry[] = []
  const tissue: T.BufferGeometry[] = []
  function add(shape: T.BufferGeometry, color: number, steel: boolean) {
    weather(shape, color)
    const batch = steel ? metal : tissue
    // Extruded plates are nonindexed; retain the shared vertices of the
    // much denser organic surfaces when merging both into the same batch.
    if (!shape.index)
      shape.setIndex(Array.from({ length: shape.attributes.position.count }, (_, i) => i))
    batch.push(shape)
  }

  // Distort the surface of the swollen muscle, not the joint locations.
  function mass(color: number, at: Point, radii: Point, roll = 0) {
    const fine = Math.max(...radii) > 0.24
    const geo = new T.SphereGeometry(1, fine ? 28 : 15, fine ? 20 : 10)
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i)
      const z = p.getZ(i)
      const r =
        1 +
        0.075 * Math.sin(7 * x + 4 * y) * Math.sin(9 * z - y) +
        0.032 * Math.cos(14 * y + z) +
        0.024 * Math.sin(26 * x + 11 * y + 5 * z)
      p.setXYZ(i, x * r, y * r, z * r)
    }
    geo.computeVertexNormals()
    add(
      geo
        .scale(...radii)
        .rotateZ(roll)
        .translate(...at),
      color,
      false,
    )
  }

  // Sweep a taper along a spline, for vessels, bone spurs and reinforced hose.
  function cord(color: number, radius: number, path: Point[], tip = radius, steel = false) {
    const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)))
    const steps = path.length * 4
    const geo = new T.TubeGeometry(curve, steps, radius, 8)
    const p = geo.attributes.position
    const center = new T.Vector3()
    const v = new T.Vector3()
    for (let i = 0; i <= steps; i++) {
      curve.getPointAt(i / steps, center)
      const scale =
        T.MathUtils.lerp(1, tip / radius, i / steps) * (steel ? 1 : 1 + 0.09 * Math.sin(i * 2))
      for (let j = 0; j <= 8; j++) {
        const k = 9 * i + j
        v.fromBufferAttribute(p, k).sub(center).multiplyScalar(scale).add(center)
        p.setXYZ(k, v.x, v.y, v.z)
      }
    }
    if (tip !== radius) geo.computeVertexNormals()
    add(geo, color, steel)
  }

  function shaft(color: number, a: Point, b: Point, radius: number, end = radius, sides = 12) {
    const start = new T.Vector3(...a)
    const delta = new T.Vector3(...b).sub(start)
    const center = start.addScaledVector(delta, 0.5)
    const geo = new T.CylinderGeometry(end, radius, delta.length(), sides)
    const axis = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize())
    add(geo.applyQuaternion(axis).translate(center.x, center.y, center.z), color, true)
  }

  // Sheared corners and a narrow bevel keep the edges readable in grazing light.
  function plate(color: number, at: Point, dims: Point, roll = 0, pitch = 0) {
    const [width, height, depth] = dims
    const w = width / 2
    const h = height / 2
    const cut = Math.min(w, h) * 0.39
    const shape = new T.Shape()
    shape.moveTo(-w, -h + cut)
    shape.lineTo(-w + cut, -h)
    shape.lineTo(w, -h)
    shape.lineTo(w, h - cut)
    shape.lineTo(w - cut, h)
    shape.lineTo(-w, h)
    shape.closePath()
    const bevel = Math.min(0.009, depth * 0.23)
    const geo = new T.ExtrudeGeometry(shape, {
      depth,
      bevelSegments: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
    })
    add(
      geo
        .translate(0, 0, -depth / 2)
        .rotateX(pitch)
        .rotateZ(roll)
        .translate(...at),
      color,
      true,
    )
  }

  function mount(rig: T.Group, grain: T.DataTexture) {
    let skin: T.MeshStandardMaterial | undefined
    for (const shapes of [tissue, metal]) {
      if (!shapes.length) continue
      const steel = shapes === metal
      const geometry = mergeGeometries(shapes)
      const material = new T.MeshStandardMaterial({
        vertexColors: true,
        map: grain,
        bumpMap: grain,
        bumpScale: steel ? 0.005 : 0.0025,
        metalness: steel ? 0.47 : 0.02,
        roughness: steel ? 0.52 : 0.58,
        roughnessMap: grain,
      })
      const surface = new T.Mesh(geometry, material)
      surface.name = steel ? "Salvaged steel" : "Grafted tissue"
      surface.castShadow = surface.receiveShadow = true
      if (!steel) skin = material
      rig.add(surface)
    }
    return skin
  }
  return { mass, cord, shaft, plate, mount }
}
