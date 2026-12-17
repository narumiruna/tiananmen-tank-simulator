import * as T from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { bookCooldown, releaseTime } from "./book"
import { tint } from "./tint"

function block(
  color: number,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  pitch = 0,
  roll = 0,
) {
  const box = new T.BoxGeometry(width, height, depth)
  return tint(box.rotateX(pitch).rotateZ(roll).translate(x, y, z), color)
}

function disk(color: number, y: number, z: number, radius: number, height: number) {
  return tint(new T.CylinderGeometry(radius, radius, height, 32).translate(0, y, z), color)
}

function capStar() {
  const star = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5
    const radius = i % 2 ? 0.033 : 0.078
    const x = Math.sin(angle) * radius
    const y = Math.cos(angle) * radius
    if (i) star.lineTo(x, y)
    else star.moveTo(x, y)
  }
  star.closePath()
  const badge = new T.Mesh(
    new T.ShapeGeometry(star),
    new T.MeshBasicMaterial({ color: 0xed3225, side: T.DoubleSide }),
  )
  badge.position.set(0, 0.278, -0.327)
  badge.rotation.y = Math.PI
  return badge
}

// A screen-space ribbon stays legible from both the chase and overhead cameras.
function redTrail(head: T.Vector3) {
  const uniforms = {
    head: { value: head },
    origin: { value: new T.Vector3() },
    target: { value: new T.Vector3() },
    height: { value: 0 },
    progress: { value: 0 },
    size: { value: new T.Vector2() },
  }
  // The extra quad (z = 1) draws the glow and thin ring at the book.
  const geometry = mergeGeometries([
    new T.PlaneGeometry(2, 1, 1, 19),
    new T.PlaneGeometry(2, 2).translate(0, 0, 1),
  ])
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `uniform vec3 head, origin, target;
    uniform float height, progress;
    uniform vec2 size;
    varying vec3 shape;
    void main() {
      mat4 project = projectionMatrix * modelViewMatrix;
      if (position.z > 0.) {
        shape = position;
        gl_Position = project * vec4(head, 1.);
        gl_Position.xy += position.xy * 32. * gl_Position.w / size;
        return;
      }
      float t = mix(max(0., progress - .32), progress, uv.y);
      vec3 p = mix(origin, target, t);
      p.y += 4. * height * t * (1. - t);
      vec3 tangent = target - origin;
      tangent.y += 4. * height * (1. - 2. * t);
      vec4 clip = project * vec4(p, 1.);
      vec4 delta = project * vec4(tangent, 0.);
      vec2 direction = (delta.xy * clip.w - clip.xy * delta.w) * size;
      vec2 normal = vec2(-direction.y, direction.x) / max(length(direction), .00001);
      gl_Position = clip;
      gl_Position.xy += normal * position.x * uv.y * 8. * clip.w / size;
      shape = vec3(position.x, uv.y, 0.);
    }`,
    fragmentShader: `varying vec3 shape;
    void main() {
      if (shape.z > 0.) {
        float radius = length(shape.xy) * 16.;
        float ring = 1. - smoothstep(.15, 1.15, abs(radius - 11.));
        vec4 glow = vec4(1., .86, .41, .47 * pow(max(0., 1. - radius / 16.), 3.));
        gl_FragColor = mix(glow, vec4(.55, .10, .10, 1.), ring);
      } else {
        float core = 1. - smoothstep(.25, .5, abs(shape.x));
        vec4 red = vec4(.63, .07, .12, .78);
        gl_FragColor = mix(red, vec4(1., .73, .49, 1.), core);
        gl_FragColor.a *= shape.y;
      }
    }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = "BookTrail"
  mesh.frustumCulled = false
  mesh.onBeforeRender = (renderer) => renderer.getSize(uniforms.size.value)
  return { mesh, uniforms }
}

export function createBookCrew(scene: T.Scene, turret: T.Object3D, cover: T.Texture) {
  const cloth = 0x596937
  const skin = 0xe3aa77
  const ink = 0x332f25
  const material = new T.MeshStandardMaterial({ roughness: 0.83, vertexColors: true })
  // Bake the rigid parts of each joint into one draw.
  function solid(parent: T.Object3D, name: string, ...parts: T.BufferGeometry[]) {
    const mesh = new T.Mesh(parts.length === 1 ? parts[0] : mergeGeometries(parts), material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  const hatch = solid(
    turret,
    "Hatch",
    disk(0x273527, 0, 0, 0.535, 0.1),
    disk(0x101716, 0.056, 0, 0.46, 0.014),
  )
  hatch.position.set(0.55, 1.37, 0.12)
  const hinge = solid(
    hatch,
    "HatchLid",
    disk(0x485838, 0.018, -0.46, 0.49, 0.083),
    disk(0x222d28, -0.033, -0.46, 0.416, 0.022),
    block(0x282e21, 0, 0.11, -0.58, 0.25, 0.086, 0.065),
  )
  hinge.position.set(0, 0.055, 0.46)

  const uniform = [
    block(cloth, 0, 0.29, 0, 0.57, 0.57, 0.4),
    block(0x344832, 0, 0.1, 0, 0.586, 0.08, 0.413),
    block(0x5e6d3d, 0, 0.53, 0, 0.63, 0.19, 0.38),
    block(0x945439, 0.278, 0.37, 0.03, 0.07, 0.46, 0.115, 0.23),
    block(cloth, -0.345, 0.34, -0.105, 0.165, 0.5, 0.185, 0.37),
    block(skin, -0.321, 0.135, -0.267, 0.164, 0.164, 0.187),
  ]
  const face = [
    block(skin, 0, 0, 0, 0.426, 0.43, 0.397),
    block(ink, 0, 0.119, 0.064, 0.46, 0.254, 0.339),
    block(0xb07450, 0, -0.002, -0.212, 0.071, 0.073, 0.061),
    block(ink, 0, -0.104, -0.204, 0.14, 0.021, 0.015),
    disk(0x354529, 0.196, 0, 0.318, 0.11),
    disk(cloth, 0.289, 0.01, 0.331, 0.15),
    block(0x2e3c20, 0, 0.157, -0.21, 0.46, 0.052, 0.319, -0.12),
  ]
  for (let i = 0; i < 3; i++) {
    uniform.push(block(0xe0bd65, 0, 0.51 - 0.116 * i, -0.211, 0.033, 0.033, 0.038))
  }
  for (const s of [-1, 1]) {
    uniform.push(
      block(0xa72c1f, 0.115 * s, 0.56, -0.207, 0.113, 0.067, 0.034, 0, 0.24 * s),
      block(0x46542b, s * 0.167, 0.35, -0.205, 0.169, 0.125, 0.035),
      block(0x728046, 0.25 * s, 0.63, 0.01, 0.17, 0.054, 0.28),
    )
    face.push(
      block(ink, 0.111 * s, 0.04, -0.202, 0.094, 0.049, 0.023, 0, s * 0.1),
      block(skin, 0.216 * s, 0, 0.032, 0.064, 0.119, 0.096),
    )
  }
  const crew = solid(hatch, "Soldier", ...uniform)
  const head = solid(crew, "Head", ...face)
  head.position.set(0, 0.861, -0.019)
  head.rotation.y = -0.48
  head.add(capStar())
  const arm = solid(crew, "UpperArm", block(cloth, 0, 0, 0, 0.177, 1, 0.171))
  const forearm = solid(crew, "Forearm", block(0x697943, 0, 0, 0, 0.157, 1, 0.162))
  const hand = solid(crew, "ThrowingHand", block(skin, 0, 0, 0, 0.16, 0.174, 0.16))

  const book = solid(
    scene,
    "Quotations",
    block(0xffebbc, 0, 0, 0, 0.425, 0.562, 0.079),
    block(0xa91520, 0, 0, -0.051, 0.468, 0.605, 0.029),
    block(0xa91520, 0, 0, 0.051, 0.468, 0.605, 0.029),
    disk(0x9b1a23, 0, 0, 0.066, 0.605)
      .scale(2 / 3, 1, 1)
      .translate(-0.219, 0, 0),
  )
  // The shadow map can stop updating while the book is still in flight.
  book.castShadow = false
  cover.colorSpace = T.SRGBColorSpace
  cover.anisotropy = 4
  const jacket = new T.MeshBasicMaterial({ map: cover })
  const panel = new T.PlaneGeometry(0.447, 0.593)
  for (const s of [-1, 1]) {
    const side = new T.Mesh(panel, jacket)
    side.position.set(0.01, 0, s * 0.067)
    side.rotation.y = s < 0 ? Math.PI : 0
    book.add(side)
  }
  const trail = redTrail(book.position)
  scene.add(trail.mesh)

  const up = new T.Vector3(0, 1, 0)
  const direction = new T.Vector3()
  function joint(part: T.Mesh, from: T.Vector3, to: T.Vector3) {
    part.position.lerpVectors(from, to, 0.5)
    part.quaternion.setFromUnitVectors(up, direction.subVectors(to, from).normalize())
    part.scale.y = from.distanceTo(to) + 0.07
  }

  const shoulder = new T.Vector3(0.279, 0.561, 0)
  const elbow = new T.Vector3()
  const wrist = hand.position
  const grip = new T.Vector3(0.005, 0.271, -0.065)
  const point = new T.Vector3()
  const smooth = T.MathUtils.smoothstep

  // The returned world position is reused. Copy it at release before posing the next frame.
  function pose(age: number, reduced: boolean, camera?: T.Camera) {
    const open = smooth(age, 0, 0.163) * (1 - smooth(age, 0.81, 0.99))
    const rise = smooth(age, 0.074, 0.292) * (1 - smooth(age, 0.622, 0.878))
    hinge.rotation.x = 1.933 * open
    crew.visible = rise > 0.012
    crew.position.y = 0.024 - (1 - rise) * 1.435

    const windup = smooth(age, 0.31, releaseTime)
    const sweep = reduced ? windup : smooth(age, 0.404, releaseTime)
    const back = smooth(age, 0.523, 0.79)
    const bend = windup * (1 - back)
    const fold = 1 - smooth(age, 0.174, 0.304) * (1 - smooth(age, 0.617, 0.77))
    wrist
      .set(0.42, 1.22, 0.16)
      .lerp(direction.set(0.469, 0.894, -0.633), sweep)
      .lerp(direction.set(0.33, 0.31, -0.28), back)
    if (!reduced) wrist.y += Math.sin(Math.PI * sweep) * 0.135
    wrist.lerp(direction.set(0.17, 0.33, -0.109), fold)
    elbow
      .set(0.442, 0.758, 0.265)
      .lerp(direction.set(0.448, 0.756, -0.299), sweep)
      .lerp(direction.set(0.322, 0.254, -0.104), back)
      .lerp(direction.set(0.25, 0.283, 0.02), fold)
    arm.visible = forearm.visible = hand.visible = rise > 0.55
    joint(arm, shoulder, elbow)
    joint(forearm, elbow, wrist)
    crew.rotation.x = reduced ? 0 : (0.04 * (1 - windup) - 0.176 * bend) * (1 - back)
    crew.rotation.y = reduced ? 0 : (1 - windup) * 0.14 - 0.17 * bend

    crew.localToWorld(point.addVectors(wrist, grip))
    book.visible = age > 0.207 && age < releaseTime
    book.position.copy(point)
    book.rotation.set(-0.72 * sweep, 2.02, -0.1 + (1 - sweep) * 0.02)
    // Present the title toward the player, then turn the wrist into the throw.
    if (camera && book.visible) {
      book.quaternion.slerp(camera.quaternion, (1 - sweep) * 0.87)
    }
    book.scale.setScalar(1)
    trail.mesh.visible = false
    return point
  }

  function fly(
    point: T.Vector3,
    progress: number,
    reduced: boolean,
    origin: T.Vector3,
    target: T.Vector3,
    height: number,
  ) {
    book.visible = true
    book.position.copy(point)
    const spin = reduced ? 0 : progress
    book.rotation.set(-0.72 + spin * Math.PI * 5, 2.02 + spin * 3.2, -0.1 + progress * 1.1)
    book.scale.setScalar(1 + Math.sin(Math.PI * progress) * 0.38)
    trail.mesh.visible = !reduced
    trail.uniforms.origin.value.copy(origin)
    trail.uniforms.target.value.copy(target)
    trail.uniforms.height.value = height
    trail.uniforms.progress.value = progress
  }

  pose(bookCooldown, false)
  return { pose, fly }
}
