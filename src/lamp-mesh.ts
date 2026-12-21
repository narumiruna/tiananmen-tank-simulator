import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { lampBaseRadius, lamps, type Simulation } from "./game"
import { tint } from "./tint"

function ring(count: number, radius: number, y: number, offset = 0) {
  return Array.from({ length: count }, (_, i) => {
    const angle = offset + (i * 2 * Math.PI) / count
    return { x: Math.sin(angle) * radius, y, z: Math.cos(angle) * radius, angle, radius }
  })
}

// The square's lotus lamps and Chang'an Avenue's cotton-boll lamps share the
// lower eight globes and the crown. Only the avenue has a four-globe middle tier.
const globeRadius = 0.34
const globes = [...ring(8, 1.38, 11.76), { x: 0, y: 13.2, z: 0, angle: 0, radius: 0 }]
const middle = ring(4, 0.8, 12.48, Math.PI / 8)
const avenue = lamps.flatMap(({ z }, i) => (z === -75.3 ? [i] : []))

function lampGeometry(middleOnly = false) {
  const parts: T.BufferGeometry[] = []
  const bronze = 0x544638
  const brass = 0x9c7d46
  function post(
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    color: number,
    sides = 12,
  ) {
    const cylinder = new T.CylinderGeometry(radius, radius, height, sides)
    parts.push(tint(cylinder.translate(x, y, z), color))
  }
  if (!middleOnly) {
    // Fit the square pedestal within the round collision footprint and pivot.
    const width = Math.SQRT2 * lampBaseRadius
    parts.push(tint(new T.BoxGeometry(width, 1.44, width).translate(0, 0.88, 0), 0xc7baa6))
    for (const [height, radius, length, color] of [
      [0.1, lampBaseRadius, 0.2, 0xc7baa6],
      [6.18, 0.124, 10.08, bronze],
      [1.62, 0.4, 0.15, brass],
      [2, 0.21, 0.11, brass],
      [9.46, 0.21, 0.23, brass],
      [10.8, 0.27, 0.52, bronze],
      [11.85, 0.13, 1.92, brass],
    ])
      post(0, height, 0, radius, length, color)
  }
  for (const { x, y, z, angle, radius } of middleOnly ? middle : globes) {
    if (radius) {
      const armY = y - 0.82
      const drop = radius * Math.tan(0.6)
      const arm = new T.BoxGeometry(0.079, 0.113, radius).rotateY(angle)
      const strut = new T.BoxGeometry(0.063, 0.075, Math.hypot(radius, drop))
        .rotateX(-0.6)
        .rotateY(angle)
      parts.push(tint(arm.translate(x / 2, armY, z / 2), bronze))
      parts.push(tint(strut.translate(x / 2, armY - drop / 2, z / 2), brass))
      post(x, armY + 0.24, z, 0.061, 0.55, bronze, 8)
    }
    post(x, y - 0.32, z, 0.232, 0.19, brass, 8)
    const globe = new T.SphereGeometry(globeRadius, 10, 6)
    parts.push(tint(globe.translate(x, y, z), 0x988f82))
  }
  return mergeGeometries(parts)
}

// Batch the glowing glass, haze and pavement spill additively. The physical
// lamp stays pickable even when the power is out; the light never intercepts a shot.
export function lightBatch(count: number) {
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    // Match the depth bias on the road markings so the spill also reaches asphalt.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `
      varying vec2 p;
      varying float radius, fade;
      void main() {
        p = position.xy;
        radius = instanceMatrix[0].x;
        vec4 center = instanceMatrix[3];
        vec4 view = modelViewMatrix * center;
        fade = exp(-.000023 * dot(view.xyz, view.xyz));
        if (center.y < 1.) {
          view = modelViewMatrix * (center + radius * vec4(p.x, 0., -p.y, 0.));
        } else {
          view.xy += p * radius;
          view.z += .39;
        }
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying float radius, fade;
      void main() {
        float r2 = dot(p, p);
        float falloff = max(0., 1. - r2);
        float soft = falloff * falloff * falloff;
        vec3 amber = vec3(1., .31, .064);
        float strength;
        if (radius > 10.) {
          strength = .16 * soft;
        } else if (radius > 4.) {
          strength = .12 * soft;
        } else {
          float bulb = 1. - smoothstep(.018, .037, r2);
          amber = mix(amber, vec3(1., .69, .32), bulb);
          strength = bulb + .12 * soft;
        }
        gl_FragColor = vec4(amber, strength * fade);
        #include <colorspace_fragment>
      }`,
  })
  const light = new T.InstancedMesh(new T.PlaneGeometry(2, 2), material, count)
  light.raycast = () => {}
  return light
}

function lampLight(scenery: T.Group) {
  // The shader's bright core fades at about 17% of the billboard radius.
  const glowRadius = globeRadius / 0.17
  const stride = globes.length + 2
  const light = lightBatch(lamps.length * stride)
  light.name = "Plaza lamp light"
  const extra = lightBatch(avenue.length * middle.length)
  extra.name = "Avenue middle tier light"
  scenery.add(light, extra)
  const matrix = new T.Matrix4()
  function power(index: number, on: boolean) {
    const { x, z } = lamps[index]
    function place(dx: number, y: number, dz: number, radius: number) {
      const scale = on ? radius : 0
      return matrix.makeScale(scale, scale, scale).setPosition(x + dx, y, z + dz)
    }
    let instance = index * stride
    light.setMatrixAt(instance++, place(0, 0.034, 0, 16))
    light.setMatrixAt(instance++, place(0, 12, 0, 7))
    for (const bulb of globes)
      light.setMatrixAt(instance++, place(bulb.x, bulb.y, bulb.z, glowRadius))
    light.instanceMatrix.needsUpdate = true
    const slot = avenue.indexOf(index)
    if (slot < 0) return
    instance = slot * middle.length
    for (const bulb of middle)
      extra.setMatrixAt(instance++, place(bulb.x, bulb.y, bulb.z, glowRadius))
    extra.instanceMatrix.needsUpdate = true
  }
  return power
}

export function createLampMeshes(scenery: T.Group, car: Simulation) {
  const material = new T.MeshStandardMaterial({ vertexColors: true })
  const mesh = new T.InstancedMesh(lampGeometry(), material, lamps.length)
  const tier = new T.InstancedMesh(lampGeometry(true), material, avenue.length)
  mesh.castShadow = mesh.receiveShadow = true
  tier.castShadow = tier.receiveShadow = true
  // Hits on the extra tier must identify the same lamp as hits on its pole.
  const raycast = tier.raycast.bind(tier)
  tier.raycast = (ray, hits) => {
    const start = hits.length
    raycast(ray, hits)
    for (let i = start; i < hits.length; i++) {
      const hit = hits[i]
      hit.object = mesh
      if (hit.instanceId !== undefined) hit.instanceId = avenue[hit.instanceId]
    }
  }
  scenery.add(mesh, tier)
  const power = lampLight(scenery)
  const ages = new Float32Array(lamps.length)
  const axis = new T.Vector3()
  const pose = new T.Matrix4()
  const crush = new T.Matrix4()
  function setPose(index: number) {
    mesh.setMatrixAt(index, pose)
    const slot = avenue.indexOf(index)
    if (slot < 0) return
    tier.setMatrixAt(slot, pose)
    tier.instanceMatrix.needsUpdate = true
    tier.boundingSphere = null
  }
  function reset() {
    ages.fill(0)
    lamps.forEach(({ x, z }, i) => {
      pose.makeTranslation(x, 0, z)
      setPose(i)
      power(i, i % 7 !== 0 && i % 7 !== 3)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.boundingSphere = null
  }
  reset()
  return {
    mesh,
    reset,
    update(dt: number, reduced: boolean) {
      let changed = false
      for (const [i, angle] of car.brokenLamps) {
        if (ages[i] === 1) continue
        if (ages[i] === 0) power(i, false)
        ages[i] = reduced ? 1 : Math.min(1, ages[i] + dt / 0.65)
        const { x, z } = lamps[i]
        // Pivot on the base until the outer globes touch down, then flatten the wreck.
        const fall = Math.min(1, ages[i] / 0.9) ** 1.5 * (Math.PI / 2 - 0.105)
        axis.set(Math.cos(angle), 0, -Math.sin(angle))
        pose.makeRotationAxis(axis, fall).setPosition(x, lampBaseRadius * Math.sin(fall), z)
        const height = 1 - 0.8 * T.MathUtils.smoothstep(ages[i], 0.9, 1)
        pose.premultiply(crush.makeScale(1, height, 1))
        setPose(i)
        changed = true
      }
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.boundingSphere = null
      }
      return changed
    },
  }
}
