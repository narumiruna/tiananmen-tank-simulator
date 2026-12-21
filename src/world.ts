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
  hallSteps,
  monumentCore,
  monumentSteps,
} from "./terrain"

const platformHeight = flagSteps.count * flagSteps.rise
const finialHeight = 23.55 - platformHeight
const finialRadius = 0.215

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
  const height = 23.45 - platformHeight
  part(post, 0, height / 2, 0, flagPoleRadius, height, flagPoleRadius, 0xcfc6b7)
  part(globe, 0, finialHeight, 0, finialRadius, finialRadius, finialRadius, 0xcfa149)
  drawParts(mast)

  // Southern colonnade beyond the monument.
  part(box, 0, 22.3, 166, 45, 5.1, 36, 0xc7b997)
  part(box, 0, 25.2, 166, 48, 0.73, 38, 0xb07636)
  for (let i = -13; i <= 13; i++) {
    part(box, i * 1.5, 22.6, 147.99, 1.12, 2.95, 0.11, 0x466067)
    part(box, i * 1.5, 9, 146.93, 1.22, 14, 0.13, 0x44382d)
  }
  part(box, 0, 8.5, 166, 55, 17, 38, 0x927357)
  for (let x = -31.5; x <= 31.5; x += 3.5) part(box, x, 9.1, 142, 1.47, 15.55, 1.47, 0xf0d5b6)
  for (const [y, h, w, color] of [
    [1, 2, 74, 0xd4c8b4],
    [16.95, 1.65, 68, 0xd7bd8c],
    [18.24, 1, 70, 0x974623],
    [19.5, 1.58, 66, 0xc26a2a],
  ]) {
    part(box, 0, y, 164, w, h, 49, color)
  }

  // Place the original colonnade at the memorial footprint (106 × 121 m).
  const memorial = new T.Group()
  memorial.scale.set(106 / 74, 1.25, 121 / 49)
  memorial.position.z = 530.5 - 164 * memorial.scale.z
  buildings.add(memorial)
  drawParts(memorial)

  // Zhengyangmen sits between the south end of the square and Qianmen.
  const qianmen = createQianmen()
  buildings.add(qianmen)

  // A stepped monument flanked by two colonnaded halls across the square.
  for (let i = 0; i < monumentSteps.count; i++) {
    const size = monumentBaseSize - 2 * monumentSteps.run * i
    part(
      box,
      0,
      (i + 0.5) * monumentSteps.rise,
      monumentZ,
      size,
      monumentSteps.rise,
      size,
      0xd7cdbc,
    )
  }
  part(box, 0, 3.6, monumentZ, monumentCore.width, 3, monumentCore.length, 0xc6bcb0)
  for (const [size, y, h] of [
    [13, 5.3, 0.5],
    [9, 6, 1.1],
    [6.4, 7, 1],
  ])
    part(box, 0, y, monumentZ, size, h, size * 0.77, 0xc6bcb0)
  drawParts(buildings)
  const tower = new T.Group()
  buildings.add(tower)
  for (const [size, y, h] of [
    [5.8, 19, 23],
    [6.5, 30.8, 0.68],
    [7.1, 31.5, 0.73],
    [6.55, 32.2, 0.8],
  ])
    part(box, 0, y, monumentZ, size, h, size * 0.77, 0xc6bcb0)
  for (let y = 8; y < 31; y += 0.86) part(box, 0, y, monumentZ, 5.829, 0.019, 4.51, 0x948a7e)
  for (let i = 0; i < 4; i++)
    part(box, 0, 32.76 + i * 0.28, monumentZ, 6.5 - i * 1.25, 0.29, 4.96 - i * 0.96, 0xa49783)
  part(box, 0, 19, monumentZ - 2.26, 2.76, 17.4, 0.17, 0xb5a691)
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
    new T.PlaneGeometry(2.65, 17),
    new T.MeshBasicMaterial({ map: lettering, transparent: true }),
  )
  text.rotation.y = Math.PI
  text.position.set(0, 19, monumentZ - 2.36)
  tower.add(text)
  drawParts(tower)
  const halls: T.Group[] = []
  for (const s of [-1, 1]) {
    for (let i = 0; i < hallSteps.count; i++) {
      const { start, depth, run, rise, z, length } = hallSteps
      part(
        box,
        s * (start + depth / 2 + i * run),
        (i + 0.5) * rise,
        z,
        depth,
        rise,
        length,
        0xd8cabb,
      )
    }
    drawParts(buildings)
    const hall = new T.Group()
    halls.push(hall)
    // Preserve the architectural details around the portico, extend the volume behind it.
    hall.scale.set(1, 1.4, 335 / 188)
    hall.position.set(
      s * (hallSteps.start + hallSteps.depth - 95),
      0,
      hallSteps.z - 33 * hall.scale.z,
    )
    buildings.add(hall)
    const west = s < 0
    const stone = west ? 0xd6c7b1 : 0xd3bf9c
    part(box, 204.5 * s, 11, 33, 200, 22, 188, stone)
    part(box, 103 * s, 11, 33, 5, 22, 95, 0x977e65)
    for (let i = 0; i < 57; i++) {
      const z = -57 + i * 3.2
      if (Math.abs(z - 33) < 43) continue
      part(box, s * 104.4, 11, z, 0.48, 16, 1.88, 0x404751)
      for (const y of [8, 13, 18]) part(box, s * 104, y, z, 1, 0.38, 2, stone)
    }
    for (const edge of [-1, 1]) {
      part(box, 100 * s, 12.2, 33 + edge * 42, 10, west ? 19.2 : 24, west ? 12 : 8, stone)
      if (!west) part(box, 100 * s, 24.7, 33 + edge * 42, 11, 1.18, 9, 0x9d7744)
    }
    for (let j = -6; j <= 6; j++) {
      const z = 33 + j * 5.5
      part(post, 96 * s, 12.25, z, 0.91, 18.4, 0.91, stone)
      for (const y of [3.35, 20.86]) part(post, 96 * s, y, z, 1.23, 0.9, 1.23, 0xc7ad91)
      if (j === 6) continue
      part(box, s * 100.4, 11.7, z + 2.75, 0.57, 17.74, 4.8, west ? 0x304963 : 0x342f2c)
      for (let y = 4.7; y <= 20; y += 1.54)
        part(box, s * 100.06, y, z + 2.75, 0.12, 0.09, 4.83, 0x1e252b)
      for (const k of [1.5, 2.75, 4]) part(box, s * 100, 11.7, z + k, 0.11, 17.76, 0.09, 0x232127)
      if (!west || Math.abs(j) > 2) part(box, s * 99.9, 15.4, z + 2.75, 0.28, 2.1, 4.93, 0xa39985)
    }
    part(box, 95 * s, 24, 33, 0.26, 0.64, 98, 0x305648)
    part(globe, 94.6 * s, 22.91, 33, 0.56, 2.13, 2.13, 0xdaa146)
    part(globe, 94.4 * s, 22.91, 33, 0.55, 1.88, 1.88, 0xb52117)
    for (let i = -2; i <= 2; i++)
      part(
        globe,
        93.91 * s,
        23.36 - 0.114 * i * i,
        33 + i * 0.514,
        0.12,
        i ? 0.157 : 0.34,
        i ? 0.157 : 0.34,
        0xf3b62c,
      )
    for (const [y, h, w, color] of [
      [22.5, 2, 9, 0xdbbf9e],
      [24, 1.1, 10, 0xefcf9d],
      [24.9, 0.75, 11, 0x805635],
      [25.75, 1, 8, 0x976b3e],
    ])
      part(box, 100 * s, y, 33, w, h, 99, color)
    drawParts(hall)
  }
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
    roof(memorial, reach > 0 && Math.abs(car.x) < 54 && car.z < 470 && car.z + 33 * reach > 470)
    roof(qianmen, reach > 0 && Math.abs(car.x) < 57 && car.z < 733 && car.z + 36 * reach > 733)
    for (const h of halls) {
      const x = car.x * Math.sign(h.position.x)
      roof(h, reach > 0 && x > 235 && x < 445 && car.z < 88 && car.z + 37 * reach > 87)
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
  for (const s of [-1, 1]) {
    ctx.fillRect(s * 340 - 108, 88, 216, 335)
    ctx.fillRect(s * 80 - 39, -99, 78, 20)
  }
  ctx.fillRect(-53, 470, 106, 121)
  ctx.fillRect(-56, 733, 112, 24)
  ctx.fillRect(-58, -145, 116, 4)
  ctx.fillRect(-11, monumentZ - 11, 22, 22)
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
  const [sky, stone, trees, wood, patina, portrait, earth, blossom, leaves, asphalt] =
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
      ].map((name) => loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}`)),
    )
  for (const map of [sky, stone, trees, earth, blossom, leaves, asphalt])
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
      tower.visible = !(overhead && Math.abs(car.x) < 7 && column > 0 && column < 34 * reach + 6)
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
