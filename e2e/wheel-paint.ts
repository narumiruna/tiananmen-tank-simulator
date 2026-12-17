import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { context2D } from "../src/dom"
import { Simulation } from "../src/game"
import { createDesign } from "../src/itasha/design"
import { createLivery } from "../src/itasha/livery"
import { createVehicle } from "../src/vehicle"

// Render the gameplay batches from a fixed side view so a half-turn and a
// change in mud can be checked independently of the driving camera and terrain.
export async function wheelSamples() {
  const { scene: model } = await new GLTFLoader().loadAsync("/models/kestrel.glb")
  const texture = await new T.TextureLoader().loadAsync("/textures/patina.webp")
  const update = createVehicle(model, texture)
  const livery = createLivery(model)
  const design = createDesign()
  const ctx = context2D(design.panels.wheelL2.paint)
  ctx.fillStyle = "#ff00ff"
  ctx.fillRect(80, 32, 45, 32)
  livery.update(design)
  const car = new Simulation()
  car.heading = car.azimuth = 0
  const camera = new T.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10)
  camera.position.set(-4, 0.57, car.z + 0.46)
  camera.lookAt(0, 0.57, car.z + 0.46)
  const scene = new T.Scene()
  scene.add(model, new T.AmbientLight(0xffffff, 3))
  const renderer = new T.WebGLRenderer()
  renderer.setSize(128, 128)
  function sample(mud: number, rotation: number) {
    car.left = rotation * 0.454
    update(car, 0, 0, [mud, 0])
    renderer.render(scene, camera)
    const gl = renderer.getContext()
    const pixels = new Uint8Array(128 * 128 * 4)
    gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let count = 0
    let x = 0
    let brightness = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = pixels.subarray(i, i + 3)
      if (Math.min(r, b) <= g + 28) continue
      count++
      x += (i / 4) % 128
      brightness += r + b
    }
    return {
      count,
      x: x / count,
      brightness: brightness / count,
      calls: renderer.info.render.calls,
    }
  }
  try {
    return [sample(0, 0), sample(1, 0), sample(0, Math.PI), sample(0, 0)]
  } finally {
    livery.clear()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
