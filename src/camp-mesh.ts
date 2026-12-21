import * as T from "three"
import { awningGeometry } from "./awning"
import { bicycleGeometry } from "./bicycle"
import { damagedBus } from "./bus-damage"
import { type CampKind, campSize, isBus } from "./camp-layout"
import { bambooGeometry, leafletsGeometry } from "./camp-scatter"
import { campMaterial, clothGeometry, dividerGeometry, stripedBarrier } from "./camp-signs"
import { canopyGeometry } from "./canopy"
import { onStreet } from "./city"
import type { Position, Prop } from "./game"
import { goddessGeometry } from "./goddess"
import { provisionsGeometry } from "./provisions"
import { ridgeTentGeometry } from "./ridge-tent"
import { busGeometry } from "./street-bus"
import { tentGeometry } from "./tents"

function models() {
  const bike = bicycleGeometry()
  // Rest a dropped bicycle on its pedal and handlebar, before any impact.
  const fallen = bike.clone().rotateX(1.32)
  fallen.computeBoundingBox()
  const box = fallen.boundingBox
  if (box) fallen.translate(0, -box.min.y, -(box.min.z + box.max.z) / 2)
  return {
    tent: [0, 1, 2].map((i) => tentGeometry(false, i)),
    orange: [0, 1, 2].map((i) => tentGeometry(true, i)),
    ridge: [ridgeTentGeometry()],
    canopy: [canopyGeometry()],
    provisions: [provisionsGeometry()],
    bicycle: [bike],
    fallenBike: [fallen],
    awning: [awningGeometry()],
    bamboo: [bambooGeometry()],
    leaflets: [leafletsGeometry()],
    tricycle: [bicycleGeometry(true)],
    bus: [busGeometry(), busGeometry(true)],
    articulated: [busGeometry(false, true), busGeometry(true, true)],
    divider: [dividerGeometry(), stripedBarrier()],
    flag: [0, 1, 2, 3, 4, 5].map((i) => clothGeometry("flag", i)),
    banner: [0, 1, 2].map((i) => clothGeometry("banner", i)),
    aid: [clothGeometry("aid", 3)],
    goddess: [goddessGeometry()],
  } satisfies Record<CampKind, T.BufferGeometry[]>
}

// Share the collapsed cloth and light debris; coaches bend individually.
function buckle(source: T.BufferGeometry) {
  const shape = source.clone()
  const { position } = shape.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const bend = Math.sin(x * 5 + z * 3.3) + 0.6 * Math.sin(7 * z - 3 * y)
    const fold = 0.16
    position.setXYZ(
      i,
      x + fold * y * Math.sin(4 * z + y),
      y * (0.78 + 0.3 * bend),
      z + fold * y * Math.cos(5 * x + y),
    )
  }
  shape.computeVertexNormals()
  shape.computeBoundingBox()
  shape.computeBoundingSphere()
  return shape
}

// Soft contact at the base of the props, including outside the 42 m shadow map.
function contactShades(props: Prop[]) {
  const plane = new T.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2)
  const { position } = plane.attributes
  const colors = new T.BufferAttribute(new Float32Array(position.count * 4), 4)
  for (let i = 0; i < position.count; i++) {
    const edge = Math.max(Math.abs(position.getX(i)), Math.abs(position.getZ(i)))
    colors.setXYZW(i, 1, 1, 1, edge === 0.5 ? 0 : edge ? 0.42 : 0.65)
  }
  plane.setAttribute("color", colors)
  const material = new T.MeshBasicMaterial({
    color: 0x161722,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  })
  const shade = new T.InstancedMesh(plane, material, props.length)
  const pose = new T.Object3D()
  const indices: number[] = []
  shade.count = 0
  shade.raycast = () => {}
  for (const [i, { kind, x, z, angle = 0 }] of props.entries()) {
    if (
      kind === "crate" ||
      kind === "cone" ||
      kind === "leaflets" ||
      kind === "flag" ||
      kind === "banner" ||
      kind === "aid"
    )
      continue
    const [width, depth] = campSize[kind]
    pose.position.set(x, onStreet(x, z) ? 0.019 : 0.003, z)
    pose.rotation.y = angle
    pose.scale.set(width * 1.45, 1, depth * 1.6)
    pose.updateMatrix()
    indices[i] = shade.count
    shade.setMatrixAt(shade.count++, pose.matrix)
  }
  const original = shade.instanceMatrix.array.slice()
  return {
    shade,
    move(index: number, bus: Prop) {
      if (!isBus(bus.kind)) return
      const [length, width] = campSize[bus.kind]
      pose.position.set(bus.x, onStreet(bus.x, bus.z) ? 0.019 : 0.003, bus.z)
      pose.rotation.y = bus.angle ?? 0
      pose.scale.set(length * 1.45, 1, width * 1.6)
      pose.updateMatrix()
      shade.setMatrixAt(indices[index], pose.matrix)
      shade.instanceMatrix.needsUpdate = true
      shade.boundingSphere = null
    },
    reset() {
      shade.instanceMatrix.array.set(original)
      shade.instanceMatrix.needsUpdate = true
      shade.boundingSphere = null
    },
  }
}

type Item = {
  id: number
  kind: CampKind
  rest: T.Matrix4
  model: number
  bent: number
}

export function createCamp(props: Prop[], map?: T.Texture) {
  const shapes = models()
  const geometry = Object.values(shapes).flat()
  const wrecks = new Map<T.BufferGeometry, T.BufferGeometry>()
  for (const kind of [
    "tent",
    "orange",
    "ridge",
    "canopy",
    "awning",
    "provisions",
    "bamboo",
    "fallenBike",
  ] as const) {
    for (const source of shapes[kind]) {
      const bent = buckle(source)
      geometry.push(bent)
      wrecks.set(source, bent)
    }
  }
  const wind = new T.Uniform(0)
  const material = campMaterial(map, wind)
  const mesh = new T.BatchedMesh(
    props.length,
    geometry.reduce((n, g) => n + g.attributes.position.count, 0),
    0,
    material,
  )
  mesh.name = "Square and street props"
  mesh.frustumCulled = mesh.sortObjects = false
  mesh.castShadow = mesh.receiveShadow = true
  for (const g of geometry) mesh.addGeometry(g)
  const items: Item[] = []
  const indices: number[] = []
  const bounds = geometry.map((_, id) => {
    const box = new T.Box3()
    mesh.getBoundingBoxAt(id, box)
    return box.expandByScalar(0.25)
  })
  const tall: { id: number; bounds: T.Box3; inverse: T.Matrix4; rest: T.Matrix4 }[] = []
  const count = new Map<CampKind, number>()
  props.forEach(({ kind, x, z, angle = 0 }, index) => {
    if (kind === "crate" || kind === "cone") return
    const n = count.get(kind) ?? 0
    count.set(kind, n + 1)
    const options = shapes[kind]
    const shape = options[n % options.length]
    const model = geometry.indexOf(shape)
    const bent = geometry.indexOf(wrecks.get(shape) ?? shape)
    const id = mesh.addInstance(model)
    const rest = new T.Matrix4()
      .makeRotationY(angle)
      .setPosition(x, onStreet(x, z) ? 0.023 : 0.005, z)
    const item = { kind, id, model, bent, rest }
    items[index] = item
    indices[id] = index
    if (bounds[model].max.y > 2)
      tall.push({ id, bounds: bounds[model], inverse: rest.clone().invert(), rest })
    mesh.setColorAt(id, new T.Color().setScalar(0.96 + 0.13 * Math.sin(index * 3.7)))
  })
  const shadows = contactShades(props)
  const coaches = new T.Group()
  const struck = new Map<number, ReturnType<typeof damagedBus>>()
  function reset() {
    wind.value = 0
    shadows.reset()
    for (const { panel } of struck.values()) panel.geometry.dispose()
    coaches.clear()
    struck.clear()
    for (const item of tall) item.inverse.copy(item.rest).invert()
    items.forEach(({ id, model, rest }) => {
      mesh.setGeometryIdAt(id, model)
      mesh.setMatrixAt(id, rest)
      mesh.setVisibleAt(id, true)
    })
  }
  reset()
  const pose = new T.Matrix4()
  const turn = new T.Matrix4()
  const squash = new T.Matrix4()
  function updateBus(index: number, prop: Prop, time: number) {
    const { id, model } = items[index]
    const { x, z, angle = 0, dent } = prop
    if (!dent) return
    let bus = struck.get(id)
    if (!bus) {
      bus = damagedBus(geometry[model], index)
      struck.set(id, bus)
      coaches.add(bus.panel)
      mesh.setVisibleAt(id, false)
    }
    const { panel } = bus
    if (panel.position.x !== x || panel.position.z !== z || panel.rotation.y !== angle) {
      shadows.move(index, prop)
    }
    const spring = time >= 0.8 ? 0 : Math.sin(time * 18) * Math.exp(-time * 5.4) * dent.depth
    const roll = -spring * dent.nz * 0.085
    const pitch = -spring * dent.nx * 0.017
    panel.rotation.set(roll, angle, pitch, "YXZ")
    panel.position.set(
      x,
      (onStreet(x, z) ? 0.023 : 0.005) + 1.23 * Math.abs(roll) + 5 * Math.abs(pitch),
      z,
    )
    bus.dent(dent, T.MathUtils.smoothstep(time, 0, 0.24))
  }
  function press(index: number, heading: number, time: number) {
    const { id, kind, rest, model, bent } = items[index]
    const { angle = 0, x, z } = props[index]
    const s = Math.sin(heading)
    const c = Math.cos(heading)
    const statue = kind === "goddess"
    const t = Math.min(1, time / (statue ? 0.9 : 0.36))
    const f = T.MathUtils.smoothstep(t, 0, 1)
    let lift = 0
    let slide = 0
    if (kind === "leaflets") {
      // Let paper flutter away from the tracks without flattening its printed layers.
      lift = 0.21 * Math.sin(Math.PI * f)
      slide = 1.15 * f
      pose.makeRotationY(angle + 0.63 * f)
    } else if (bent !== model) {
      // Canvas follows the poles: bow in the direction of the hull first,
      // then let the crown give way and the fabric gather around the feet.
      const shelter =
        kind === "tent" ||
        kind === "orange" ||
        kind === "ridge" ||
        kind === "awning" ||
        kind === "canopy"
      const fold = shelter ? T.MathUtils.smoothstep(t, 0.18, 0.93) : f
      const spread = 1 + (shelter ? 0.12 : 0.18) * fold
      const push = shelter ? 0.74 * Math.sin(f * 2.42) : 0.52 * f
      pose.makeScale(spread, 1 - 0.94 * fold, spread)
      pose.elements[4] = s * push
      pose.elements[6] = -c * push
      pose.multiply(turn.makeRotationY(angle))
      if (f > 0.78 && mesh.getGeometryIdAt(id) !== bent) mesh.setGeometryIdAt(id, bent)
      slide = 0.2 * f
    } else {
      // Hinged objects fall broadside, the statue falls in the direction of travel.
      const yaw = statue ? -heading : angle
      const side = statue || Math.cos(heading + angle) >= 0 ? -1 : 1
      pose.makeRotationY(yaw).multiply(turn.makeRotationX((side * f * Math.PI) / 2))
      if (statue) pose.multiply(turn.makeRotationY(heading))
      const pressure = T.MathUtils.smoothstep(t, 0.55, 1)
      pose.premultiply(squash.makeScale(1, 1 - pressure * (statue ? 0.89 : 0.76), 1))
      const m = pose.elements
      const vertices = geometry[model].attributes.position
      for (let i = 0; i < vertices.count; i++) {
        lift = Math.max(
          lift,
          -m[1] * vertices.getX(i) - m[5] * vertices.getY(i) - m[9] * vertices.getZ(i),
        )
      }
      slide = 0.32 * f
    }
    pose.setPosition(x + s * slide, rest.elements[13] + lift, z - c * slide)
    mesh.setMatrixAt(id, pose)
  }
  // Test the line of sight in model space: a bus may be diagonal and flagcloth
  // extends to only one side of its pole.
  const sight = new T.Ray()
  const local = new T.Ray()
  const point = new T.Vector3()
  function cutaway(car: Position, camera: T.Camera, props: Prop[]) {
    sight.origin.set(car.x, 1.4, car.z)
    sight.direction.subVectors(camera.position, sight.origin)
    const length2 = sight.direction.lengthSq()
    sight.direction.normalize()
    for (const { id, bounds, inverse } of tall) {
      const bus = struck.get(id)?.panel
      if (bus) {
        bus.updateMatrix()
        inverse.copy(bus.matrix).invert()
      }
      const blocked =
        (bus || !props[indices[id]].crushed) &&
        local.copy(sight).applyMatrix4(inverse).intersectBox(bounds, point) &&
        point.distanceToSquared(local.origin) < length2
      if (bus) bus.visible = !blocked
      else mesh.setVisibleAt(id, !blocked)
    }
  }
  return { mesh, shade: shadows.shade, coaches, reset, press, updateBus, indices, cutaway, wind }
}
