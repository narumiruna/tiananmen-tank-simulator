import * as T from "three"
import { bookRadius } from "./book"
import { burstTextures } from "./burst-textures"
import { preferences } from "./preferences"

const { cos, sin, min } = Math
const { smoothstep } = T.MathUtils

// One draw per texture. Offset in view space so sheets and billows face either camera.
function billboards(root: T.Group, map: T.Texture, count: number, order: number) {
  const plane = new T.PlaneGeometry()
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex(plane.index)
  geometry.setAttribute("position", plane.attributes.position)
  geometry.setAttribute("uv", plane.attributes.uv)
  const data = new T.InstancedInterleavedBuffer(new Float32Array(count * 10), 10)
  data.setUsage(T.DynamicDrawUsage)
  const center = new T.InterleavedBufferAttribute(data, 3, 0)
  const shape = new T.InterleavedBufferAttribute(data, 3, 3)
  const tint = new T.InterleavedBufferAttribute(data, 4, 6)
  geometry.setAttribute("center", center)
  geometry.setAttribute("shape", shape)
  geometry.setAttribute("tint", tint)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { stamp: { value: map } },
    vertexShader: `attribute vec3 center, shape;
    attribute vec4 tint;
    varying vec2 st;
    varying vec4 dye;
    void main(){
      st=uv;
      dye=tint;
      vec4 p=modelViewMatrix*vec4(center,1.);
      float c=cos(shape.z), s=sin(shape.z);
      // A close throw can send debris through the camera. Limit its screen size.
      dye.a*=smoothstep(0.5,5.,-p.z);
      p.xy+=mat2(c,s,-s,c)*(position.xy*shape.xy)*min(1.,-p.z/15.);
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader: `uniform sampler2D stamp;
    varying vec2 st;
    varying vec4 dye;
    void main(){
      gl_FragColor=texture2D(stamp,st)*dye;
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  root.add(mesh)
  const color = new T.Color()
  return {
    clear() {
      mesh.visible = false
      geometry.instanceCount = 0
      data.needsUpdate = true
    },
    draw(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      angle: number,
      hex: number,
      alpha: number,
    ) {
      mesh.visible = true
      const i = geometry.instanceCount++
      center.setXYZ(i, x, y, z)
      shape.setXYZ(i, w, h, angle)
      color.setHex(hex)
      tint.setXYZW(i, color.r, color.g, color.b, alpha)
    },
  }
}

function sheet(cover: boolean) {
  const pixels = new Uint8Array(32 * 44 * 4)
  const ink = cover ? [255, 220, 124, 255] : [159, 118, 86, 255]
  const paper = cover ? [181, 38, 37, 255] : [255, 242, 199, 255]
  const border = cover ? [98, 26, 17, 255] : ink
  for (let y = 0; y < 44; y++) {
    for (let x = 0; x < 32; x++) {
      const edge = x < 2 || x >= 30 || y < 2 || y >= 42
      const text = x >= 6 && x < (y < 18 ? 17 : 26) && y >= 12 && y < 36 && y % 6 < 2
      pixels.set(edge ? border : text ? ink : paper, 4 * (y * 32 + x))
    }
  }
  const map = new T.DataTexture(pixels, 32, 44)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

function shockwave() {
  // Faint fill, secondary ripple, then a bright rim with a dark outline.
  const bands = [
    [0, 0xff5011, 0.17],
    [0.934, 0xff5011, 0.17],
    [0.94, 0xffb04b, 0.75],
    [0.946, 0xff5011, 0.17],
    [0.98, 0xa74516, 0.74],
    [0.986, 0xffbf54, 1],
    [0.994, 0xffbf54, 1],
    [1, 0x922f0b, 0.85],
  ]
  const geometry = new T.RingGeometry(0, 1, 96, bands.length - 1)
  const vertices = geometry.attributes.position
  const colors = new T.BufferAttribute(new Float32Array(vertices.count * 4), 4)
  for (const [i, [radius, hex, alpha]] of bands.entries()) {
    const color = new T.Color(hex)
    for (let j = 0; j <= 96; j++) {
      const angle = (j * Math.PI) / 48
      const k = i * 97 + j
      vertices.setXYZ(k, radius * cos(angle), radius * sin(angle), 0)
      colors.setXYZW(k, color.r, color.g, color.b, alpha)
    }
  }
  geometry.setAttribute("color", colors)
  const ring = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.055
  ring.renderOrder = -5
  return ring
}

const budgets = {
  low: { particles: 28, sparks: 45 },
  medium: { particles: 56, sparks: 89 },
  high: { particles: 84, sparks: 134 },
}

export function createBookBlast(scene: T.Scene) {
  const root = new T.Group()
  const light = new T.PointLight(0xff9223, 0, 19, 1.7)
  scene.add(root, light)
  const maps = burstTextures()
  // Draw beneath the horde's health and damage indicators.
  // Sample the full pool once so changing quality never draws from gameplay's random stream.
  const capacity = budgets.high.particles
  const smoke = billboards(root, maps.smoke, capacity, -4)
  const fire = billboards(root, maps.fire, capacity, -3)
  const pages = billboards(root, sheet(false), capacity, -1)
  const covers = billboards(root, sheet(true), Math.ceil(capacity / 6), -1)
  const ring = shockwave()
  const particles = Array.from({ length: capacity }, (_, i) => ({
    angle: i * 2.39996,
    reach: Math.random(),
    lift: Math.random(),
    life: Math.random(),
    size: Math.random(),
  }))
  const rays = new T.BufferGeometry()
  const ends: number[] = []
  for (let i = 0; i < budgets.high.sparks; i++) {
    const r = 2 + Math.random() * 11.5
    const x = r * cos(i * 2.39996)
    const y = 2.3 + 6.1 * Math.random()
    const z = r * sin(i * 2.39996)
    ends.push(x, y, z, 0.87 * x, 0.87 * y, 0.87 * z)
  }
  rays.setAttribute("position", new T.Float32BufferAttribute(ends, 3))
  const sparks = new T.LineSegments(
    rays,
    new T.LineBasicMaterial({ color: 0xffdb78, transparent: true, depthWrite: false }),
  )
  sparks.renderOrder = -2
  root.add(ring, sparks)

  function reset() {
    root.visible = false
    light.intensity = 0
  }
  reset()
  return {
    reset,
    start(point: T.Vector3) {
      root.position.copy(point)
      light.position.copy(point).y += 1.85
      root.visible = true
    },
    update(age: number, reduced: boolean, overhead: boolean) {
      if (!root.visible) return
      if (age >= (reduced ? 0.79 : 3.85)) return reset()
      smoke.clear()
      fire.clear()
      pages.clear()
      covers.clear()
      ring.visible = age < 1.65
      ring.scale.setScalar(bookRadius * (reduced ? 1 : 1 - (1 - min(age / 0.47, 1)) ** 3))
      ring.material.opacity = 1 - smoothstep(age, 0.77, 1.65)
      light.intensity = reduced ? 0 : (overhead ? 650 : 1800) * (1 - smoothstep(age, 0.024, 0.68))
      sparks.visible = !reduced && age < 1.1
      if (reduced) {
        fire.draw(0, 0.5, 0, 4, 3, 0, 0xfff2be, 0.44 * (1 - smoothstep(age, 0.1, 0.79)))
        return
      }
      const budget = budgets[preferences.shared.effectQuality]
      rays.setDrawRange(0, budget.sparks * 2)
      sparks.scale.setScalar(1 - Math.exp(-4.8 * age))
      sparks.position.y = -4 * age * age
      sparks.material.opacity = 1 - age / 1.1
      const spread = 1 - Math.exp(-8 * age)
      const growth = 0.42 + 0.58 * spread
      const haze = (overhead ? 0.24 : 0.75) * (1 - smoothstep(age, 0.46, 2.38))
      const heat = 1 - smoothstep(age, 0.13, 0.94)
      const ember = haze * 0.52 * (1 - smoothstep(age, 0.46, 1.45))
      for (let i = 0; i < budget.particles; i++) {
        const { angle, reach, lift, life, size } = particles[i]
        const x = cos(angle) * spread
        const z = sin(angle) * spread
        if (haze > 0) {
          // Each trio forms one lobe of the cap, a piece of the stem and ground dust.
          const r = 3 + 9 * reach
          if (i % 3 === 0) {
            const cap = 3.1 + 2.9 * reach
            const y = min(6.12, 0.65 + age * 8.4) + size + age * 0.23
            const w = (5.4 + 3.4 * life + age * 0.5) * growth
            smoke.draw(x * cap, y, z * cap, w, w * 0.72, 0.25 * sin(angle), 0x938078, haze)
            if (ember > 0)
              fire.draw(x * cap, y - 0.9, z * cap, w * 0.74, w * 0.43, 0, 0xff812c, ember)
          } else if (i % 3 === 1) {
            const w = (3 + life * 2 + age * 0.5) * growth
            const y = lift * min(7.65, 1 + age * 10)
            smoke.draw(x * r * 0.13, y, z * r * 0.13, w, w, angle, 0x76605b, haze * 0.78)
          } else {
            const w = (5 + life * 7 + age * 2) * growth
            smoke.draw(x * r, age * (0.6 + lift), z * r, w, w * 0.7, 0, 0xffdfb5, haze * 0.42)
          }
        }
        if (heat > 0 && i < 26) {
          const r = 1 + lift * 3.9
          const w = (3.2 + size * 3.9) * growth
          fire.draw(x * r, (0.8 + life * 5) * spread, z * r, w, w, angle, 0xffb349, heat * 0.8)
        }
        // Sheets shoot out, spiral down and turn edge-on as they tumble.
        const k = (age - 0.07 - 0.11 * reach) / (1.77 + 1.9 * life)
        if (k <= 0 || k >= 1) continue
        const a = angle + 2.08 * k
        const r = (1 - (1 - k) ** 6) * (6.6 + 7.9 * reach)
        const y = (1 - (1 - k) ** 7) * (1 - k ** 1.16) * (3.25 + 5.65 * lift)
        const h = 0.88 * (0.76 + 0.56 * size)
        const w = h * 0.725 * (0.28 + 0.72 * Math.abs(cos(lift * 22 + k * 11)))
        const alpha = smoothstep(k, 0, 0.06) * (1 - smoothstep(k, 0.74, 1))
        const batch = i % 6 ? pages : covers
        batch.draw(cos(a) * r, y, sin(a) * r, w, h, a + 3 * k + 0.52 * sin(12 * k), 0xffffff, alpha)
      }
      if (heat > 0) {
        fire.draw(0, 0.55, 0, 36, 2.6, 0, 0xffee9a, 0.75 * heat)
        fire.draw(0, 1.95, 0, 12, 9, 0, 0xffffff, heat)
      }
    },
  }
}
