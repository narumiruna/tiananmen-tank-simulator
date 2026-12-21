import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { lampBaseRadius, lamps, type Simulation } from "./game"
import { tint } from "./tint"

const globes = Array.from({ length: 9 }, (_, i) => {
  const angle = (i * Math.PI) / 4
  const radius = i < 8 ? 1.38 : 0
  return {
    x: Math.sin(angle) * radius,
    z: Math.cos(angle) * radius,
    y: i < 8 ? 11.76 : 13.2,
    angle,
  }
})

function lampGeometry() {
  const parts: T.BufferGeometry[] = []
  const bronze = 0x544638
  const brass = 0x9c7d46
  function post(x: number, y: number, z: number, radius: number, height: number, color: number) {
    const cylinder = new T.CylinderGeometry(radius, radius, height, 12)
    parts.push(tint(cylinder.translate(x, y, z), color))
  }
  for (const [height, radius, length, color] of [
    [0.32, lampBaseRadius, 0.64, 0xc7baa6],
    [1, 0.32, 1.2, bronze],
    [6.18, 0.124, 10.08, bronze],
    [1.62, 0.35, 0.15, brass],
    [2, 0.21, 0.11, brass],
    [9.46, 0.21, 0.23, brass],
    [10.8, 0.27, 0.52, bronze],
    [11.85, 0.13, 1.92, brass],
  ])
    post(0, height, 0, radius, length, color)
  for (const { x, y, z, angle } of globes) {
    if (x || z) {
      const arm = new T.BoxGeometry(0.079, 0.113, 1.39).rotateY(angle)
      const strut = new T.BoxGeometry(0.063, 0.075, 1.67).rotateX(-0.6).rotateY(angle)
      parts.push(tint(arm.translate(x / 2, 10.94, z / 2), bronze))
      parts.push(tint(strut.translate(x / 2, 10.51, z / 2), brass))
      post(x, 11.18, z, 0.061, 0.55, bronze)
    }
    post(x, y - 0.32, z, 0.232, 0.19, brass)
    const globe = new T.SphereGeometry(1, 9, 6).scale(0.343, 0.37, 0.343)
    parts.push(tint(globe.translate(x, y, z), 0x988f82))
  }
  return mergeGeometries(parts)
}

// One additive batch for the glowing glass, haze and pavement spill. The physical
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
  const stride = globes.length + 2
  const light = lightBatch(lamps.length * stride)
  light.name = "Plaza lamp light"
  scenery.add(light)
  const matrix = new T.Matrix4()
  function power(index: number, on: boolean) {
    const { x, z } = lamps[index]
    let instance = index * stride
    function place(dx: number, y: number, dz: number, radius: number) {
      const scale = on ? radius : 0
      light.setMatrixAt(
        instance++,
        matrix.makeScale(scale, scale, scale).setPosition(x + dx, y, z + dz),
      )
    }
    place(0, 0.034, 0, 16)
    place(0, 12, 0, 7)
    for (const bulb of globes) place(bulb.x, bulb.y, bulb.z, 2)
    light.instanceMatrix.needsUpdate = true
  }
  return power
}

export function createLampMeshes(scenery: T.Group, car: Simulation) {
  const material = new T.MeshStandardMaterial({ vertexColors: true })
  const mesh = new T.InstancedMesh(lampGeometry(), material, lamps.length)
  mesh.castShadow = mesh.receiveShadow = true
  scenery.add(mesh)
  const power = lampLight(scenery)
  const ages = new Float32Array(lamps.length)
  const axis = new T.Vector3()
  const pose = new T.Matrix4()
  const crush = new T.Matrix4()
  function reset() {
    ages.fill(0)
    lamps.forEach(({ x, z }, i) => {
      mesh.setMatrixAt(i, pose.makeTranslation(x, 0, z))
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
        mesh.setMatrixAt(i, pose)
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
