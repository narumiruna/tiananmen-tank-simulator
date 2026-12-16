import * as T from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { weather } from "../vehicle"
import type { Design, Face } from "./design"
import { createLivery } from "./livery"

export async function createPreview(canvas: HTMLCanvasElement) {
  const base = import.meta.env.BASE_URL
  const [{ scene: model }, patina] = await Promise.all([
    new GLTFLoader().loadAsync(`${base}models/kestrel.glb`),
    new T.TextureLoader().loadAsync(`${base}textures/patina.webp`),
  ])
  weather(model, patina)
  const livery = createLivery(model, patina)
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xfff5e6, 2.2)
  key.position.set(-4, 8, 4)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.normalBias = 0.025
  const rim = new T.DirectionalLight(0xb3deff, 2)
  rim.position.set(4, 4, -4)
  const ground = new T.Mesh(new T.PlaneGeometry(20, 20), new T.ShadowMaterial({ opacity: 0.46 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(model, key, rim, new T.HemisphereLight(0xe1f2ff, 0xc1bdb9, 1.9), ground)
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 100)
  const orbit = new OrbitControls(camera, canvas)
  orbit.enablePan = false
  orbit.minDistance = 4.8
  orbit.maxPolarAngle = Math.PI * 0.49
  let frame = 0
  let face: Face = "left"
  function render() {
    if (frame || !canvas.clientWidth) return
    frame = requestAnimationFrame(() => {
      frame = 0
      renderer.render(scene, camera)
    })
  }
  function orient(next: Face) {
    face = next
    const top = face === "top"
    orbit.target.set(0, 1.35, top ? 1.1 : -0.45)
    const distance = top ? 10.5 : Math.max(9, 14.2 / camera.aspect)
    orbit.maxDistance = distance * 1.7
    const view = top
      ? new T.Vector3(0, 1, 0.14)
      : new T.Vector3(face === "left" ? -1 : 1, 0.36, 0.34)
    camera.position.copy(view.setLength(distance)).add(orbit.target)
    orbit.update()
    render()
  }
  const resize = new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    camera.aspect = canvas.clientWidth / canvas.clientHeight
    camera.updateProjectionMatrix()
    orient(face)
  })
  resize.observe(canvas)
  orbit.addEventListener("change", render)
  canvas.addEventListener("webglcontextrestored", render)
  canvas.onkeydown = (event) => {
    const direction = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key]
    if (!direction) return
    event.preventDefault()
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") orbit.rotateLeft(direction * 0.15)
    else orbit.rotateUp(-direction * 0.15)
    orbit.update()
  }
  return {
    orient,
    zoom(factor: number) {
      camera.position.sub(orbit.target).multiplyScalar(factor).add(orbit.target)
      orbit.update()
    },
    update(design: Design, changed: Face | "all") {
      livery.update(design, changed)
      render()
    },
    dispose() {
      resize.disconnect()
      cancelAnimationFrame(frame)
      orbit.dispose()
      canvas.removeEventListener("webglcontextrestored", render)
      livery.clear()
      scene.traverse((mesh) => {
        if (!(mesh instanceof T.Mesh)) return
        mesh.geometry.dispose()
        mesh.material.dispose()
      })
      key.shadow.dispose()
      patina.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
