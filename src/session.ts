import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { BookThrow, releaseTime } from "./book"
import { createBookBlast } from "./book-blast"
import { createBookCrew } from "./book-crew"
import { createBuildingDamage } from "./building-damage"
import { chaseAngle, createOverheadView, positionCamera } from "./camera"
import { isBus, rigidProp } from "./camp-layout"
import { damageTexture } from "./damage-texture"
import { observe } from "./dev/bridge"
import { get } from "./dom"
import { createDriveSave, driveSaveKey } from "./drive-save"
import { createFlowerMesh } from "./flower-mesh"
import { flowers as plants } from "./flowers"
import { type Position, Simulation } from "./game"
import { createGardenSoil } from "./garden-soil"
import { frameRate, instruments } from "./hud"
import { compassLabels } from "./i18n"
import { controls, verticalAim } from "./input"
import type { Design } from "./itasha/design"
import { createLivery } from "./itasha/livery"
import { createLampMeshes } from "./lamp-mesh"
import { type GameMode, preferences } from "./preferences"
import { createProps } from "./props"
import { createPulse } from "./pulse"
import { createRailMeshes } from "./rail-mesh"
import { MapMigrationError } from "./save-key"
import type { Engine } from "./sound"
import type { Surface } from "./surfaces"
import type { CreateSurvival } from "./survival/mode"
import { inFlowerBed } from "./terrain"
import { createVehicle } from "./vehicle"
import { createWorld } from "./world"

export async function createSession(sound: Engine, menu: () => void) {
  const game = get("#game")
  let survival: ReturnType<CreateSurvival> | undefined
  let overhead: ReturnType<typeof createOverheadView> | undefined
  let impact: Position | undefined
  let reveal: { start: number; shell: boolean } | undefined
  const canvas = get<HTMLCanvasElement>("#stage")
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(47, 1, 0.15, 470)
  const car = new Simulation()
  const driveSave = createDriveSave(driveSaveKey(location.pathname), () => localStorage)
  let freeDriving = false
  let savedAt = 0

  function gameMode(): GameMode {
    return freeDriving ? "free" : overhead ? "overhead" : "survival"
  }
  function saveProgress() {
    if (freeDriving) driveSave.write(car)
    else survival?.save()
  }
  const [world, model, cover] = await Promise.all([
    createWorld(scene),
    new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/kestrel.glb`),
    new T.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/quotations.webp`),
  ])
  const vehicle = createVehicle(model.scene, world.patina)
  const livery = createLivery(model.scene, true)
  scene.add(model.scene)
  const turret = model.scene.getObjectByName("Turret")
  if (!turret) throw new Error("Missing turret")
  const crew = createBookCrew(scene, turret, cover)
  const blast = createBookBlast(scene)
  const freeBook = new BookThrow()
  const airborne = new T.Vector3()
  let blastAt = -Infinity
  const props = createProps(scene, car, world.wood, world.cloth)
  const rails = createRailMeshes(world.scenery, car)
  const lights = createLampMeshes(world.scenery, car)
  const flowers = createFlowerMesh(world.scenery, car, world.blossom, world.leaves)
  const soil = createGardenSoil(world.scenery, world.earth)
  const damage = createBuildingDamage(scene, world.buildings, damageTexture())
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const hud = instruments()
  const fps = frameRate()
  const reduced = matchMedia("(prefers-reduced-motion: reduce)")
  let time = 0
  let last = 0
  let pitch = 0
  let dirty = true
  let settleUntil = 0
  let nextRustle = 0
  function hitScenery(hit: Surface) {
    damage.hit(hit, time, reduced.matches)
    if (
      hit.object.userData.flowers ||
      (hit.kind === "masonry" && inFlowerBed(hit.point.x, hit.point.z))
    ) {
      car.flattenFlowers(hit.point)
    } else if (hit.object === lights.mesh && hit.instanceId !== undefined) {
      car.breakLamp(hit.instanceId)
    } else if (car.breakProp(hit.index, hit.point)) {
      props.crush(hit.index, false)
      settleUntil = time + 1.15
    }
  }
  const pulse = createPulse(scene, (hit) => {
    impact = hit.point
    if (hit.kind === "enemy") return
    hitScenery(hit)
    if (world.flagpole.isPole(hit.object)) car.breakFlagpole()
    sound.impact(hit.kind)
  })
  function throwBook(aim: T.Vector2) {
    const book = survival?.run.book ?? freeBook
    if (book.cooldown) return
    const active = overhead?.camera ?? camera
    const surface = props.pick(active, world.scenery, aim)
    const hit = survival ? survival.horde.pick(survival.run, active, surface, aim) : surface
    if (hit) book.start(hit.point, hit.kind === "enemy" ? undefined : hit.normal)
  }
  const release = () => crew.pose(releaseTime, reduced.matches)
  function updateBook(book: BookThrow, dt: number) {
    const hit = book.advance(dt, release)
    crew.pose(book.age, reduced.matches, overhead?.camera ?? camera)
    const flight = book.flight(airborne)
    if (flight)
      crew.fly(
        airborne,
        flight.progress,
        reduced.matches,
        flight.origin,
        flight.target,
        flight.height,
      )
    if (hit) {
      const { point, normal } = hit
      if (normal) {
        const surface = props.pick(overhead?.camera ?? camera, world.scenery, { point, normal })
        if (surface) hitScenery(surface)
      }
      blastAt = time
      blast.start(point)
      sound.bookBlast()
      if (!reduced.matches) world.react(time)
    }
    if (blastAt !== -Infinity) blast.update(time - blastAt, reduced.matches, !!overhead)
    return hit?.point
  }
  let lastAzimuth = Number.NaN
  let lastAim = 0
  let focus = 0
  const focusPoint = new T.Vector3()
  const input = controls(
    canvas,
    car,
    sound,
    () => {
      props.reset()
      rails.reset()
      lights.reset()
      world.flagpole.reset()
      flowers.reset()
      soil.reset()
      nextRustle = 0
      pulse.reset()
      fps()
      freeBook.restore()
      blast.reset()
      blastAt = -Infinity
      crew.pose(freeBook.age, reduced.matches)
      impact = undefined
      damage.reset()
      sound.stop()
      world.resetWalkers()
      time = last = pitch = settleUntil = focus = 0
      saveProgress()
      dirty = true
    },
    throwBook,
  )
  const view = input.view
  function resize() {
    camera.aspect = innerWidth / innerHeight
    overhead?.resize(camera.aspect)
    camera.fov = Math.min(69, 47 + Math.max(0, 1.28 - camera.aspect) * 28)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(2, devicePixelRatio, 1920 / innerWidth, 1600 / innerHeight))
    renderer.setSize(innerWidth, innerHeight, false)
    dirty = true
  }
  let lastViewAngle = 0
  function follow(dt: number) {
    if (view.initial && (car.speed || car.turnRate)) {
      view.orbit = T.MathUtils.damp(view.orbit, 0, 2.3, dt)
      if (Math.abs(view.orbit) < 0.002) {
        view.orbit = 0
        view.initial = false
      }
    }
    const angle = view.aiming ? car.azimuth : car.heading + view.orbit
    positionCamera(camera, car, angle, view)
    return angle
  }
  function crush(index: number) {
    props.crush(index, true)
    const { kind } = car.props[index]
    if (kind === "leaflets") return
    if (
      kind === "crate" ||
      kind === "canopy" ||
      kind === "ridge" ||
      kind === "bamboo" ||
      kind === "awning"
    )
      sound.crush("wood")
    else if (kind === "cone") sound.impact("plastic")
    else if (rigidProp(kind)) sound.impact("masonry")
    else sound.crush("soil")
    const kick = isBus(kind)
      ? 0.01 + (car.props[index].dent?.depth ?? 0) * 0.057
      : kind === "goddess"
        ? 0.055
        : kind === "crate"
          ? 0.032
          : 0.012
    pitch = kick * Math.sign(car.speed)
    settleUntil = time + 1.15
  }
  function frame(now: number) {
    // Controls and simulation are already suspended. Show only the confirmed
    // impact, never advance a pending shell, a warning or the vehicle.
    if (reveal && survival) {
      const age = Math.min(0.3, (now - reveal.start) / 1000)
      const active = overhead?.camera ?? camera
      if (reveal.shell) pulse.update(time + age, reduced.matches, gameMode())
      survival.horde.update(survival.run, active, reduced.matches, survival.run.time + age)
      renderer.render(scene, active)
      last = 0
      if (age >= 0.3) {
        if (reveal.shell) time += age
        reveal = undefined
        survival.revealUpgrades()
      }
      return
    }
    const paused = input.paused()
    if (paused && !dirty) {
      fps()
      last = 0
      return
    }
    const dt = last && !paused ? Math.min(0.1, (now - last) / 1000) : 0
    last = paused ? 0 : now
    const before = car.speed
    const left = car.left
    const right = car.right
    const heading = car.heading
    const broken = car.brokenRails.size
    const lamps = car.brokenLamps.size
    const pole = car.flagFallAngle
    const movingEnemies = !!survival?.run.enemies.length
    const progress = survival?.run.progress
    const drive = input.drive(dt)
    const speedScale = survival?.run.speedScale(car) ?? 1
    const barriers = survival?.run.roadblocks
    if (overhead) car.stepOverhead(drive, dt, crush, speedScale, barriers)
    else car.step(drive, dt, crush, speedScale, barriers)
    time += dt
    if (car.left !== left || car.right !== right || car.heading !== heading) soil.update(car)
    if (time >= nextRustle && car.changedFlowers.size) {
      const [index] = car.changedFlowers
      const plant = plants[index]
      if (!reduced.matches) props.puff(plant.x, plant.soil + 0.18, plant.z, 0.24)
      sound.crush("soil")
      nextRustle = time + 0.18
    }
    if (
      car.brokenRails.size > broken ||
      car.brokenLamps.size > lamps ||
      car.flagFallAngle !== pole
    ) {
      sound.impact("masonry")
      settleUntil = Math.max(settleUntil, time + 0.3)
    }
    rails.update(dt, reduced.matches)
    const acceleration = dt ? (car.speed - before) / dt : 0
    pitch = T.MathUtils.damp(pitch, T.MathUtils.clamp(-acceleration * 0.0017, -0.02, 0.02), 9, dt)
    world.districts(car, !!overhead)
    const activeCamera = overhead?.camera ?? camera
    if (overhead) overhead.follow(car, view.zoom, view.cursor)
    let angle = overhead ? car.azimuth : follow(dt)
    const target = paused ? undefined : survival?.aim(input, now)
    // Ease the framing for 100 ms, but give steering back on the release frame.
    focus = view.assisted ? T.MathUtils.clamp(focus + (target ? 10 : -10) * dt, 0, 1) : 0
    if (target) {
      focusPoint.copy(target)
      const bearing = Math.atan2(target.x - car.x, car.z - target.z)
      angle = car.azimuth = chaseAngle(lastViewAngle, bearing, dt, focus)
      if (!overhead) view.orbit = angle - car.heading
    }
    if (!overhead && view.aiming && focus > 0) {
      positionCamera(camera, car, angle, view, focusPoint, focus)
    }
    lastViewAngle = angle
    props.cutaway(activeCamera)
    const aim = verticalAim(view)
    const origin = vehicle(car, overhead || reduced.matches ? 0 : pitch, aim, props.mud)
    if (
      !overhead &&
      !paused &&
      input.takeShot() &&
      (progress ? progress.fire() : pulse.ready(time))
    ) {
      const surface = props.pick(camera, world.scenery)
      const hit = survival ? survival.horde.pick(survival.run, camera, surface) : surface
      sound.burst()
      if (!reduced.matches) world.react(time)
      pulse.start(time, origin, hit)
    }
    const book = survival?.run.book ?? freeBook
    const blastPoint = updateBook(book, dt)
    const kick = pulse.update(time, reduced.matches, gameMode())
    const lampsMoving = lights.update(dt, reduced.matches)
    flowers.update(dt, reduced.matches)
    if (survival && !paused) {
      const { run } = survival
      const previousShot = run.lastShot
      const previousHit = run.hits.at(-1)
      if (survival.step(dt, impact, blastPoint)) reveal = { start: now, shell: !!impact }
      const cue = pulse.confirm(time, run.hits, previousHit)
      if (!input.paused() && run.lastShot !== previousShot) sound.autoBurst()
      if (cue && !run.over) sound.enemy(cue)
    }
    // Keep cosmetic recoil out of the frustum used to choose enemy spawns.
    if (kick) {
      camera.translateZ(kick * 0.65)
      camera.rotateX(kick * 0.016)
    }
    survival?.horde.update(survival.run, activeCamera, reduced.matches)
    if (!paused && now - savedAt >= 1000) {
      saveProgress()
      savedAt = now
    }
    impact = undefined
    hud(car, angle, compassLabels, survival?.run, book.cooldown)
    damage.update(time, reduced.matches)
    props.update(dt, time, reduced.matches)
    const poleMoving = world.flagpole.update(car.flagFallAngle, dt, reduced.matches)
    world.update(car, activeCamera, reduced.matches ? 0 : time, !!overhead, reduced.matches)
    const playing = !input.paused()
    fps(playing ? now : undefined)
    if (playing) sound.update(Math.abs(car.speed) + Math.abs(car.turnRate) * 2)
    renderer.shadowMap.needsUpdate =
      dirty ||
      (!paused && (movingEnemies || !!survival?.run.enemies.length)) ||
      lampsMoving ||
      poleMoving ||
      book.age <= 1 + dt ||
      !!before ||
      !!car.speed ||
      heading !== car.heading ||
      lastAzimuth !== car.azimuth ||
      lastAim !== aim ||
      Math.abs(pitch) > 0.0001 ||
      time < settleUntil
    lastAzimuth = car.azimuth
    lastAim = aim
    dirty = false
    renderer.render(scene, activeCamera)
  }
  document.addEventListener("visibilitychange", () => {
    // A hidden tab may never get a paused frame to clear the timestamp.
    last = 0
    fps()
    if (document.hidden) saveProgress()
  })
  window.addEventListener("pagehide", saveProgress)
  canvas.addEventListener("webglcontextrestored", () => {
    last = 0
    dirty = true
  })
  function clearRun() {
    reveal = undefined
    survival?.dispose()
    survival = undefined
    input.reset()
    game.removeAttribute("data-survival")
    game.removeAttribute("data-overhead")
    world.pedestrians.visible = true
  }
  function begin(create: CreateSurvival) {
    view.survival = true
    view.overhead = !!overhead
    game.toggleAttribute("data-survival", true)
    game.toggleAttribute("data-overhead", view.overhead)
    world.pedestrians.visible = false
    survival = create(scene, overhead?.camera ?? camera, car, {
      suspend: input.suspend,
      resume: input.resume,
      menu,
      retry() {
        const fromPause = !survival?.run.over
        clearRun()
        begin(create)
        // Unlike game over, pausing leaves a live checkpoint until the next autosave.
        if (fromPause) saveProgress()
        savedAt = performance.now()
        canvas.focus()
      },
    })
  }
  return {
    start(create: CreateSurvival | undefined, design: Design | null, topDown = false) {
      overhead = topDown ? createOverheadView(preferences.overhead.overheadAngle) : undefined
      if (design) livery.update(design)
      else livery.clear()
      freeDriving = !create
      if (create) begin(create)
      else {
        const pose = driveSave.load()
        if (driveSave.loadFailed) throw new MapMigrationError()
        if (pose) Object.assign(car, pose)
      }
      world.districts(car, !!overhead)
      // Restore contacts without replaying the impact under a saved pose.
      car.collideWithScenery()
      car.collideWithProps((index) => props.crush(index, true))
      props.update(0, time, true)
      flowers.update(0, true)
      soil.update(car)
      lights.update(0, true)
      world.flagpole.update(car.flagFallAngle, 0, true)
      rails.update(0, true)
      savedAt = performance.now()
      resize()
      if (overhead) overhead.follow(car, view.zoom, view.cursor)
      lastViewAngle = overhead ? car.azimuth : follow(0)
      window.addEventListener("resize", resize)
      renderer.setAnimationLoop(frame)
      if (import.meta.hot) {
        observe({
          mode: gameMode(),
          renderer,
          render: () => renderer.render(scene, overhead?.camera ?? camera),
          state: () => {
            const run = survival?.run
            return {
              paused: input.paused(),
              position: { x: car.x, z: car.z },
              speed: car.speed,
              wave: run?.wave,
              level: run?.progress.level,
              enemies: run?.enemies.length,
              elapsedSeconds: run?.time,
            }
          },
        })
      }
    },
    stop() {
      if (import.meta.hot) observe()
      saveProgress()
      freeDriving = false
      renderer.setAnimationLoop(null)
      window.removeEventListener("resize", resize)
      clearRun()
      overhead = undefined
    },
  }
}
