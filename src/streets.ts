import * as T from "three"
import { onStreet, roads } from "./city"
import { nearbyInstances } from "./districts"
import { context2D } from "./dom"

// Road joins share the same world-space asphalt UVs, including the round end caps.
export function createStreets(scenery: T.Group, asphalt: T.Texture) {
  const positions: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  const paint: T.Matrix4[] = []
  const colors: number[] = []
  const pose = new T.Object3D()
  const junctions = new Map<string, number>()
  const names = new Map<string, string[]>()
  for (const road of roads) {
    for (const p of road.points) {
      const id = p.join()
      const list = names.get(id) ?? []
      list.push(road.name)
      names.set(id, list)
      junctions.set(id, Math.max(junctions.get(id) ?? 0, road.width / 2))
    }
  }
  function vertex(x: number, z: number) {
    positions.push(x, 0.012, z)
    uv.push(x / 11, z / 11)
    return positions.length / 3 - 1
  }
  const signs: { x: number; z: number; angle: number; name: string }[] = []
  for (const { width, points, name } of roads) {
    const r = width / 2
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i]
      const center = vertex(x, z)
      for (let j = 0; j <= 24; j++) {
        const angle = (j * Math.PI) / 12
        const edge = vertex(x + r * Math.sin(angle), z + r * Math.cos(angle))
        if (j) indices.push(center, edge - 1, edge)
      }
      if (!i) continue
      const [sx, sz] = points[i - 1]
      const length = Math.hypot(x - sx, z - sz)
      const dx = (x - sx) / length
      const dz = (z - sz) / length
      const a = vertex(sx - dz * r, sz + dx * r)
      const b = vertex(x - dz * r, z + dx * r)
      const c = vertex(x + dz * r, z - dx * r)
      const d = vertex(sx + dz * r, sz - dx * r)
      indices.push(a, b, c, a, c, d)
      const angle = -Math.atan2(dz, dx)
      function stripe(start: number, end: number, offset: number, depth: number, color = 0xb4b2a8) {
        const along = (start + end) / 2
        pose.position.set(sx + dx * along - dz * offset, 0.014, sz + dz * along + dx * offset)
        pose.rotation.set(-Math.PI / 2, angle, 0, "YXZ")
        pose.scale.set(end - start, depth, 1)
        pose.updateMatrix()
        paint.push(pose.matrix.clone())
        colors.push(color)
      }
      // A name change on a straight stretch isn't a crossing.
      const stop = (p: number[]) => {
        const crossing = names.get(p.join())
        return crossing && crossing.length > 1 && Math.abs(p[0]) > 10
          ? (junctions.get(p.join()) ?? 0) + 2
          : 0
      }
      const start = stop(points[i - 1])
      const end = length - stop(points[i])
      if (end <= start) continue
      const lanes = Math.max(1, Math.floor((r - 1.5) / 3.65))
      for (const side of [-1, 1]) {
        const curb = r - 1.6
        stripe(start, end, side * 0.16, 0.11, 0xd49b37)
        stripe(start, end, side * curb, 0.16)
        for (let lane = 1; lane < lanes; lane++) {
          for (let t = start + 2; t < end - 3; t += 9)
            stripe(t, t + 3, (side * curb * lane) / lanes, 0.14)
        }
        if (end - start < 26 || (side > 0 ? !start : end === length)) continue
        const edge = side > 0 ? start : end
        for (let j = -curb + 0.5; j < curb; j += 1.25) {
          stripe(edge + side * 1.6 - 1.6, edge + side * 1.6 + 1.6, j, 0.62)
        }
        const along = edge + side * 8
        const px = sx + dx * along + side * dz * (r + 0.38)
        const pz = sz + dz * along - side * dx * (r + 0.38)
        if (Math.abs(px) > 230 && !onStreet(px, pz))
          signs.push({ x: px, z: pz, angle: angle + (side * Math.PI) / 2, name })
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  asphalt.wrapS = asphalt.wrapT = T.RepeatWrapping
  asphalt.anisotropy = 8
  const road = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      map: asphalt,
      color: 0xb5bac1,
      bumpMap: asphalt,
      bumpScale: 0.012,
      roughness: 0.94,
      roughnessMap: asphalt,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  )
  road.userData.pavement = true
  road.receiveShadow = true
  const markings = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -2 }),
    paint.length,
  )
  markings.receiveShadow = true
  markings.raycast = () => {}
  scenery.add(road, markings)
  streetSigns(scenery, signs)
  return nearbyInstances(markings, paint, colors)
}

function streetSigns(
  parent: T.Group,
  signs: { x: number; z: number; angle: number; name: string }[],
) {
  const canvas = document.createElement("canvas")
  canvas.width = 1024
  canvas.height = 1024
  const ctx = context2D(canvas)
  const position: number[] = []
  const uv: number[] = []
  const order: number[] = []
  const posts = new T.InstancedMesh(
    new T.CylinderGeometry(0.07, 0.1, 5.2, 6),
    new T.MeshStandardMaterial({ color: 0x8e9293 }),
    signs.length,
  )
  const pole = new T.Matrix4()
  signs.forEach(({ x, z, name, angle }, i) => {
    posts.setMatrixAt(i, pole.makeTranslation(x, 2.6, z))
    const cell = roads.findIndex((row) => row.name === name)
    const left = (cell % 4) * 256
    const top = Math.floor(cell / 4) * 128
    ctx.fillStyle = "#123a65"
    ctx.fillRect(left, top, 256, 64)
    ctx.strokeStyle = "#d7dfda"
    ctx.lineWidth = 2
    ctx.strokeRect(left + 4, top + 4, 248, 56)
    ctx.fillStyle = "#e8ece0"
    ctx.font = "bold 38px sans-serif"
    ctx.textAlign = "center"
    ctx.fillText(name, left + 128, top + 46, 232)
    for (const side of [-1, 1]) {
      const a = position.length / 3
      for (const v of [0, 1])
        for (const u of [0, 1]) {
          const offset = (u - 0.5) * 4.8 * side
          position.push(x + offset * Math.cos(angle), 5.4 - v * 1.2, z - offset * Math.sin(angle))
          uv.push((left + u * 256) / 1024, 1 - (top + v * 64) / 1024)
        }
      order.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  })
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const geometry = new T.BufferGeometry()
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(order)
  const board = new T.Mesh(geometry, new T.MeshBasicMaterial({ map, color: 0x99a5b8 }))
  parent.add(posts, board)
}
