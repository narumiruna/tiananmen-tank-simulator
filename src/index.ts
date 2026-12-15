import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { get } from "./dom"
import { monumentZ, Simulation } from "./game"
import { instruments } from "./hud"
import { controls } from "./input"
import { createProps } from "./props"
import { createPulse } from "./pulse"
import { Engine } from "./sound"
import { createVehicle } from "./vehicle"
import { createWorld } from "./world"

const notice = get<HTMLElement>("#notice")
async function play() {
  const canvas = get<HTMLCanvasElement>("#stage")
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(47, 1, 0.15, 470)
  const car = new Simulation()
  const sound = new Engine()
  const [world, model] = await Promise.all([
    createWorld(scene),
    new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/kestrel.glb`),
  ])
  const vehicle = createVehicle(model.scene, world.patina)
  scene.add(model.scene)
  const props = createProps(scene, car, world.wood)
  const pulse = createPulse(scene)
  const hud = instruments()
  const reduced = matchMedia("(prefers-reduced-motion: reduce)")
  let time = 0
  let last = 0
  let pitch = 0
  let dirty = true
  let settleUntil = 0
  let lastAzimuth = Number.NaN
  let lastTilt = 0
  const input = controls(canvas, car, sound, () => {
    props.reset()
    pulse.reset()
    world.resetWalkers()
    time = last = pitch = settleUntil = 0
    dirty = true
  })
  const view = input.view
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.fov = Math.min(69, 47 + Math.max(0, 1.28 - camera.aspect) * 28)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(2, devicePixelRatio, 1920 / innerWidth, 1600 / innerHeight))
    renderer.setSize(innerWidth, innerHeight, false)
    dirty = true
  }
  resize()
  window.addEventListener("resize", resize)
  function follow(dt: number) {
    if (view.initial && (car.speed || car.turnRate)) {
      view.orbit = T.MathUtils.damp(view.orbit, 0, 2.3, dt)
      if (Math.abs(view.orbit) < 0.002) {
        view.orbit = 0
        view.initial = false
      }
    }
    const angle = view.aiming ? car.azimuth : car.heading + view.orbit
    const tilt = (view.high ? 0.76 : 0.073) + view.height
    const distance = (view.high ? 19 : 13.85) * view.zoom * Math.max(1, 0.62 / camera.aspect)
    const offset = (view.high ? 0.09 : 0.164) * Math.min(1, view.zoom)
    // Lift the camera over the vehicle instead of backing through a building.
    const dx = -Math.sin(angle)
    const dz = Math.cos(angle)
    const sideRoom = (87 - car.x * Math.sign(dx)) / Math.abs(dx)
    const endRoom = dz > 0 ? (137 - car.z) / dz : (-91 - car.z) / dz
    const across = Math.abs(car.x * dz - (car.z - monumentZ) * dx)
    const behind = -car.x * dx + (monumentZ - car.z) * dz
    const free =
      behind > 0 && across < 12 ? Math.max(4, behind - 8 + across * across * 0.19) : Infinity
    const lift = Math.max(
      tilt + offset,
      Math.acos(Math.min(1, free / distance, sideRoom / distance, endRoom / distance)),
    )
    const radius = distance * Math.cos(lift)
    camera.position.set(
      car.x - radius * Math.sin(angle),
      1.05 + distance * Math.sin(lift),
      car.z + radius * Math.cos(angle),
    )
    camera.rotation.set(offset - lift, -angle, 0, "YXZ")
    hud(car, angle)
  }
  function crush(index: number) {
    props.crush(index, !reduced.matches)
    sound.impact(car.props[index].kind === "crate")
    pitch = 0.026
    settleUntil = time + 1.15
  }
  renderer.setAnimationLoop((now) => {
    const paused = input.paused()
    if (paused && !dirty) {
      last = 0
      return
    }
    const dt = last && !paused ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    const before = car.speed
    const heading = car.heading
    car.step(input.drive(dt), dt, crush)
    time += dt
    const acceleration = dt ? (car.speed - before) / dt : 0
    pitch = T.MathUtils.damp(pitch, T.MathUtils.clamp(-acceleration * 0.0017, -0.02, 0.02), 9, dt)
    follow(dt)
    const tilt = view.aiming ? T.MathUtils.clamp(-view.height * 0.35, -0.08, 0.055) : 0
    const origin = vehicle(car, reduced.matches ? 0 : pitch, tilt)
    if (input.takeShot() && pulse.ready(time)) {
      const hit = props.pick(camera, world.scenery)
      if (hit && car.breakProp(hit.index)) {
        sound.impact(car.props[hit.index].kind === "crate")
        props.crush(hit.index, false)
        settleUntil = time + 1.15
      }
      sound.burst(!!hit)
      if (!reduced.matches) world.react(time)
      pulse.start(time, origin, hit)
    }
    const kick = pulse.update(time, reduced.matches)
    if (kick) {
      camera.translateZ(kick * 0.65)
      camera.rotateX(kick * 0.016)
    }
    props.update(dt, time)
    world.update(car, camera, reduced.matches ? 0 : time)
    if (!paused) sound.update(Math.abs(car.speed) + Math.abs(car.turnRate) * 2)
    renderer.shadowMap.needsUpdate =
      dirty ||
      !!before ||
      !!car.speed ||
      heading !== car.heading ||
      lastAzimuth !== car.azimuth ||
      lastTilt !== tilt ||
      Math.abs(pitch) > 0.0001 ||
      time < settleUntil
    lastAzimuth = car.azimuth
    lastTilt = tilt
    dirty = false
    renderer.render(scene, camera)
  })
  notice.textContent = ""
  canvas.addEventListener("webglcontextlost", () => {
    notice.textContent = "畫面中斷，正在等待顯示裝置恢復…"
  })
  canvas.addEventListener("webglcontextrestored", () => {
    notice.textContent = ""
    dirty = true
  })
}

play().catch((error) => {
  console.error(error)
  notice.textContent = "無法載入廣場。請確認瀏覽器支援 WebGL 2，再重新整理。"
})
