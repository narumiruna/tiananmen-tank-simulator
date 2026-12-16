import * as T from "three"
import { context2D } from "./dom"
import { maxSpeed, type Simulation, trackOffset } from "./game"
import { gardenBed, gardenDepth, groundAt } from "./terrain"

// One reusable print per short length of travel, including opposite tracks on pivot turns.
export function trails(scene: T.Scene) {
  const spacing = 0.21
  const lifetime = 9
  // Both tracks at top upgrade speed, including the first frame and a partial print per side.
  const travel = maxSpeed * 1.25 * (lifetime + 0.1)
  const count = 2 * (Math.ceil(travel / spacing) + 1)
  const canvas = document.createElement("canvas")
  canvas.width = 96
  canvas.height = 32
  const ctx = context2D(canvas)
  ctx.fillStyle = "#302c24"
  ctx.fillRect(4, 2, 88, 5)
  ctx.fillRect(9, 8, 78, 18)
  ctx.clearRect(18, 7, 8, 20)
  ctx.clearRect(70, 7, 8, 20)
  for (let i = 0; i < 800; i++) ctx.clearRect(Math.random() * 96, Math.random() * 32, 2, 2)
  const geometry = new T.PlaneGeometry(0.695, 0.215).rotateX(-Math.PI / 2)
  const birth = new T.InstancedBufferAttribute(new Float32Array(count), 1)
  geometry.setAttribute("birth", birth)
  const dirt = new T.InstancedBufferAttribute(new Float32Array(count), 1)
  geometry.setAttribute("dirt", dirt)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { stamp: { value: new T.CanvasTexture(canvas) }, now: { value: 0 } },
    vertexShader: `attribute float birth;
    attribute float dirt;
    varying float mud;
    uniform float now;
    varying vec2 st;
    varying float alpha;
    void main(){
      st=uv;
      mud=dirt;
      alpha=.57*(1.-smoothstep(5.,${lifetime.toFixed(1)},now-birth));
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
    fragmentShader: `uniform sampler2D stamp;
    varying float mud;
    varying vec2 st;
    varying float alpha;
    void main(){
      float coverage=texture2D(stamp,st).a;
      vec3 color=mix(vec3(.16,.13,.09),vec3(.19,.11,.055),mud);
      gl_FragColor=vec4(color,alpha*(coverage+mud*(.36+.29*coverage)));
    }`,
  })
  const mesh = new T.InstancedMesh(geometry, material, count)
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  const stamp = new T.Object3D()
  const last = [0, 0]
  const mud = [0, 0]
  let cursor = 0
  return {
    mud,
    reset() {
      mesh.count = cursor = 0
      mud.fill(0)
      last.fill(0)
    },
    update(car: Simulation, time: number) {
      for (const [i, delta] of [car.left - last[0], car.right - last[1]].entries()) {
        const offset = (i === 0 ? -1 : 1) * trackOffset
        const c = Math.cos(car.heading)
        const s = Math.sin(car.heading)
        for (let d = Math.abs(delta) - spacing; d >= 0; d -= spacing) {
          const rear = (2.2 + d) * Math.sign(delta)
          const x = car.x + offset * c - rear * s
          const z = car.z + offset * s + rear * c
          const ground = groundAt(x, z, 0.105)
          const inRut = gardenDepth(x, z) >= gardenBed.edge
          // Sample the pad leaving the ground, not the center already over the next surface.
          mud[i] = inRut ? 1 : Math.max(0, mud[i] - spacing / 4)
          stamp.position.set(x, ground.height + (inRut ? -0.043 : 0.012), z)
          stamp.rotation.set(ground.tilt, -car.heading, 0, "XYZ")
          stamp.updateMatrix()
          mesh.setMatrixAt(cursor, stamp.matrix)
          birth.setX(cursor, time)
          dirt.setX(cursor, mud[i])
          dirt.addUpdateRange(cursor, 1)
          dirt.needsUpdate = true
          mesh.instanceMatrix.addUpdateRange(cursor * 16, 16)
          birth.addUpdateRange(cursor, 1)
          mesh.instanceMatrix.needsUpdate = true
          birth.needsUpdate = true
          cursor = (cursor + 1) % count
          mesh.count = Math.min(count, mesh.count + 1)
          last[i] += spacing * Math.sign(delta)
        }
      }
      material.uniforms.now.value = time
    },
  }
}
