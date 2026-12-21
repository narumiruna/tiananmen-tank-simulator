import * as T from "three"
import landscapeData from "./beijing-landscape.json" with { type: "json" }
import { cityClear } from "./city"
import { createCurbs } from "./curbs"
import { createDistricts } from "./districts"
import { context2D } from "./dom"
import {
  flagBaseSize,
  flagZ,
  gardens,
  gardenZ,
  lamps,
  monumentBaseSize,
  monumentZ,
  type Position,
} from "./game"
import { createGate } from "./gate"
import { createNight } from "./night"
import { createPedestrians } from "./pedestrians"
import { createQianmen } from "./qianmen"
import { createStreets } from "./streets"
import {
  bridges,
  flagPoleRadius,
  flagSteps,
  gardenBed,
  halls as hallDimensions,
  hallSteps,
  monumentCore,
  monumentHeight,
  monumentSteps,
  qianmenSite,
  terrace,
  terraceHeight,
} from "./terrain"

const platformHeight = flagSteps.count * flagSteps.rise
const finialRadius = 0.215
const finialHeight = 22.5 - finialRadius
const memorialSite = { z: 530.5, width: 106, length: 121, body: 105.5, height: 33.6 }
const memorialNorth = memorialSite.z - memorialSite.length / 2
const qianmenNorth = qianmenSite.z - qianmenSite.length / 2
const hallFront = hallSteps.start + hallSteps.depth

function landscape(scene: T.Group, buildings: T.Group, elms: T.Texture) {
  const transform = new T.Object3D()
  const box = new T.BoxGeometry()
  const post = new T.CylinderGeometry(1, 1, 1, 12)
  const globe = new T.SphereGeometry(1, 9, 6)
  const groups = new Map<T.BufferGeometry, { matrix: T.Matrix4; color: T.Color }[]>()
  function part(
    geo: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
  ) {
    transform.position.set(x, y, z)
    transform.scale.set(w, h, d)
    transform.updateMatrix()
    if (!groups.has(geo)) groups.set(geo, [])
    groups.get(geo)?.push({ matrix: transform.matrix.clone(), color: new T.Color(color) })
  }
  function drawParts(parent: T.Group) {
    for (const [geo, items] of groups) {
      const batch = new T.InstancedMesh(geo, new T.MeshStandardMaterial(), items.length)
      items.forEach(({ matrix, color }, i) => {
        batch.setMatrixAt(i, matrix)
        batch.setColorAt(i, color)
      })
      batch.castShadow = true
      batch.receiveShadow = true
      parent.add(batch)
    }
    groups.clear()
  }
  const channel = new T.Shape(landscapeData.river.map(([x, z]) => new T.Vector2(x, -z)))
  const water = new T.Mesh(
    new T.ShapeGeometry(channel).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0x213242, metalness: 0.32, roughness: 0.19 }),
  )
  water.position.y = 0.028
  water.receiveShadow = true
  scene.add(water)
  for (const z of [-89.5, -106.9]) {
    let start = -32
    for (const { x, width } of bridges) {
      const end = x - width / 2
      part(box, (start + end) / 2, 0.19, z, end - start, 0.38, 0.46, 0xc9bdab)
      start = x + width / 2
    }
    part(box, (start + 32) / 2, 0.19, z, 32 - start, 0.38, 0.46, 0xc9bdab)
  }
  for (const side of [-1, 1]) {
    part(box, side * 80, 0.42, -82.6, 62, 0.84, 6.7, 0x44532c)
    part(box, side * 80, 0.36, -78.8, 71, 0.71, 1.08, 0x737a2f)
    part(box, side * 80, 0.14, -78, 71, 0.32, 0.75, 0xbdb4a2)
  }
  for (const x of gardens) {
    const { width, length, edge, curb, soil } = gardenBed
    part(box, x, curb / 2, gardenZ, width, curb, length, 0xb5a992)
    // The deformable top is a separate surface. Leave clearance for the deepest tread.
    const base = soil - gardenBed.topsoil
    part(box, x, base / 2, gardenZ, width - edge * 2, base, length - edge * 2, 0x69513b)
  }
  for (let i = 0; i < flagSteps.count; i++) {
    const size = flagBaseSize - 2 * flagSteps.run * i
    part(box, 0, (i + 0.5) * flagSteps.rise, flagZ, size, flagSteps.rise, size, 0xd5cebf)
  }
  drawParts(scene)
  const mast = new T.Group()
  mast.position.set(0, platformHeight, flagZ)
  scene.add(mast)
  const height = finialHeight - 0.1
  part(post, 0, height / 2, 0, flagPoleRadius, height, flagPoleRadius, 0xcfc6b7)
  part(globe, 0, finialHeight, 0, finialRadius, finialRadius, finialRadius, 0xcfa149)
  drawParts(mast)

  // Mao Memorial Hall. The north and south stairs use the extra depth of the site.
  const memorial = new T.Group()
  memorial.position.z = memorialSite.z
  buildings.add(memorial)
  for (let i = 0; i < 20; i++) {
    const depth = T.MathUtils.lerp(memorialSite.length, memorialSite.body, i / 20)
    part(box, 0, (i + 0.5) * 0.2, 0, memorialSite.width, 0.2, depth, 0xd4c8b4)
  }
  part(box, 0, 12.75, 0, 82, 17.5, 82, 0x927357)
  const octagon = new T.CylinderGeometry(1, 1, 1, 8).toNonIndexed()
  octagon.computeVertexNormals()
  for (const s of [-1, 1]) {
    for (let i = -13; i <= 13; i++) {
      part(box, i * 2.45, 11.7, s * 41, 2.1, 14.6, 0.26, 0x44382d)
      part(box, i * 2.45, 27, s * 40, 1.95, 3.2, 0.24, 0x466067)
      part(box, s * 40, 27, i * 2.45, 0.24, 3.2, 1.95, 0x466067)
    }
    // Twelve shafts across each face, counting each corner only once.
    for (let i = 0; i < 12; i++) {
      const offset = (i - 5.5) * 8.7
      part(octagon, offset, 12.75, s * 47.85, 0.75, 17.5, 0.75, 0xf0d5b6)
      if (i > 0 && i < 11) part(octagon, s * 47.85, 12.75, offset, 0.75, 17.5, 0.75, 0xf0d5b6)
    }
  }
  // Two shallow, square hipped roofs with a glazed storey between them.
  const hip = new T.CylinderGeometry(0.84, 1, 1, 4, 1, false, Math.PI / 4).toNonIndexed()
  hip.computeVertexNormals()
  for (const [y, h, w, color] of [
    [22.2, 1.4, 101, 0xd7bd8c],
    [23.25, 0.7, memorialSite.body, 0x974623],
    [27.1, 4, 80, 0xc7b997],
    [29.6, 1, 92, 0x974623],
    [30.45, 0.7, 96, 0xd7bd8c],
  ])
    part(box, 0, y, 0, w, h, w, color)
  for (const [y, h, size] of [
    [24.35, 1.5, memorialSite.body],
    [memorialSite.height - 1.4, 2.8, 96],
  ]) {
    const radius = size / Math.SQRT2
    part(hip, 0, y, 0, radius, h, radius, 0xb07636)
  }
  drawParts(memorial)

  // Zhengyangmen sits between the south end of the square and Qianmen.
  const qianmen = createQianmen()
  buildings.add(qianmen)

  // Each terrace tread uses three non-overlapping slabs. Match the walkable
  // cross-shaped landing and leave the four recessed corners open.
  for (let i = 0; i < terrace.count; i++) {
    const width = terrace.width - 2 * terrace.run * i
    const length = terrace.length - 2 * terrace.run * i
    const y = (i + 0.5) * terrace.rise
    const stone = i === terrace.count - 1 ? 0xb9aea1 : 0xd7cdbc
    part(box, 0, y, monumentZ, width, terrace.rise, length - 2 * terrace.inset, stone)
    for (const side of [-1, 1]) {
      part(
        box,
        0,
        y,
        monumentZ + (side * (length - terrace.inset)) / 2,
        width - 2 * terrace.inset,
        terrace.rise,
        terrace.inset,
        stone,
      )
    }
  }
  // Stone courses along the four approaches, and recessed relief surrounds.
  for (let i = -8; i <= 8; i++) {
    const x = i * 2.4
    const length = Math.abs(i) < 8 ? 55.7 : 45.7
    part(box, x, terraceHeight, monumentZ, 0.022, 0.004, length, 0x867f75)
  }
  for (let i = -13; i <= 13; i++) {
    const width = Math.abs(i) < 11 ? 44.6 : 34.6
    part(box, 0, terraceHeight, monumentZ + 2.1 * i, width, 0.004, 0.021, 0x867f75)
  }
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      part(box, i * 3.82, terraceHeight + 3.72, monumentZ + side * 4.63, 3.55, 2, 0.08, 0xa39985)
      part(box, i * 3.82, terraceHeight + 3.72, monumentZ + side * 4.68, 3.36, 1.76, 0.08, 0xddd0b9)
    }
    for (const i of [-1, 1]) {
      part(box, side * 6.02, terraceHeight + 3.72, monumentZ + i * 2.18, 0.08, 2, 4.12, 0xa39985)
      part(box, side * 6.07, terraceHeight + 3.72, monumentZ + i * 2.18, 0.08, 1.76, 3.94, 0xddd0b9)
    }
  }
  for (let i = 0; i < monumentSteps.count; i++) {
    const size = monumentBaseSize - 2 * monumentSteps.run * i
    part(
      box,
      0,
      terraceHeight + (i + 0.5) * monumentSteps.rise,
      monumentZ,
      size,
      monumentSteps.rise,
      size,
      0xd7cdbc,
    )
  }
  part(box, 0, terraceHeight + 3.6, monumentZ, monumentCore.width, 3, monumentCore.length, 0xc6bcb0)
  for (const [size, y, h] of [
    [13, 5.3, 0.5],
    [9, 6, 1.1],
    [6.4, 7, 1],
  ])
    part(box, 0, y + terraceHeight, monumentZ, size, h, size * 0.77, 0xc6bcb0)
  drawParts(buildings)
  const tower = new T.Group()
  buildings.add(tower)
  const foot = 7.5 + terraceHeight
  const shoulder = monumentHeight - 3.24
  const middle = (foot + shoulder) / 2
  for (const [size, y, h] of [
    [5.8, middle, shoulder - foot],
    [6.5, shoulder + 0.34, 0.68],
    [7.1, shoulder + 1.04, 0.73],
    [6.55, shoulder + 1.8, 0.8],
  ])
    part(box, 0, y, monumentZ, size, h, size * 0.77, 0xc6bcb0)
  for (let y = foot + 0.5; y < shoulder; y += 0.86)
    part(box, 0, y, monumentZ, 5.829, 0.019, 4.51, 0x948a7e)
  for (let i = 0; i < 4; i++)
    part(
      box,
      0,
      monumentHeight - (3.5 - i) * 0.26,
      monumentZ,
      6.5 - i * 1.25,
      0.26,
      4.96 - i * 0.96,
      0xa49783,
    )
  part(box, 0, middle, monumentZ - 2.26, 2.9, 14.7, 0.17, 0xb5a691)
  const plaque = document.createElement("canvas")
  plaque.width = 180
  plaque.height = 1200
  const ctx = context2D(plaque)
  ctx.font = 'bold 125px "KaiTi",serif'
  ctx.fillStyle = "#eebb5a"
  ctx.textAlign = "center"
  Array.from("人民英雄永垂不朽", (char, i) => ctx.fillText(char, 90, 138 + i * 145))
  const lettering = new T.CanvasTexture(plaque)
  lettering.colorSpace = T.SRGBColorSpace
  const text = new T.Mesh(
    new T.PlaneGeometry(2.55, 14.4),
    new T.MeshBasicMaterial({ map: lettering, transparent: true }),
  )
  text.rotation.y = Math.PI
  text.position.set(0, middle, monumentZ - 2.36)
  tower.add(text)
  drawParts(tower)
  const halls = hallDimensions.map(({ side, width: depth, length, height }) => {
    const { start, run, rise, count, z } = hallSteps
    for (let i = 0; i < count; i++) {
      const edge = start + i * run
      part(
        box,
        (side * (edge + hallFront)) / 2,
        (i + 0.5) * rise,
        z,
        hallFront - edge,
        rise,
        hallSteps.length,
        0xd8cabb,
      )
    }
    drawParts(buildings)

    // Local x runs back from the playable landing; z is centred on the entrance.
    const hall = new T.Group()
    hall.position.set(side * hallFront, 0, z)
    buildings.add(hall)
    const west = side < 0
    const stone = west ? 0xd6c7b1 : 0xd3bf9c
    const floor = west ? 5 : count * rise
    const lintel = west ? 30 : 25
    const opening = lintel - floor
    const middle = (depth + 15) / 2
    part(box, side * middle, 13.5, 0, depth - 15, 27, length - 1, stone)
    part(box, side * (middle - 0.5), 27.5, 0, depth - 14, 1, length, 0xc7ad91)
    for (const end of [-1, 1]) {
      for (let offset = 77; offset < length / 2 - 3; offset += 5.6) {
        part(box, side * 15, 14, end * offset, 0.52, 20, 3.3, 0x404751)
        for (const y of [9, 14, 19]) part(box, side * 14.65, y, end * offset, 0.5, 0.5, 3.4, stone)
      }
      for (let x = 20; x < depth - 4; x += 5.6)
        part(box, side * x, 14, end * (length / 2 - 0.5), 3.3, 20, 0.52, 0x404751)
    }

    if (west) {
      // The auditorium rises above the north banquet hall and south committee rooms.
      part(box, side * 92, 34.5, 0, 132, 13, 124, stone)
      part(box, side * 92, 41.5, 0, 134, 1, 126, 0xc7ad91)
      part(box, side * 92, (42 + height) / 2, 0, 116, height - 42, 108, 0xb3a58d)
      for (const [offset, rise] of [
        [-111, 10],
        [111, 5],
      ]) {
        part(box, side * 98, 28 + rise / 2, offset, 114, rise, 78, stone)
        part(box, side * 98, 28.5 + rise, offset, 116, 1, 80, 0xc7ad91)
      }
    }

    // Raise the Great Hall plinth behind the last tread without changing the terrain.
    part(box, side * 7.5, floor / 2, 0, 15, floor, 144, 0xc7ad91)
    part(box, side * 13.5, floor + opening / 2, 0, 3, opening, 108, 0x977e65)
    for (const end of [-1, 1]) {
      // Only the two flanking towers of the 1959 museum reach 39.83 m.
      const top = west ? 33 : height
      part(box, side * 8, (top - 1 + floor) / 2, end * 63, 14, top - 1 - floor, 18, stone)
      part(box, side * 9, top - 0.5, end * 63, 18, 1, 18, 0x9d7744)
      part(box, side * 1, 17, end * 63, 0.36, 17, 12, 0xc1a889)
    }
    for (let i = 0; i < 12; i++) {
      const offset = (i - 5.5) * 9
      if (west) {
        part(post, side * 3, 17.5, offset, 1, 25, 1, stone)
        for (const y of [5.5, 29.5]) part(post, side * 3, y, offset, 1.35, 1, 1.35, 0xc7ad91)
      } else {
        // Two rows of square piers frame eleven openings.
        for (const x of [3, 9])
          part(box, side * x, floor + opening / 2, offset, 2, opening, 2, stone)
      }
      if (i === 11) break
      const center = offset + 4.5
      const glass = opening - 1.5
      part(box, side * 12, floor + glass / 2, center, 0.5, glass, 8, west ? 0x304963 : 0x342f2c)
      for (let y = floor + 2; y < lintel - 1.5; y += 2.1)
        part(box, side * 11.68, y, center, 0.18, 0.12, 8.04, 0x1e252b)
      for (const k of [-2, 0, 2])
        part(box, side * 11.55, floor + glass / 2, center + k, 0.15, glass, 0.14, 0x232127)
      if (!west || Math.abs(center) > 18)
        part(box, side * 11.5, lintel - 9, center, 0.38, 2.6, 8.1, 0xa39985)
    }
    for (const [y, h, w, color] of [
      [2.5, 5, 17, 0xdbbf9e],
      [5.4, 0.8, 19, 0xefcf9d],
      [6.1, 0.6, 20, 0x805635],
      [6.9, 1, 16, 0x976b3e],
    ])
      part(box, side * 10, lintel + y, 0, w, h, 108, color)
    part(box, side * 0.5, lintel + 5.4, 0, 0.3, 0.48, 108, 0x305648)
    part(globe, side * 1.4, lintel + 2.5, 0, 0.56, 2.6, 2.6, 0xdaa146)
    part(globe, side * 1.14, lintel + 2.5, 0, 0.55, 2.3, 2.3, 0xb52117)
    for (let i = -2; i <= 2; i++)
      part(
        globe,
        side * 0.61,
        lintel + 3.05 - 0.14 * i * i,
        i * 0.63,
        0.12,
        i ? 0.19 : 0.41,
        i ? 0.19 : 0.41,
        0xf3b62c,
      )
    drawParts(hall)
    return { hall, side, depth, height, north: z - length / 2 }
  })
  // Keep the atlas on the CPU so a hit between branches doesn't stall on a GPU readback.
  const image = elms.image as HTMLImageElement
  const mask = document.createElement("canvas")
  mask.width = image.width
  mask.height = image.height
  const pixels = context2D(mask, { willReadFrequently: true })
  pixels.drawImage(image, 0, 0)
  class Tree extends T.Sprite {
    override raycast(ray: T.Raycaster, hits: T.Intersection[]) {
      const index = hits.length
      super.raycast(ray, hits)
      const uv = hits[index]?.uv
      const { map, alphaTest } = this.material
      if (!uv || !map) return
      const { x, y } = map.transformUv(uv)
      const { data } = pixels.getImageData(x * mask.width, y * mask.height, 1, 1)
      if (data[3] < alphaTest * 255) hits.pop()
    }
  }
  let treeIndex = 0
  const leaves = [0, 1].map((index) => {
    const map = elms.clone()
    map.offset.x = index / 2
    map.repeat.x = 0.5
    map.updateMatrix()
    return new T.SpriteMaterial({ map, transparent: false, alphaTest: 0.44, color: 0x384050 })
  })
  function addTree(x: number, z: number, size: number) {
    const tree = new Tree(leaves[treeIndex++ % 2])
    tree.position.set(x, size * 0.476, z)
    tree.scale.set(size * 0.93, size, 1)
    scene.add(tree)
  }
  for (let i = 0; i < 44; i++) {
    const h = 11 + Math.cos(i * 17) * 2
    if (Math.abs(i * 6.4 - 140) > 60) addTree(i * 6.4 - 140, 476 + Math.sin(i) * 3, h)
    if (Math.abs(i * 6.4 - 142) > 60) addTree(i * 6.4 - 142, 594, h * 1.42)
    for (const s of [-1, 1]) {
      const z = i * 15 + 8
      if (!cityClear(s * 231, z, -3) && Math.abs(z - hallSteps.z) > hallSteps.length / 2 + 4)
        addTree(s * 231, z, h)
      addTree(s * (59 + i * 3.2), -88 + Math.cos(i) * 3, h)
      addTree(s * (55 + i * 3.6), -128, h * 1.3)
    }
  }
  function cutaway(car: Position, reach: number) {
    // Keep the surface meshes pickable when a near roof would hide the tank.
    function roof(group: T.Group, blocked: boolean) {
      for (const child of group.children) {
        if (child instanceof T.Mesh) {
          child.material.visible = !blocked
          child.userData.cutaway = blocked
        }
      }
    }
    roof(
      memorial,
      reach > 0 &&
        Math.abs(car.x) < memorialSite.width / 2 + 1 &&
        car.z < memorialNorth &&
        car.z + memorialSite.height * reach > memorialNorth,
    )
    roof(
      qianmen,
      reach > 0 &&
        Math.abs(car.x) < qianmenSite.width / 2 + 1 &&
        car.z < qianmenNorth &&
        car.z + qianmenSite.height * reach > qianmenNorth,
    )
    for (const { hall, side, depth, height, north } of halls) {
      const x = car.x * side - hallFront
      roof(hall, reach > 0 && x > 0 && x < depth && car.z < north && car.z + height * reach > north)
    }
  }
  return { tower, mast, cutaway }
}

function flagMaterial() {
  const fabric = document.createElement("canvas")
  fabric.width = 384
  fabric.height = 256
  const ctx = context2D(fabric)
  ctx.fillStyle = "#d81e12"
  ctx.fillRect(0, 0, 384, 256)
  ctx.fillStyle = "#ffcf39"
  for (const [x, y, r] of [
    [64, 64, 36],
    [125, 19, 12],
    [151, 46, 12],
    [151, 84, 12],
    [125, 110, 12],
  ]) {
    ctx.beginPath()
    for (let j = 0; j < 10; j++) {
      const a = (Math.PI * j) / 5
      const d = j % 2 ? r * 0.4 : r
      ctx.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d)
    }
    ctx.fill()
  }
  const map = new T.CanvasTexture(fabric)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshLambertMaterial({ map, side: T.DoubleSide })
}

function createFlagpole(mast: T.Group, material: T.Material) {
  const geo = new T.PlaneGeometry(1, 1, 26, 8)
  const flag = new T.Mesh(geo, material)
  flag.position.y = 19.7 - platformHeight
  mast.add(flag)
  const { uv, position } = geo.attributes
  // The pole rests across the edge of the platform with its tip on the paving.
  const restHeight = platformHeight + 2 * flagPoleRadius
  const slope = (restHeight - finialRadius) / finialHeight
  let progress = 0
  let side = 1
  return {
    isPole(object: T.Object3D) {
      return object.parent === mast && object !== flag
    },
    reset() {
      progress = 0
      mast.position.y = platformHeight
      mast.rotation.set(0, 0, 0)
      flag.rotation.y = 0
    },
    update(angle: number | undefined, dt: number, reduced: boolean) {
      if (angle === undefined || progress === 1) return false
      progress = reduced ? 1 : Math.min(1, progress + dt / 0.65)
      // Turn the cloth at most a quarter turn so it lands flat in either direction.
      side = Math.cos(angle) < 0 ? -1 : 1
      const yaw = side < 0 ? angle - Math.sign(angle) * Math.PI : angle
      const tilt = progress ** 1.5 * (Math.PI / 2 + Math.asin(slope))
      mast.position.y = T.MathUtils.lerp(platformHeight, restHeight, progress)
      mast.rotation.set(side * tilt, yaw, 0, "YXZ")
      flag.rotation.y = -yaw * (1 - progress)
      return true
    },
    wave(time: number) {
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i)
        const v = uv.getY(i)
        const fold = (1 - progress) * u * Math.sin(11 * u + v * 2 - time * 4)
        const y = v * 3.4 - 0.85 * u + 0.14 * fold
        const drape = (restHeight - (flag.position.y + y) * slope - 0.04) * Math.min(1, 5 * u)
        const z = 0.49 * fold + progress * side * drape
        position.setXYZ(i, 5 * u + 0.1 * fold, y, z)
      }
      position.needsUpdate = true
      geo.computeVertexNormals()
    },
  }
}

// Soft occlusion for fixed landmarks outside the moving high-resolution shadow map.
function pavementShade() {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 2048
  const ctx = context2D(canvas)
  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, 2048, 2048)
  ctx.translate(1024, 1024)
  ctx.scale(2048 / 600, 2048 / 1200)
  ctx.translate(0, -360)
  ctx.filter = "blur(5px)"
  ctx.fillStyle = "#777777"
  for (const { side, width, length } of hallDimensions) {
    const { start, z, length: steps } = hallSteps
    ctx.fillRect(side * (hallFront + 15), z - length / 2, side * (width - 15), length)
    ctx.fillRect(side * start, z - steps / 2, side * (hallSteps.depth + 15), steps)
    ctx.fillRect(side * 80 - 39, -99, 78, 20)
  }
  ctx.fillRect(-memorialSite.width / 2, memorialNorth, memorialSite.width, memorialSite.length)
  ctx.fillRect(-qianmenSite.width / 2, qianmenNorth, qianmenSite.width, qianmenSite.length)
  ctx.fillRect(-58, -145, 116, 4)
  ctx.fillRect(-terrace.width / 2, monumentZ - terrace.length / 2, terrace.width, terrace.length)
  ctx.fillRect(-5, flagZ - 5, 10, 10)
  for (const x of gardens) ctx.fillRect(x - 4.25, gardenZ - 28, 8.7, 56)
  ctx.filter = "blur(1px)"
  for (const p of lamps) {
    ctx.beginPath()
    ctx.ellipse(p.x + 0.36, p.z - 0.2, 1, 0.74, -0.5, 0, 2 * Math.PI)
    ctx.fill()
  }
  const shade = new T.CanvasTexture(canvas)
  shade.repeat.set(4800 / 600, 1800 / 1200)
  shade.offset.set((1 - shade.repeat.x) / 2, (1 - shade.repeat.y) / 2)
  return shade
}

export async function createWorld(scene: T.Scene) {
  const loader = new T.TextureLoader()
  const [sky, stone, trees, wood, patina, portrait, earth, blossom, leaves, asphalt, cloth] =
    await Promise.all(
      [
        "sky.webp",
        "stone.webp",
        "elms.webp",
        "timber.webp",
        "patina.webp",
        "gate-portrait.png",
        "soil.webp",
        "blossom.webp",
        "leaves.webp",
        "asphalt.webp",
        "camp.webp",
      ].map((name) => loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}`)),
    )
  cloth.anisotropy = 8
  for (const map of [sky, stone, trees, earth, blossom, leaves, asphalt, cloth])
    map.colorSpace = T.SRGBColorSpace
  const night = createNight(scene, sky)
  const { sun, dome } = night
  stone.wrapS = stone.wrapT = T.RepeatWrapping
  stone.repeat.set(400, 150)
  stone.anisotropy = 12
  const ground = new T.Mesh(
    new T.PlaneGeometry(4800, 1800),
    new T.MeshStandardMaterial({
      map: stone,
      aoMap: pavementShade(),
      color: 0xb8b9bc,
      roughness: 0.48,
      roughnessMap: stone,
      bumpMap: stone,
      bumpScale: 0.021,
    }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.z = 360
  ground.receiveShadow = true
  ground.userData.pavement = true
  // Only scenery and practice props can receive surface effects, not the sky or walkers.
  const scenery = new T.Group()
  scene.add(scenery)
  const buildings = new T.Group()
  scenery.add(ground, buildings)
  const paint = createStreets(scenery, asphalt)
  const curbs = createCurbs(scenery)
  const blocks = createDistricts(buildings)
  function districts(car: Position, overhead: boolean) {
    paint(car)
    curbs(car)
    blocks(car, overhead)
  }
  const { tower, mast, cutaway } = landscape(scenery, buildings, trees)
  const fabric = flagMaterial()
  const flags = createGate(scenery, buildings, portrait, fabric)
  const flagpole = createFlagpole(mast, fabric)
  const pedestrians = new T.Group()
  scene.add(pedestrians)
  const walk = createPedestrians(pedestrians)
  let walkClock = 0
  let lastWalk = 0
  let holdUntil = 0
  return {
    wood,
    cloth,
    patina,
    earth,
    blossom,
    leaves,
    scenery,
    buildings,
    districts,
    flagpole,
    pedestrians,
    react(time: number) {
      holdUntil = time + 0.55
    },
    resetWalkers() {
      walkClock = lastWalk = holdUntil = 0
      walk(0)
    },
    update(car: Position, camera: T.Camera, time: number, overhead = false, reduced = false) {
      // Hide only standing landmarks that would obscure the vehicle.
      const reach = overhead ? Math.tan(Math.PI / 2 + camera.rotation.x) : 0
      cutaway(car, reach)
      const column = monumentZ - car.z
      const pole = flagZ - car.z
      tower.visible = !(
        overhead &&
        Math.abs(car.x) < 7 &&
        column > 0 &&
        column < monumentHeight * reach + 6
      )
      mast.visible = !(
        overhead &&
        mast.rotation.x === 0 &&
        pole > 0 &&
        pole < 24 * reach + 3 &&
        (Math.abs(car.x) < 3.5 || (car.x > 0 && car.x < 9 && pole > 16 * reach - 3))
      )
      sun.target.position.set(car.x, 0, car.z)
      sun.position.set(car.x + 38, 38, car.z - 82)
      night.update(time, reduced)
      dome.position.copy(camera.position)
      flags(time)
      flagpole.wave(time)
      if (!pedestrians.visible) return
      if (time < lastWalk) walkClock = holdUntil = 0
      walkClock += Math.max(0, time - Math.max(lastWalk, holdUntil))
      lastWalk = time
      walk(walkClock)
    },
  }
}
