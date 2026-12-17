import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { context2D } from "../dom"
import { weather } from "../vehicle"
import { blankCanvas, type Design, type Face } from "./design"
import { createLivery } from "./livery"
import type { SurfacePoint } from "./wrap"

// Angle from the left, elevation, zoom, then the orbit target (x, y, z).
const views = {
  full: [-0.54, 0.46, 1, 0, 1.47, -0.64],
  detail: [-0.54, 0.65, 2.13, -1, 2.23, -0.56],
  side: [-0.01, 0.08, 1, 0, 1.6, -1.23],
  top: [0, 1.555, 1, 0, 1.5, -1.04],
}

function lightStudio(scene: T.Scene) {
  const key = new T.DirectionalLight(0xfff9fa, 2.15)
  key.position.set(-4, 9, -3)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -6, right: 6, bottom: -6, top: 6, near: 1, far: 24 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.normalBias = 0.015
  key.shadow.bias = -0.0002
  key.shadow.radius = 3
  const rim = new T.DirectionalLight(0xd9edff, 2.1)
  rim.position.set(2, 3, 4)
  const ground = new T.Mesh(
    new T.PlaneGeometry(40, 40),
    new T.ShadowMaterial({ opacity: 0.34, color: 0x071320 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true

  const ctx = context2D(blankCanvas(256, 256))
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  gradient.addColorStop(0, "#030a10d9")
  gradient.addColorStop(0.74, "#030a1099")
  gradient.addColorStop(1, "#030a1000")
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  const map = new T.CanvasTexture(ctx.canvas)
  const contact = new T.Mesh(
    new T.PlaneGeometry(5.2, 8.15),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  contact.rotation.x = -Math.PI / 2
  contact.position.y = 0.002
  scene.add(key, rim, new T.HemisphereLight(0xf7f8ff, 0xeee1ff, 2.1), ground, contact)
  return () => {
    key.shadow.dispose()
    map.dispose()
  }
}

function createPosters(renderer: T.WebGLRenderer, scene: T.Scene, model: T.Group) {
  // Clone the stock nodes before either livery wraps them. Only the paintable
  // meshes get separate materials and UVs; the studio's queued edits stay intact.
  const copy = model.clone()
  const paint = createLivery(copy)
  const width = 384
  const height = 216
  const camera = new T.OrthographicCamera(-4.8, 4.8, 2.7, -2.7, 0.1, 80)
  const center = new T.Vector3(0, 1.66, -0.52)
  camera.position.setFromSphericalCoords(14, Math.PI / 2 - 0.32, -Math.PI / 2 - 0.61).add(center)
  camera.lookAt(center)

  function capture() {
    const pixels = new Uint8Array(width * height * 4)
    const previous = renderer.getRenderTarget()
    const target = new T.WebGLRenderTarget(width, height, {
      colorSpace: T.SRGBColorSpace,
      samples: 4,
    })
    try {
      model.visible = false
      scene.add(copy)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      // A small synchronous read avoids retaining a GPU fence across context loss.
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
      return pixels
    } finally {
      scene.remove(copy)
      model.visible = true
      renderer.setRenderTarget(previous)
      target.dispose()
    }
  }

  async function poster(design: Design): Promise<Blob | null> {
    try {
      const gl = renderer.getContext()
      if (gl.isContextLost()) return null
      paint.update(design)
      const pixels = capture()
      if (gl.isContextLost() || !pixels.some(Boolean)) return null
      const ctx = context2D(blankCanvas(width, height))
      const image = ctx.createImageData(width, height)
      // WebGL rows start at the bottom; ImageData starts at the top.
      const row = width * 4
      for (let y = 0; y < height; y++) {
        image.data.set(pixels.subarray(y * row, (y + 1) * row), (height - 1 - y) * row)
      }
      ctx.putImageData(image, 0, 0)
      return await new Promise<Blob | null>((resolve) => ctx.canvas.toBlob(resolve, "image/webp"))
    } catch {
      // A failed optional thumbnail must not prevent saving or poison the next one.
      paint.clear()
      return null
    }
  }
  return { poster, dispose: paint.clear }
}

export async function createPreview(
  canvas: HTMLCanvasElement,
  showView: (view?: keyof typeof views) => void,
) {
  const base = import.meta.env.BASE_URL
  const [{ scene: model }, patina] = await Promise.all([
    new GLTFLoader().loadAsync(`${base}models/kestrel.glb`),
    new T.TextureLoader().loadAsync(`${base}textures/patina.webp`),
  ])
  weather(model, patina)
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const listeners = new AbortController()
  try {
    return setupPreview(canvas, showView, model, patina, renderer, listeners)
  } catch (error) {
    listeners.abort()
    renderer.dispose()
    throw error
  }
}

function setupPreview(
  canvas: HTMLCanvasElement,
  showView: (view?: keyof typeof views) => void,
  model: T.Group,
  patina: T.Texture,
  renderer: T.WebGLRenderer,
  listeners: AbortController,
) {
  const livery = createLivery(model)
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  // Painting changes the color, not the silhouette.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const scene = new T.Scene()
  scene.add(model)
  const disposeLights = lightStudio(scene)
  const posters = createPosters(renderer, scene, model)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 80)
  const target = new T.Vector3()
  const offset = new T.Spherical(14)
  const { signal } = listeners
  let frame = 0
  let sized = false
  let spinning = false
  let lastSpin = 0
  let current: Design | undefined
  let pending: Face | "all" | undefined

  function pause() {
    cancelAnimationFrame(frame)
    frame = lastSpin = 0
  }

  function draw() {
    if (pending && current) {
      livery.update(current, pending)
      pending = undefined
    }
    renderer.render(scene, camera)
  }

  function render() {
    if (frame || !sized || document.hidden || signal.aborted) return
    frame = requestAnimationFrame((time) => {
      frame = 0
      if (renderer.getContext().isContextLost()) return
      if (spinning) {
        if (lastSpin) offset.theta += Math.min(time - lastSpin, 90) * 0.00044
        lastSpin = time
        placeCamera()
      }
      draw()
    })
  }

  function placeCamera() {
    camera.position.setFromSpherical(offset).add(target)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    render()
  }

  function orient(view: keyof typeof views) {
    const [angle, tilt, scale, x, y, z] = views[view]
    offset.theta = angle - Math.PI / 2
    offset.phi = Math.PI / 2 - tilt
    target.set(x, y, z)
    camera.zoom = scale
    showView(view)
    placeCamera()
  }

  function rotate(dx: number, dy: number) {
    showView()
    offset.theta -= dx
    offset.phi = T.MathUtils.clamp(offset.phi - dy, Math.PI / 2 - 1.555, Math.PI / 2 - 0.035)
    placeCamera()
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas
    sized = width > 0 && height > 0
    if (!sized) return pause()
    renderer.setSize(width, height, false)
    const aspect = width / height
    const h = Math.max(5.55, 9.5 / aspect) / 2
    camera.top = h
    camera.bottom = -h
    camera.right = h * aspect
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    render()
  }
  const observer = new ResizeObserver(resize)
  signal.addEventListener("abort", () => {
    observer.disconnect()
    current = undefined
    releaseResources()
  })
  observer.observe(canvas)
  resize()
  orient("full")

  function releaseResources() {
    pause()
    posters.dispose()
    livery.clear()
    scene.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return
      mesh.geometry.dispose()
      mesh.material.dispose()
    })
    disposeLights()
    patina.dispose()
  }
  function restore() {
    if (current) pending = "all"
    renderer.shadowMap.needsUpdate = true
    render()
  }
  // Drop Three's old GPU handles before it rebuilds its caches on restoration.
  canvas.addEventListener("webglcontextlost", releaseResources, { signal })
  canvas.addEventListener("webglcontextrestored", restore, { signal })
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : render()), {
    signal,
  })

  const ray = new T.Raycaster()
  const pointer = new T.Vector2()
  function clientPoint(x: number, y: number) {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    return pointer.set(
      (2 * (x - rect.left)) / rect.width - 1,
      1 - (2 * (y - rect.top)) / rect.height,
    )
  }
  function hit(x: number, y: number): SurfacePoint | undefined {
    if (Math.abs(x) > 1 || Math.abs(y) > 1) return
    ray.setFromCamera(pointer.set(x, y), camera)
    // The nearest opaque part blocks the brush even if it cannot be painted.
    const [nearest] = ray.intersectObject(model)
    if (nearest) return livery.point(nearest)
  }

  function center(): SurfacePoint | undefined {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    const middle = hit(0, 0)
    if (middle) return middle
    // Try nearby visible enamel if the center lands on trim or in a gap.
    for (const radius of [0.12, 0.3, 0.6, 1.2]) {
      const x = (radius * camera.zoom) / camera.right
      const y = (radius * camera.zoom) / camera.top
      const point = hit(0, y) ?? hit(0, -y) ?? hit(x, 0) ?? hit(-x, 0)
      if (point) return point
    }
  }

  function zoomAt(factor: number, anchor?: T.Vector2) {
    showView()
    const previous = camera.zoom
    camera.zoom = T.MathUtils.clamp(previous / factor, 0.66, 4.5)
    if (anchor) {
      // Keep the point under the wheel or pinch stationary.
      const shift = new T.Vector3(anchor.x * camera.right, anchor.y * camera.top, 0)
      shift.applyQuaternion(camera.quaternion)
      target.addScaledVector(shift, 1 / previous - 1 / camera.zoom).clampScalar(-5.2, 5.2)
    }
    placeCamera()
  }

  let drawing = false
  let space = false
  const pointers = new Map<number, T.Vector2>()
  function canDraw() {
    return drawing && !space && !pointers.size
  }
  function cursor() {
    canvas.classList.toggle("drawing", canDraw())
  }
  function down(event: PointerEvent) {
    const orbit = event.button === 2 || (event.button === 0 && (!drawing || space))
    if (!orbit || pointers.size >= 2) return
    canvas.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, new T.Vector2(event.clientX, event.clientY))
    cursor()
  }
  function move(event: PointerEvent) {
    const point = pointers.get(event.pointerId)
    if (!point) return
    const [a, b] = pointers.values()
    if (b) {
      const distance = Math.max(1, a.distanceTo(b))
      point.set(event.clientX, event.clientY)
      const midpoint = clientPoint((a.x + b.x) / 2, (a.y + b.y) / 2)
      zoomAt(distance / Math.max(1, a.distanceTo(b)), midpoint)
    } else {
      rotate((event.clientX - point.x) * 0.007, (event.clientY - point.y) * 0.006)
      point.set(event.clientX, event.clientY)
    }
  }
  function release(event: PointerEvent) {
    if (pointers.delete(event.pointerId)) cursor()
  }
  function wheel(event: WheelEvent) {
    event.preventDefault()
    const delta = T.MathUtils.clamp(event.deltaY, -160, 160)
    zoomAt(Math.exp(delta * 0.0017), clientPoint(event.clientX, event.clientY))
  }
  function arrows(event: KeyboardEvent) {
    if (event.defaultPrevented) return
    const step = {
      ArrowLeft: [-0.16, 0],
      ArrowRight: [0.16, 0],
      ArrowUp: [0, 0.13],
      ArrowDown: [0, -0.13],
    }[event.key]
    if (!step) return
    event.preventDefault()
    rotate(step[0], step[1])
  }
  function spaceKey(event: KeyboardEvent) {
    if (event.key !== " ") return
    if (event.type === "keydown") {
      if (event.defaultPrevented) return
      if (
        event.target instanceof HTMLElement &&
        event.target.matches("input,textarea,select,[contenteditable]")
      )
        return
      if (event.target === canvas || event.target === document.body) event.preventDefault()
    }
    space = event.type === "keydown"
    cursor()
  }
  function blur() {
    space = false
    pointers.clear()
    cursor()
  }
  canvas.addEventListener("pointerdown", down, { signal, capture: true })
  canvas.addEventListener("pointermove", move, { signal })
  canvas.addEventListener("pointerup", release, { signal })
  canvas.addEventListener("pointercancel", release, { signal })
  canvas.addEventListener("lostpointercapture", release, { signal })
  canvas.addEventListener("contextmenu", (event) => event.preventDefault(), { signal })
  canvas.addEventListener("wheel", wheel, { signal, passive: false })
  canvas.addEventListener("keydown", arrows, { signal })
  window.addEventListener("keydown", spaceKey, { signal })
  window.addEventListener("keyup", spaceKey, { signal })
  window.addEventListener("blur", blur, { signal })

  return {
    ...(import.meta.hot && { debug: { renderer, render: draw } }),
    orient,
    center,
    poster(design: Design) {
      return signal.aborted ? Promise.resolve(null) : posters.poster(design)
    },
    spin(enabled: boolean) {
      if (signal.aborted || spinning === enabled) return
      spinning = enabled
      lastSpin = 0
      if (enabled) {
        showView()
        render()
      }
    },
    setDrawing(enabled: boolean) {
      drawing = enabled
      cursor()
    },
    canDraw,
    pick(x: number, y: number): SurfacePoint | undefined {
      if (!canDraw()) return
      const point = clientPoint(x, y)
      if (point) return hit(point.x, point.y)
    },
    zoom(factor: number) {
      zoomAt(factor)
    },
    update(design: Design, changed: Face | "all" = "all") {
      // Coalesce paint uploads across pointer samples in the same frame.
      current = design
      pending = pending && pending !== changed ? "all" : changed
      render()
    },
    dispose() {
      listeners.abort()
      renderer.dispose()
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    },
  }
}
