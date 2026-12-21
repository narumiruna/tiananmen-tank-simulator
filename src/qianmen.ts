import * as T from "three"
import { context2D } from "./dom"
import { qianmenSite } from "./terrain"

const sides = [-1, 1]
const { PI, cos, sin } = Math
const stone = 0xb5aa95
const timber = 0x541f17
const jade = 0x29605c
const gold = 0xd5a153
const deck = 14.7

type Point = [number, number, number]

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  draw(context2D(canvas))
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return map
}

// One repeat spans the full height of the rampart. Damp stone at the foot,
// lime deposits and long streaks below the coping break up the brick courses.
function masonry() {
  return paint(2048, 1024, (c) => {
    let seed = 745
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    c.fillStyle = "#504c45"
    c.fillRect(0, 0, 2048, 1024)
    for (let y = 0; y < 1024; y += 16) {
      const size = y >= 944 ? 128 : 64
      for (let x = y % 32 ? -size / 2 : 0; x < 2048; x += size) {
        const v = Math.floor(124 + random() * 34 + (size === 128 ? 33 : 0))
        c.fillStyle = `rgb(${v + 4},${v + 2},${v - 3})`
        c.fillRect(x, y, size - 1.5, 14.5)
        c.fillStyle = "#eddaba65"
        c.fillRect(x + 1, y + 1, size - 4, 1)
        c.fillStyle = "#19192055"
        c.fillRect(x + 1, y + 12, size - 2, 2)
      }
    }
    const shade = c.createLinearGradient(0, 0, 0, 1024)
    shade.addColorStop(0, "#181414e0")
    shade.addColorStop(0.12, "#18141420")
    shade.addColorStop(0.7, "#18141400")
    shade.addColorStop(1, "#11110fc0")
    c.fillStyle = shade
    c.fillRect(0, 0, 2048, 1024)
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = i % 4 ? "#1917140c" : "#ddd5c310"
      c.fillRect(
        random() * 2048,
        i % 2 ? 0 : 1024,
        1 + random() ** 3 * 45,
        (i % 2 ? 620 : -260) * random() ** 2,
      )
    }
    const noise = document.createElement("canvas")
    noise.width = noise.height = 256
    const ctx = context2D(noise)
    const pixels = ctx.createImageData(256, 256)
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data.fill(random() * 255, i, i + 3)
      pixels.data[i + 3] = 255
    }
    ctx.putImageData(pixels, 0, 0)
    c.globalCompositeOperation = "overlay"
    for (const size of [256, 1024, 4096, 16384]) {
      c.globalAlpha = size === 256 ? 0.26 : 0.16
      for (let x = 0; x < 2048; x += size)
        for (let y = 0; y < 1024; y += size) c.drawImage(noise, x, y, size, size)
    }
  })
}

function doors() {
  return paint(1024, 1024, (c) => {
    c.fillStyle = "#240e0d"
    c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 18; i++) {
      const x = (i * 1024) / 18
      c.fillStyle = i % 3 ? "#993a23" : "#862b1d"
      c.fillRect(x, 0, 54, 1024)
      c.fillStyle = "#ee975575"
      c.fillRect(x, 0, 2, 1024)
    }
    for (let i = 0; i < 3600; i++) {
      c.fillStyle = i % 3 ? "#130c0819" : "#f9974a19"
      c.fillRect(512 + 512 * sin(i * 53), 1024 * cos(i * 7) ** 2, 0.4 + (i % 3), 270 * sin(i * 4))
    }
    for (const y of [474, 842, 984]) {
      c.fillStyle = "#312421"
      c.fillRect(0, y, 1024, 40)
      c.fillStyle = "#a4815e"
      c.fillRect(0, y, 1024, 3)
    }
    c.fillStyle = "#140906"
    c.fillRect(503, 0, 18, 1024)
    // Nine files of bronze bosses on each leaf, with cast shadows.
    for (let i = 0; i < 18; i++) {
      const x = (1024 * (i + 0.5)) / 18
      for (let j = 0; j < 9; j++) {
        const y = 126 + j * 92
        c.fillStyle = "#1809069f"
        c.beginPath()
        c.ellipse(x + 2, y + 6, 14, 17, 0, 0, 2 * PI)
        c.fill()
        const g = c.createRadialGradient(x - 4, y - 6, 1, x, y, 14)
        g.addColorStop(0, "#fff1ae")
        g.addColorStop(0.42, "#e1a759")
        g.addColorStop(0.85, "#683b1b")
        g.addColorStop(1, "#bc8850")
        c.fillStyle = g
        c.beginPath()
        c.arc(x, y, 14, 0, 2 * PI)
        c.fill()
      }
    }
    // A chain pulled across the two ring handles.
    for (const s of sides) {
      const x = 512 + s * 94
      c.fillStyle = "#392619"
      c.fillRect(x - 44, 621, 88, 96)
      c.strokeStyle = "#d29c54"
      c.lineWidth = 6
      c.strokeRect(x - 39, 626, 78, 86)
      c.lineWidth = 13
      c.beginPath()
      c.arc(x, 708, 40, 0, 2 * PI)
      c.stroke()
    }
    for (let i = -9; i <= 9; i++) {
      c.beginPath()
      c.ellipse(512 + i * 11, 770 - 0.54 * i * i, 10, i % 2 ? 3 : 6, -0.085 * i, 0, PI * 2)
      c.lineWidth = 7
      c.strokeStyle = "#120f0c"
      c.stroke()
      c.lineWidth = 3
      c.strokeStyle = "#c7b398"
      c.stroke()
    }
    const shade = c.createRadialGradient(512, 610, 190, 512, 534, 570)
    shade.addColorStop(0, "#10070400")
    shade.addColorStop(0.68, "#0b070639")
    shade.addColorStop(1, "#0b0706da")
    c.fillStyle = shade
    c.fillRect(0, 0, 1024, 1024)
  })
}

// Batch the curved faces and flat panels by finish, not by architectural part.
function surfaces() {
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  function quad(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    color = 0xffffff,
    uv = [0, 0, 1, 0, 1, 1, 0, 1],
  ) {
    const n = positions.length / 3
    positions.push(...a, ...b, ...c, ...d)
    uvs.push(...uv)
    const tint = new T.Color(color)
    for (let i = 0; i < 4; i++) colors.push(tint.r, tint.g, tint.b)
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  function draw(group: T.Group, map: T.Texture | null = null, roughness = 0.74) {
    const geo = new T.BufferGeometry()
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3))
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    group.add(
      new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ map, roughness, vertexColors: true, side: T.DoubleSide }),
      ),
    )
  }
  return { quad, draw }
}

function beams() {
  const parts: { matrix: T.Matrix4; color: T.Color }[] = []
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    angle = 0,
  ) {
    const matrix = new T.Matrix4()
      .makeRotationZ(angle)
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z)
    parts.push({ matrix, color: new T.Color(color) })
  }
  function draw(group: T.Group) {
    const mesh = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshStandardMaterial({ roughness: 0.57 }),
      parts.length,
    )
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color)
    })
    group.add(mesh)
  }
  return { box, draw }
}

type Box = ReturnType<typeof beams>["box"]

function rampart(group: T.Group, box: Box) {
  const wall = surfaces()
  const trim = surfaces()
  const door = surfaces()
  const sign = surfaces()
  const radius = 4
  const spring = 4.6
  const { width, length } = qianmenSite
  const half = width / 2
  const front = length / 2
  const face = front - 0.24
  const recess = front - 2
  const height = deck - 0.13
  const repeat = 2 * height
  const rail = front - 0.5
  const pitch = (width - 2) / 40
  for (const s of sides) {
    const z = face * s
    function bricks(a: Point, b: Point, c: Point, d: Point) {
      wall.quad(
        a,
        b,
        c,
        d,
        0xffffff,
        [a, b, c, d].flatMap(([x, y]) => [x / repeat, y / height]),
      )
    }
    for (const edge of sides) {
      const x = edge * radius
      bricks([x, 0, z], [edge * half, 0, z], [edge * half, height, z], [x, height, z])
      for (let j = 0; j < 8; j++)
        box(
          edge * 4.54,
          ((j + 0.5) * spring) / 8,
          z - s * 0.02,
          1.09,
          spring / 8 - 0.025,
          0.48,
          j % 3 ? stone : 0x938978,
        )
      box(edge * 4.56, 0.31, z - s * 0.01, 1.34, 0.62, 0.5, 0x827867)
      box(edge * 4.56, spring, z - s * 0.02, 1.28, 0.18, 0.5, stone)
      trim.quad([x, 0, z], [x, 0, s * recess], [x, spring, s * recess], [x, spring, z], 0x4f433b)
    }
    const arc = (i: number, r: number, depth: number): Point => [
      r * cos((i * PI) / 31),
      spring + r * sin((i * PI) / 31),
      s * depth,
    ]
    for (let i = 0; i < 31; i++) {
      const a = arc(i, radius, face)
      const b = arc(i + 1, radius, face)
      bricks(a, b, [b[0], height, z], [a[0], height, z])
      trim.quad(
        arc(i, radius, front),
        arc(i + 1, radius, front),
        arc(i + 1, radius, recess),
        arc(i, radius, recess),
        0x4b3d35,
      )
      trim.quad(
        arc(i, radius, front - 0.04),
        arc(i + 1, radius, front - 0.04),
        arc(i + 1, 5.16, front - 0.04),
        arc(i, 5.16, front - 0.04),
        0x443932,
      )
      const outer = i === 15 ? 5.38 : 5.1
      const start = i + 0.025
      const end = i + 0.975
      trim.quad(
        arc(start, radius, front),
        arc(end, radius, front),
        arc(end, outer, front),
        arc(start, outer, front),
        [stone, 0xc1b59c, 0xa79f90][i % 3],
      )
      trim.quad(
        arc(start, outer, front),
        arc(end, outer, front),
        arc(end, outer, face),
        arc(start, outer, face),
        0x847764,
      )
    }
    door.quad(
      [-radius * s, 0, recess * s],
      [radius * s, 0, recess * s],
      [radius * s, spring + radius, recess * s],
      [-radius * s, spring + radius, recess * s],
    )
    const plaque = deck - 2.7
    box(0, plaque, z, 4.94, 1.64, 0.45, stone)
    sign.quad(
      [-2.28 * s, plaque - 0.66, front * s],
      [2.28 * s, plaque - 0.66, front * s],
      [2.28 * s, plaque + 0.66, front * s],
      [-2.28 * s, plaque + 0.66, front * s],
    )
    wall.quad(
      [half * s, 0, -face],
      [half * s, 0, face],
      [half * s, height, face],
      [half * s, height, -face],
      0xffffff,
      [0, 0, (2 * face) / repeat, 0, (2 * face) / repeat, 1, 0, 1],
    )
    box(0, deck + 0.27, s * rail, width, 0.62, 0.85, 0x77736c)
    for (let i = -20; i <= 20; i++) {
      box(i * pitch, deck + 1.03, s * rail, 1.49, 0.94, 0.78, 0x807c73)
      box(i * pitch, deck + 1.56, s * rail, 1.6, 0.14, 0.91, 0xb5aea1)
    }
    for (let j = -6; j <= 6; j++)
      box(s * (half - 0.51), deck + 0.76, j * pitch, 0.8, 1.62, 1.49, 0x807c73)
  }
  box(0, deck - 0.21, 0, width, 0.38, length, stone)
  box(0, deck - 0.59, 0, width, 0.21, length - 0.16, 0x93897b)
  const paving = width / (length * 2)
  wall.quad(
    [0.2 - half, deck, -rail],
    [0.2 - half, deck, rail],
    [half - 0.2, deck, rail],
    [half - 0.2, deck, -rail],
    0xb6b4b2,
    [0, 0, 0, 1, paving, 1, paving, 0],
  )
  wall.draw(group, masonry())
  trim.draw(group)
  door.draw(group, doors(), 0.47)
  sign.draw(
    group,
    paint(512, 148, (c) => {
      c.fillStyle = "#282826"
      c.fillRect(0, 0, 512, 148)
      c.fillStyle = c.strokeStyle = "#e1c28a"
      c.lineWidth = 4
      c.strokeRect(8, 8, 496, 132)
      c.font = 'bold 108px "KaiTi",serif'
      c.textAlign = "center"
      Array.from("門陽正", (letter, i) => c.fillText(letter, 104 + 152 * i, 111))
    }),
  )
}

function tiles() {
  return paint(256, 256, (c) => {
    for (let x = 0; x < 256; x += 32) {
      const g = c.createLinearGradient(x, 0, x + 32, 0)
      g.addColorStop(0, "#312c28")
      g.addColorStop(0.18, "#be9353")
      g.addColorStop(0.4, "#654527")
      g.addColorStop(0.5, "#382719")
      g.addColorStop(1, "#9b6b39")
      c.fillStyle = g
      c.fillRect(x, 0, 32, 256)
      for (let y = 0; y < 256; y += 32) {
        c.fillStyle = "#1b141377"
        c.fillRect(x, y, 16, 3)
        c.fillRect(x + 16, y + 16, 16, 3)
      }
    }
  })
}

function tower(group: T.Group, box: Box) {
  const roof = surfaces()
  const fascia = surfaces()
  const windows = surfaces()
  // The 2005 survey measures to the main ridge, not the raised end ornaments.
  const ridge = qianmenSite.height
  const ridgeHalf = 15
  const bays = 7
  for (let level = 0; level < 3; level++) {
    const floor = deck + 6.55 * level
    const eave = floor + 7.8
    // The seven-by-three bay timber hall measures 41 × 21 m before the eaves.
    const hallWidth = 41 - level * 4
    const hallDepth = 21 - level * 2.26
    const width = hallWidth / 2 + 4
    const depth = hallDepth / 2 + 4
    const run = level === 2 ? depth : 4.1
    const rise = level === 2 ? ridge - 0.77 - eave : 2.6
    const bay = hallWidth / bays
    const span = hallDepth / 3
    box(0, floor + 3.85, 0, hallWidth, 7.7, hallDepth, timber)
    // A dark sill seals the flat return between a hip and the next storey.
    if (level < 2)
      box(0, eave + rise - 0.14, 0, (width - 4.96) * 2, 0.3, (depth - run + 0.04) * 2, 0x452e23)
    for (const s of sides) {
      const z = s * (depth - 2.36)
      const endX = s * (width - 3.96)
      for (let j = -1; j <= 1; j++) {
        const a = (j - 0.49) * span
        const b = (j + 0.49) * span
        windows.quad([endX, floor, a], [endX, floor, b], [endX, eave - 1, b], [endX, eave - 1, a])
      }
      box(s * (width - 3), eave - 0.86, 0, 1.48, 0.9, 2 * depth - 3.5, 0x223e43)
      box(s * (width - 3), eave - 1.32, 0, 1.52, 0.09, 2 * depth - 3.5, gold)
      for (let j = -1.5; j <= 1.5; j++) {
        box(s * (width - 3), floor + 3.4, j * span, 0.55, 6.8, 0.55, 0x9e3825)
        box(s * (width - 3), floor + 0.34, j * span, 0.78, 0.66, 0.78, stone)
        box(s * (width - 3), eave - 1.49, j * span, 0.8, 0.43, 1.23, jade)
      }
      box(0, eave - 0.91, z, 2 * width - 5, 0.76, 1.16, 0x223e43)
      box(0, eave - 1.3, z, 2 * width - 5, 0.1, 1.21, gold)
      for (let j = 0; j < bays; j++) {
        const x = (j + 0.5 - bays / 2) * bay
        const pane = s * (depth - 3.96)
        const a = x - bay * 0.49
        const b = x + bay * 0.49
        windows.quad([a, floor, pane], [b, floor, pane], [b, eave - 1, pane], [a, eave - 1, pane])
      }
      for (let j = 0; j <= bays; j++) {
        const x = (j - bays / 2) * bay
        box(x, floor + 3.4, z, 0.57, 6.8, 0.57, 0x9e3825)
        box(x, floor + 0.34, z, 0.79, 0.66, 0.79, stone)
        box(x, eave - 1.58, z, 0.82, 0.36, 0.82, jade)
        box(x, eave - 0.89, z + s * 0.61, 2.03, 0.26, 0.58, jade)
        for (const edge of sides)
          box(x + edge * 0.58, eave - 1.15, z + s * 0.61, 1.37, 0.21, 0.5, 0x967544, edge * 0.54)
      }
      // The four pitches share a curved hip. At the top storey it meets
      // the gable halfway up and continues vertically to the ridge.
      for (const end of [false, true]) {
        const count = end ? 12 : 28
        function point(i: number, t: number, offset = 0): Point {
          const u = (i * 2) / count - 1
          const w = Math.max(width - t * run * 1.22, ridgeHalf)
          const d = depth - run * t
          const lift = 1.46 * u ** 8 * (1 - t) ** 3
          const y = eave + rise * (0.4 * t + 0.6 * t * t) + lift + offset
          return end ? [s * w, y, u * d] : [u * w, y, s * d]
        }
        for (let i = 0; i < count; i++) {
          for (let j = 0; j < 5; j++) {
            const a = j / 5
            const b = (j + 1) / 5
            const points = [point(i, a), point(i + 1, a), point(i + 1, b), point(i, b)] as const
            roof.quad(
              ...points,
              0xffffff,
              points.flatMap(([x, , z]) => [(end ? z : x) / 2, (end ? x : z) / 2]),
            )
          }
          for (const [a, b, color] of [
            [0, -0.19, gold],
            [-0.19, -0.47, jade],
            [-0.47, -0.66, timber],
          ]) {
            fascia.quad(
              point(i, 0, a),
              point(i + 1, 0, a),
              point(i + 1, 0, b),
              point(i, 0, b),
              color,
            )
          }
          fascia.quad(
            point(i, 0, -0.66),
            point(i + 1, 0, -0.66),
            point(i + 1, 0.6, -0.66),
            point(i, 0.6, -0.66),
            0x301b17,
          )
        }
        if (end) continue
        for (const i of [0, count]) {
          for (let j = 0; j < 5; j++) {
            const a = j / 5
            const b = (j + 1) / 5
            fascia.quad(point(i, a), point(i, b), point(i, b, 0.3), point(i, a, 0.3), gold)
          }
        }
      }
      for (const edge of sides) {
        const x = edge * width
        box(x - 0.1 * edge, eave + 1.8, s * depth, 0.3, 0.95, 0.2, 0x91612e, -edge * 0.47)
      }
    }
  }
  box(0, ridge - 0.49, 0, 2 * ridgeHalf + 0.4, 0.69, 0.74, 0x88592b)
  box(0, ridge - 0.1, 0, 2 * ridgeHalf + 1, 0.2, 0.94, gold)
  for (const s of sides) {
    box(s * (ridgeHalf + 0.07), ridge + 0.02, 0, 1.07, 1.96, 0.87, 0x9c6a36, -s * 0.3)
    box(s * (ridgeHalf + 0.23), ridge + 0.94, 0, 1.45, 0.4, 0.7, gold, s * 0.24)
  }
  roof.draw(group, tiles(), 0.34)
  fascia.draw(group)
  windows.draw(
    group,
    paint(256, 256, (c) => {
      c.fillStyle = "#151416"
      c.fillRect(0, 0, 256, 256)
      c.strokeStyle = "#764132"
      c.lineWidth = 2
      for (let x = 0; x <= 256; x += 16)
        for (let y = 0; y < 180; y += 16) c.strokeRect(x, y, 16, 16)
      c.fillStyle = "#5f2119"
      c.fillRect(0, 180, 256, 76)
      for (let x = 0; x <= 256; x += 64) {
        c.fillRect(x - 5, 0, 10, 256)
        c.strokeStyle = "#99603a"
        c.strokeRect(x + 9, 187, 46, 62)
      }
    }),
  )
}

export function createQianmen(): T.Group {
  const group = new T.Group()
  group.position.z = qianmenSite.z
  const parts = beams()
  rampart(group, parts.box)
  tower(group, parts.box)
  parts.draw(group)
  for (const child of group.children) {
    child.castShadow = true
    child.receiveShadow = true
  }
  return group
}
