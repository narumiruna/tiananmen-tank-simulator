import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { context2D } from "./dom"
import { bridgeLength, bridgeNorth, bridges, deckHeight, riverBeds } from "./terrain"

const { PI, sin, cos } = Math
const sides = [-1, 1]
const marble = 0xeee6d5
const stone = 0xbab2a5
const gold = 0xfbb541
const ochre = 0xb36819
const red = 0xb52716
const timber = 0x541e15
const jade = 0x18736a
const indigo = 0x123951

// The rampart was drawn on a 90 × 14.2 grid. Bridge axes and facade fittings use metres.
const wallScaleX = 114 / 90
const wallScaleY = 12 / 14.2
const terraceY = 14.5 * wallScaleY
const portraitY = 8.56
const hallWidth = 57.14
const hallDepth = 20.97

function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  const ctx = context2D(canvas)
  draw(ctx)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

function plaster() {
  return paint(2048, 512, (c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 512)
    gradient.addColorStop(0, "#691c12")
    gradient.addColorStop(0.065, "#b33c2d")
    gradient.addColorStop(0.58, "#97312c")
    gradient.addColorStop(0.93, "#9c332d")
    gradient.addColorStop(1, "#68201a")
    c.fillStyle = gradient
    c.fillRect(0, 0, 2048, 512)
    const random = THREE.MathUtils.seededRandom
    for (let i = 0; i < 44000; i++) {
      c.fillStyle = i % 2 ? "#ffdeaa06" : "#3c1a1207"
      c.fillRect(random() * 2048, random() * 512, 1 + random() * 6, 1 + random() * 8)
    }
  })
}

function inscription(words: string) {
  return paint(2048, 256, (c) => {
    c.fillStyle = "#b81115"
    c.fillRect(0, 0, 2048, 256)
    c.strokeStyle = "#fff1c9"
    c.lineWidth = 11
    c.strokeRect(6, 6, 2036, 244)
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.font = 'bold 166px "Microsoft YaHei", "PingFang SC", "WenQuanYi Zen Hei", sans-serif'
    c.fillStyle = "#fff6d9"
    c.shadowColor = "#53120d"
    c.shadowOffsetY = 5
    Array.from(words, (ch, i) => c.fillText(ch, 54 + ((i + 0.5) * 1940) / words.length, 135))
  })
}

function rosette() {
  return paint(512, 512, (c) => {
    c.fillStyle = "#820f12"
    c.fillRect(0, 0, 512, 512)
    c.translate(256, 256)
    const shade = c.createRadialGradient(0, -30, 0, 0, 0, 238)
    shade.addColorStop(0, "#ff4b19")
    shade.addColorStop(1, "#ad0808")
    c.strokeStyle = "#f9bc4e"
    c.lineWidth = 8
    c.fillStyle = shade
    c.beginPath()
    c.arc(0, 0, 233, 0, 2 * PI)
    c.fill()
    c.stroke()
    for (let i = 0; i < 24; i++) {
      c.rotate(PI / 12)
      c.beginPath()
      c.moveTo(0, -135)
      c.quadraticCurveTo(-39, -172, 0, -216)
      c.quadraticCurveTo(39, -172, 0, -135)
      c.stroke()
    }
    c.fillStyle = "#ffdc71"
    c.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 55 : 130
      c.lineTo(r * sin((PI * i) / 5), -r * cos((PI * i) / 5))
    }
    c.fill()
  })
}

// Ribbed glazed tiles. Keeping the small mouldings in the mip chain avoids flickering at a distance.
function tiles() {
  return paint(512, 512, (c) => {
    for (let i = 0; i < 512; i += 64) {
      const g = c.createLinearGradient(i, 0, i + 64, 0)
      g.addColorStop(0, "#ac5510")
      g.addColorStop(0.2, "#ffcc57")
      g.addColorStop(0.4, "#e89122")
      g.addColorStop(0.51, "#91400c")
      g.addColorStop(0.69, "#d47711")
      g.addColorStop(1, "#ffb131")
      c.fillStyle = g
      c.fillRect(i, 0, 64, 512)
      for (let j = 0; j < 512; j += 128) {
        c.fillStyle = "#69290b80"
        c.fillRect(i, j, 32, 6)
        c.fillRect(i + 32, j + 64, 32, 6)
        c.fillStyle = "#ffe797aa"
        c.fillRect(i, j + 6, 32, 5)
      }
    }
  })
}

function lattice() {
  return paint(512, 512, (c) => {
    c.fillStyle = "#23191b"
    c.fillRect(0, 0, 512, 512)
    c.strokeStyle = "#953723"
    c.lineWidth = 6
    for (let x = 0; x <= 512; x += 32) {
      for (let y = 0; y <= 512; y += 32) c.strokeRect(x - 10, y - 10, 20, 20)
    }
    for (let i = 0; i < 512; i += 128) {
      c.fillStyle = "#681c11"
      c.fillRect(i, 0, 15, 512)
      c.fillRect(i, 355, 128, 157)
      c.strokeStyle = "#ae6931"
      c.strokeRect(i + 22, 374, 98, 116)
      c.fillStyle = "#48120e"
      c.fillRect(i, 351, 128, 9)
    }
    const shadow = c.createLinearGradient(0, 0, 0, 512)
    shadow.addColorStop(0, "#100c0ae0")
    shadow.addColorStop(0.68, "#00000000")
    c.fillStyle = shadow
    c.fillRect(0, 0, 512, 512)
  })
}

// Each primitive family uses a single mesh, including all its paint colours and sizes.
function instances(geometry: THREE.BufferGeometry) {
  const matrices: THREE.Matrix4[] = []
  const colors: THREE.Color[] = []
  const object = new THREE.Object3D()
  function put(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    rz = 0,
    rx = 0,
  ) {
    object.position.set(x, y, z)
    object.scale.set(w, h, d)
    object.rotation.set(rx, 0, rz)
    object.updateMatrix()
    matrices.push(object.matrix.clone())
    colors.push(new THREE.Color(color))
  }
  function draw(scene: THREE.Object3D) {
    if (!matrices.length) return
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial(), matrices.length)
    matrices.forEach((m, i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, colors[i])
    })
    scene.add(mesh)
  }
  return { put, draw }
}

function build(scene: THREE.Object3D) {
  const boxes = instances(new THREE.BoxGeometry())
  const pillars = instances(new THREE.CylinderGeometry(1, 1, 1, 12))
  const beads = instances(new THREE.IcosahedronGeometry(1))
  const patches = new Map<THREE.Texture | number, THREE.BufferGeometry[]>()
  function surface(geo: THREE.BufferGeometry, finish: THREE.Texture | number) {
    const batch = patches.get(finish) ?? []
    batch.push(geo)
    patches.set(finish, batch)
  }
  function panel(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    map: THREE.Texture,
  ) {
    surface(new THREE.PlaneGeometry(width, height).translate(x, y, z), map)
  }
  function draw() {
    for (const batch of [boxes, pillars, beads]) batch.draw(scene)
    for (const [finish, group] of patches) {
      const paint = typeof finish === "number" ? { color: finish } : { map: finish }
      const material = new THREE.MeshLambertMaterial({ ...paint, side: THREE.DoubleSide })
      scene.add(new THREE.Mesh(mergeGeometries(group), material))
    }
  }
  return { box: boxes.put, post: pillars.put, bead: beads.put, surface, panel, draw }
}

type Builder = ReturnType<typeof build>

function rampart({ box, panel, surface, bead }: Builder) {
  const stucco = plaster()
  const facade = new THREE.Shape()
  facade.moveTo(-45, 0)
  let start = -45
  const plinth = (end: number) => {
    box((start + end) / 2, 0.34, -98, end - start, 0.68, 0.28, 0xa69a89)
    box((start + end) / 2, 0.7, -98, end - start, 0.12, 0.4, stone)
  }
  for (const bridge of bridges) {
    const x = bridge.x / wallScaleX
    const r = x === 0 ? 2.08 : 1.65
    plinth(x - r - 0.34)
    start = x + r + 0.34
    // Leave the full height of the portrait clear above the central arch stones.
    const h = x === 0 ? 3.94 : 3.72
    facade.lineTo(x - r, 0)
    facade.lineTo(x - r, h)
    facade.absarc(x, h, r, PI, 0, true)
    facade.lineTo(x + r, 0)
    // Recessed studded doors, with a deep cool shadow across the barrel vault.
    box(x, 3.6, -103.16, 6, 7.3, 0.4, 0x35110f)
    box(x, 3.5, -102.96, 0.065, 7, 0.08, 0x100907)
    box(x, 0.04, -100.5, r * 2, 0.14, 5.01, 0x655447)
    for (let i = -4; i < 4; i++) {
      const dx = ((i + 0.5) * r) / 4
      for (let y = 0.48; y < h + Math.sqrt(r * r - dx * dx) - 0.18; y += 0.61) {
        bead(x + dx, y, -102.95, 0.065, 0.065, 0.045, 0x976632)
      }
    }
    const vault = new THREE.CylinderGeometry(r, r, 5.1, 32, 1, true, -PI / 2, PI)
    surface(vault.rotateX(-PI / 2).translate(x, h, -100.55), 0x261715)
    for (const side of sides) {
      box(x + (r + 0.18) * side, h / 2, -100.55, 0.36, h, 5.1, 0x422b20)
      box(x + (r + 0.19) * side, h / 2, -98, 0.38, h, 0.31, 0x882e24)
      box(x + (r + 0.18) * side, h, -98, 0.56, 0.2, 0.5, 0x872817)
    }
    for (let i = 0; i < 25; i++) {
      const a = ((i + 0.5) * PI) / 25
      box(
        x + (r + 0.18) * cos(a),
        h + (r + 0.18) * sin(a),
        -98,
        0.39,
        ((r + 0.37) * PI) / 25,
        0.31,
        i % 3 ? 0x92352c : 0x88322c,
        a,
      )
    }
  }
  plinth(45)
  facade.lineTo(45, 0)
  facade.lineTo(43.5, 14.2)
  facade.lineTo(-43.5, 14.2)
  const wall = new THREE.ShapeGeometry(facade, 24)
  const { position, uv } = wall.attributes
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, position.getX(i) / 90 + 0.5, position.getY(i) / 14.2)
  surface(wall.translate(0, 0, -98), stucco)
  box(0, 7.1, -116, 87, 14.2, 26, red)
  for (const side of sides) {
    box(44.12 * side, 7, -113.5, 0.32, 14.2, 30.98, red, 0.105 * side)
    const x = side * 99.3
    box(x, 3.24, -107, 111.4, 6.48, 5.96, red)
    panel(x, 3.24, -104, 111.4, 6.48, stucco)
    box(x, 0.36, -104.06, 111.4, 0.72, 0.38, stone)
    box(x, 6.44, -104, 111.4, 0.36, 0.76, timber)
    box(x, 6.65, -104, 111.4, 0.15, 1.14, gold)
    box(x, 7.33, -105.9, 111.4, 0.28, 0.41, ochre)
    const sign = side < 0 ? "中华人民共和国万岁" : "世界人民大团结万岁"
    const y = portraitY / wallScaleY
    box(19 * side + 0.26, y - 0.32, -97.96, 23.4, 3.38, 0.12, 0x55201c)
    box(19 * side, y, -97.89, 23.3, 3.28, 0.22, 0xd7b991)
    panel(19 * side, y, -97.76, 23.1, 3.12, inscription(sign))
  }
  box(0, 13.99, -98.04, 87.3, 0.24, 0.28, 0x742512)
  box(0, 14.28, -113.34, 87.7, 0.39, 31.46, stone)
  box(0, 14.45, -98, 87.94, 0.14, 1.04, marble)
}

function framedPortrait({ box, panel }: Builder, portrait: THREE.Texture) {
  box(0.12, portraitY - 0.02, -97.98, 4.82, 6.2, 0.08, 0x7b2018)
  box(0, portraitY, -97.82, 4.8, 6.2, 0.35, ochre)
  box(0, portraitY, -97.6, 4.72, 6.12, 0.17, gold)
  panel(0, portraitY, -97.5, 4.6, 6, portrait)
}

function roofs({ surface, box, bead, post }: Builder, walls: Builder) {
  const map = tiles()
  for (const side of sides) {
    const cap = new THREE.PlaneGeometry(111.4, 2.7)
    const uv = cap.attributes.uv
    for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * 46, uv.getY(i))
    walls.surface(cap.rotateX(-1.3).translate(side * 99.3, 6.98, -104.7), map)
  }
  const ridgeHalf = 22.2
  for (const upper of [false, true]) {
    const y = upper ? 25.55 : 20.1
    // The corner trim adds about 0.4 m beyond each end of the tiled eaves.
    const w = upper ? ridgeHalf + 8.8 : 32.6
    const depth = upper ? 13 : 14.6
    const run = upper ? depth : 6.2
    const rise = upper ? 6.32 : 2.64
    // Xieshan roof: the hips end partway up the upper pitch, leaving vertical gables.
    const hipEnd = upper ? 8.8 / 15 : 1
    const halfWidth = (t: number) => w - (upper ? Math.min(t * 15, 8.8) : t * run)
    const lift = (u: number, t: number) =>
      y + rise * (0.47 * t + 0.53 * t * t) + 1.58 * u ** 10 * (1 - t) ** 2
    for (const side of sides) {
      for (const end of [false, true]) {
        const geo = new THREE.PlaneGeometry(1, 1, end ? 32 : 100, 16)
        const { position, uv } = geo.attributes
        for (let i = 0; i < position.count; i++) {
          const u = 2 * uv.getX(i) - 1
          const t = uv.getY(i)
          const x = halfWidth(t) * (end ? side : u)
          const z = (depth - t * run) * (end ? u : side)
          position.setXYZ(i, x, lift(end ? 1 : u, t), z - 115)
          uv.setXY(i, (end ? z : x) / 2.4, (t * run) / 1.45)
        }
        geo.computeVertexNormals()
        surface(geo, map)
      }
      box(side * w, lift(1, 0) - 0.31, -115, 0.48, 0.62, depth * 2, timber)
      box(side * w, lift(1, 0) - 0.1, -115, 0.58, 0.25, depth * 2, gold)
      // Eave shadow, painted fascia, gilt lip and individual rounded tile noses.
      const n = Math.round(w / 0.48) * 3
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) * 2) / n - 1
        const x = u * w
        const z = -115 + side * depth
        const h = lift(u, 0)
        if (side === 1) bead(x, h, z + 0.12, 0.17, 0.16, 0.2, gold)
        if (i % 3 !== 1) continue
        const slope = Math.atan((15.8 * u ** 9) / w)
        box(x, h - 0.33, z - 1.91 * side, 1.15, 0.67, 4, timber, slope)
        box(x, h - 0.43, z + 0.08 * side, 1.12, 0.21, 0.14, jade, slope)
        box(x, h - 0.14, z + 0.11 * side, 1.12, 0.21, 0.25, ochre, slope)
      }
      for (const front of sides) {
        for (let j = 0; j <= 32; j++) {
          const t = (j / 32) * hipEnd
          const x = side * halfWidth(t)
          const z = -115 + front * (depth - run * t)
          const h = lift(1, t)
          bead(x, h + 0.06, z, 0.45, 0.35, 0.45, gold)
          if (j % 3 === 0 && j < 22) {
            post(x, h + 0.43, z, 0.13, 0.4, 0.13, ochre)
            bead(x, h + 0.63, z, 0.19, 0.27, 0.19, gold)
          }
        }
        if (upper) {
          for (let j = 1; j <= 32; j++) {
            const t = THREE.MathUtils.lerp(hipEnd, 1, j / 32)
            const z = -115 + front * depth * (1 - t)
            bead(side * ridgeHalf, lift(1, t) + 0.06, z, 0.37, 0.29, 0.34, gold)
          }
        }
      }
    }
  }
  box(0, 32.21, -115, ridgeHalf * 2 + 0.3, 0.84, 0.78, ochre)
  box(0, 32.66, -115, ridgeHalf * 2 + 0.7, 0.22, 1, gold)
  for (const side of sides) {
    const x = side * ridgeHalf
    // Curled chiwen on both ends of the central ridge.
    for (let i = 0; i < 15; i++) {
      const a = (i / 14) * PI * 0.88
      const r = 0.78 - i * 0.036
      bead(x + side * (sin(a) - 0.35), 32.84 - cos(a), -115, r, r, r, i % 2 ? gold : 0xe18c24)
    }
  }
}

function hall({ box, post, panel }: Builder) {
  const doors = lattice()
  post(0, 23.77, -102.8, 1.14, 0.17, 1.14, gold, 0, PI / 2)
  post(0, 23.77, -102.67, 1.03, 0.17, 1.03, 0xbb1209, 0, PI / 2)
  panel(0, 23.77, -102.54, 1.38, 1.38, rosette())
  // Measure the nine-by-five bay grid between column axes, not the overhanging eaves.
  const bay = hallWidth / 9
  const front = -115 + hallDepth / 2
  box(0, 17.24, -115, hallWidth, 5.52, hallDepth, timber)
  box(0, 22.55, -115, 53, 5.1, 16.9, 0x421510)
  box(0, 22.76, -106.31, 56.9, 0.15, 1.05, ochre)
  for (const side of sides) {
    box(28.98 * side, 18.94, -115, 2.7, 1.04, 22, timber)
    box(28.98 * side, 18.76, -115, 2.85, 0.46, 22, jade)
    box(27.6 * side, 23.96, -115, 2.76, 0.55, 22, indigo)
    for (let i = 1; i <= 5; i++) {
      post((hallWidth / 2) * side, 17.1, front - (hallDepth * i) / 5, 0.46, 5.2, 0.46, red)
    }
  }
  for (let i = -4; i <= 4; i++) panel(bay * i, 16.79, front + 0.02, bay - 0.2, 4.4, doors)
  for (let i = 0; i <= 9; i++) {
    const x = (i - 4.5) * bay
    post(x, 17.1, front, 0.46, 5.15, 0.46, red)
    post(x, 14.8, front, 0.61, 0.55, 0.61, stone)
    post(x, 15.13, front, 0.55, 0.13, 0.55, ochre)
    post(x, 18.58, front, 0.52, 0.19, 0.52, gold)
    post((i - 4.5) * 5.64, 23.39, -106.29, 0.42, 1.2, 0.42, red)
  }
  for (const upper of [false, true]) {
    const y = upper ? 25.55 : 20.1
    const z = upper ? -103.3 : -102.3
    const width = upper ? 58 : 61
    box(0, y - 0.59, -115, width, 0.95, 22, 0x361a12)
    box(0, y - 1.24, z - 1.7, width, 0.71, 1.6, indigo)
    box(0, y - 1.63, z - 1.71, width, 0.16, 1.7, jade)
    box(0, y - 1.78, z - 1.93, width, 0.14, 1.7, timber)
    box(0, y - 1.55, z - 0.8, width, 0.06, 0.16, gold)
    for (let i = -18; i <= 18; i++) {
      const x = (i * width) / 37
      box(x, y - 1.26, z - 0.85, 1.4, 0.37, 0.21, jade)
      box(x, y - 1.26, z - 0.69, 0.3, 0.3, 0.16, gold, PI / 4)
      box(x, y - 0.83, z - 0.51, 0.4, 0.45, 2.25, indigo)
      for (const s of sides) {
        box(x + s * 0.35, y - 0.8, z, 0.97, 0.2, 0.45, jade, s * 0.54)
        box(x + s * 0.64, y - 0.56, z + 0.11, 0.25, 0.22, 0.47, gold)
      }
    }
  }
}

function parapet({ box, bead }: Builder) {
  const n = Math.round(87 / 1.7)
  const step = 87 / n
  for (let i = 0; i <= n; i++) {
    const x = -43.5 + step * i
    box(x, 15.07, -98.35, 0.32, 1.24, 0.32, marble)
    box(x, 15.64, -98.35, 0.39, 0.13, 0.39, stone)
    bead(x, 15.81, -98.35, 0.21, 0.26, 0.21, marble)
  }
  box(0, 14.62, -98.35, 87, 0.26, 0.35, stone)
  box(0, 15.01, -98.35, 87, 0.56, 0.15, 0xd8d1c1)
  box(0, 15.38, -98.35, 87, 0.16, 0.29, marble)
}

function buildBridges(b: Builder, walls: Builder) {
  const { box } = b
  parapet(walls)
  for (const x of [-43.5, 43.5]) {
    walls.box(x, 14.89, -113.72, 0.28, 0.85, 30.45, 0xd8d1c1)
    walls.box(x, 15.38, -113.72, 0.4, 0.16, 30.45, marble)
    for (let i = 1; i <= 18; i++) {
      walls.box(x, 15.1, -98.35 - i * 1.69, 0.35, 1.24, 0.35, marble)
      walls.bead(x, 15.8, -98.35 - i * 1.69, 0.21, 0.26, 0.21, marble)
    }
  }
  for (const { x, width } of bridges) {
    const step = bridgeLength / 18
    for (let i = 0; i < 18; i++) {
      const z = bridgeNorth + i * step
      const y0 = deckHeight(z)
      const y1 = deckHeight(z + step)
      const tilt = -Math.atan2(y1 - y0, step)
      box(
        x,
        (y0 + y1) / 2 - 0.48 / cos(tilt),
        z + step / 2,
        width,
        0.96,
        step / cos(tilt) + 0.02,
        0xc4bbac,
        0,
        tilt,
      )
    }
  }
}

function flowerbeds({ box }: Builder) {
  for (const { x, z, width } of riverBeds) {
    box(x, 0.26, z, width, 0.52, 3.2, stone)
    box(x, 0.54, z, width - 0.32, 0.68, 2.91, 0x3b5820)
  }
}

function huabiao({ box, post, bead, surface }: Builder) {
  const z = -82
  const profile = [
    [1.23, 0.74],
    [1.23, 1.12],
    [0.96, 1.21],
    [0.88, 1.46],
    [1.02, 1.62],
    [0.73, 1.84],
    [0.52, 9.8],
    [0.72, 9.93],
    [0.8, 10.18],
    [1.1, 10.28],
    [1.12, 10.5],
    [0, 10.5],
  ]
  for (const x of [-46, 46]) {
    box(x, 0.24, z, 3.62, 0.48, 3.62, stone)
    box(x, 0.58, z, 3.1, 0.32, 3.1, marble)
    const column = new THREE.LatheGeometry(
      profile.map(([r, h]) => new THREE.Vector2(r, h)),
      16,
    )
    surface(column.translate(x, 0, z), marble)
    for (let i = 0; i < 104; i++) {
      const a = i * 0.18
      const r = 0.71 - 0.0018 * i
      bead(
        x + r * sin(a),
        1.95 + 0.071 * i + 0.12 * sin(a * 3),
        z + r * cos(a),
        0.18,
        0.18,
        0.18,
        i % 4 ? 0xe2d7c3 : stone,
      )
    }
    for (const side of sides) {
      box(x + side * 1.2, 8.77, z, 2.16, 0.52, 0.43, marble, 0.21 * side)
      for (let i = 0; i < 5; i++) {
        const h = 8.54 + 0.19 * i
        const dx = side * (0.76 + 0.39 * i)
        bead(x + dx, h, z, 0.52, 0.48, 0.31, marble)
        post(x + dx, h, z + 0.27, 0.19, 0.06, 0.19, 0xcfc2ad, 0, PI / 2)
      }
    }
    bead(x, 10.95, z, 0.52, 0.71, 0.52, marble)
    bead(x, 11.54, z + 0.21, 0.41, 0.39, 0.43, marble)
    for (const side of sides) bead(x + side * 0.32, 10.87, z + 0.3, 0.17, 0.43, 0.17, stone)
  }
}

function flags(scene: THREE.Object3D, { post, bead }: Builder, material: THREE.Material) {
  const poles = [-52, -46, -40, -34, 34, 40, 46, 52]
  const z = -99.7
  const cloth = mergeGeometries(
    poles.map((x) => {
      post(x, 16.08, z, 0.054, 7.8, 0.054, marble)
      bead(x, 20.06, z, 0.12, 0.17, 0.12, gold)
      return new THREE.PlaneGeometry(1, 1, 20, 9)
    }),
  )
  const { position, uv } = cloth.attributes
  if (position instanceof THREE.BufferAttribute) position.setUsage(THREE.DynamicDrawUsage)
  const width = 1.95
  const height = 3.12
  const sag = 1.23
  // Fit the 3:2 design to the tall cloth, keeping the stars a quarter of the way down.
  // Only the texture compensates for the droop; the wind still uses the original UVs.
  const designHeight = (width * 2) / 3
  const pattern = uv.clone()
  for (let i = 0; i < uv.count; i++) {
    const y = (uv.getY(i) - 0.75) * height - uv.getX(i) * sag
    pattern.setY(i, 0.75 + y / designHeight)
  }
  cloth.setAttribute("uv", pattern)
  scene.add(new THREE.Mesh(cloth, material))
  function update(time: number) {
    for (let i = 0; i < position.count; i++) {
      const x = poles[Math.floor((i * poles.length) / position.count)]
      const u = uv.getX(i)
      const v = uv.getY(i)
      const phase = u * 9 - time * 3.9 + x * 0.63 - v * 1.4
      const fold = sin(phase) + 0.27 * sin(phase * 2.1 + time)
      const drop = sag + 0.31 * sin(x + time * 1.6)
      position.setXYZ(
        i,
        x + u * (width + fold * 0.25 - 0.57 * (1 - v)),
        16.53 + v * height - u * (drop + 0.25 * fold),
        z + u * 0.53 * fold,
      )
    }
    position.needsUpdate = true
    cloth.computeVertexNormals()
  }
  update(0)
  return update
}

export function createGate(
  scene: THREE.Group,
  buildings: THREE.Group,
  portrait: THREE.Texture,
  flagMaterial: THREE.Material,
) {
  const wall = new THREE.Group()
  wall.scale.set(wallScaleX, wallScaleY, 1)
  const upper = new THREE.Group()
  // Anchor the gallery floor at the coping and the chiwen tips (local y ≈ 34) at 34.7 m.
  upper.scale.y = (34.7 - terraceY) / (34 - 14.5)
  upper.position.y = terraceY - 14.5 * upper.scale.y
  // The model's front was authored at z=-98; the surveyed wall is at -141.
  const gate = new THREE.Group()
  gate.position.z = -43
  buildings.add(gate)
  gate.add(wall, upper)
  const builder = build(gate)
  const walls = build(wall)
  const tower = build(upper)
  portrait.colorSpace = THREE.SRGBColorSpace
  portrait.anisotropy = 4
  rampart(walls)
  framedPortrait(builder, portrait)
  hall(tower)
  roofs(tower, walls)
  const decks = build(buildings)
  buildBridges(decks, walls)
  decks.draw()
  for (const side of sides) {
    const x = side * 40
    builder.box(x, terraceY + 1.2, -115, 12, 2.45, 7, timber)
    builder.box(x, 14.47, -113.25, 13, 0.32, 4, indigo)
    builder.box(x, 15.85, -113.25, 13, 0.4, 4.6, ochre, 0, 0.61)
    builder.box(x, 17.22, -115, 13.12, 0.35, 0.66, gold)
  }
  walls.draw()
  tower.draw()
  builder.draw()
  const bank = build(scene)
  huabiao(bank)
  flowerbeds(bank)
  bank.draw()
  const poles = new THREE.Group()
  poles.position.z = gate.position.z
  scene.add(poles)
  const decorations = build(poles)
  const update = flags(poles, decorations, flagMaterial)
  decorations.draw()
  return update
}
