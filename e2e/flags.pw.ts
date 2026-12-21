import { expect, test } from "@playwright/test"

test("all nine flags carry the five stars by the pole on both sides as they wave", async ({
  page,
}) => {
  await page.goto("/")
  const flags = await page.evaluate(async () => {
    const worldUrl = "/src/world.ts"
    const threeUrl = "/@id/three"
    const { createWorld }: typeof import("../src/world") = await import(worldUrl)
    const T: typeof import("three") = await import(threeUrl)
    const scene = new T.Scene()
    const world = await createWorld(scene)
    const camera = new T.PerspectiveCamera()
    const ray = new T.Raycaster()
    ray.camera = camera
    ray.far = 2
    function sample(pole: number, side: number) {
      // Aim at the upper hoist of each flag, including the wider flag in the square.
      const point =
        pole === 0
          ? new T.Vector3(0.83, 22.1, 34 + side)
          : new T.Vector3(pole + 0.32, 18.87, -142.7 + side)
      ray.set(point, new T.Vector3(0, 0, -side))
      const hit = ray.intersectObject(world.scenery)[0]
      if (!hit?.uv || !(hit.object instanceof T.Mesh)) throw new Error(`Missing flag at ${pole}`)
      const map = hit.object.material.map
      const canvas: HTMLCanvasElement = map?.image
      const ctx = canvas?.getContext("2d")
      if (!ctx) throw new Error(`Missing flag texture at ${pole}`)
      // Check the large star at the actual hit and the four small stars on the same fabric.
      const { x, y } = map.transformUv(hit.uv)
      const pixel = (u: number, v: number) =>
        Array.from(ctx.getImageData(u * canvas.width, v * canvas.height, 1, 1).data.slice(0, 3))
      return {
        z: hit.point.z,
        stars: [
          pixel(x, y),
          pixel(0.33, 0.075),
          pixel(0.39, 0.18),
          pixel(0.39, 0.33),
          pixel(0.33, 0.43),
        ],
        background: pixel(0.8, 0.8),
      }
    }
    return [0, 0.73].map((time) => {
      world.update({ x: 0, z: 0 }, camera, time)
      scene.updateMatrixWorld()
      return [-52, -46, -40, -34, 0, 34, 40, 46, 52].map((pole) => [
        sample(pole, 1),
        sample(pole, -1),
      ])
    })
  })
  const yellow = [255, 207, 57]
  const red = [216, 30, 18]
  for (const [i, sides] of flags[0].entries()) {
    for (const face of [...sides, ...flags[1][i]]) {
      expect(face.stars, `flag ${i + 1}`).toEqual(Array(5).fill(yellow))
      expect(face.background).toEqual(red)
    }
    expect(sides[0].z).not.toBeCloseTo(flags[1][i][0].z, 5)
  }
})

test("the pole and cloth fall together without moving the platform or gate flags", async ({
  page,
}) => {
  await page.goto("/")
  const results = await page.evaluate(async () => {
    const worldUrl = "/src/world.ts"
    const threeUrl = "/@id/three"
    const { createWorld }: typeof import("../src/world") = await import(worldUrl)
    const T: typeof import("three") = await import(threeUrl)
    const scene = new T.Scene()
    const world = await createWorld(scene)
    const camera = new T.PerspectiveCamera()
    const ray = new T.Raycaster()
    ray.camera = camera
    ray.far = 3
    function sample(x: number, y: number, z: number) {
      ray.set(new T.Vector3(x, y, z + 1), new T.Vector3(0, 0, -1))
      return ray.intersectObject(world.scenery)[0]?.object
    }
    camera.rotation.x = -Math.PI / 2
    function frame(overhead = false) {
      world.update({ x: 0, z: 33 }, camera, 0.5, overhead)
      scene.updateMatrixWorld()
    }
    frame()
    const pole = sample(0, 4, 34)
    const fabric = sample(1, 22, 34)
    const gates = [-52, -46, -40, -34, 34, 40, 46, 52]
    const flags = gates.map((x) => sample(x + 0.32, 18.87, -142.7))
    if (!pole || !fabric || flags.some((flag) => !flag))
      throw new Error("Missing standing landmark")
    if (!world.flagpole.isPole(pole) || world.flagpole.isPole(fabric))
      throw new Error("Only the pole should register a cannon hit")
    const bounds = (obj: import("three").Object3D) => new T.Box3().setFromObject(obj, true)
    const results = []
    for (const angle of [0, Math.PI / 2, -Math.PI / 4, Math.PI]) {
      const reduced = angle === Math.PI
      world.flagpole.update(angle, 0.3, reduced)
      frame()
      const halfway = bounds(fabric).max.y
      world.flagpole.update(angle, 1, reduced)
      frame(true)
      ray.set(new T.Vector3(2, 3, 35), new T.Vector3(0, -1, 0))
      const platform = ray.intersectObject(world.scenery)[0]?.point.y
      const cloth = bounds(fabric)
      results.push({
        halfway,
        reduced,
        platform,
        low: cloth.min.y,
        high: cloth.max.y,
        visible: pole.parent?.visible && fabric.parent?.visible,
        attached: bounds(pole).intersectsBox(cloth),
        clear: !sample(0, 4, 34) && !sample(1, 22, 34),
        gate: gates.every((x, i) => sample(x + 0.32, 18.87, -142.7) === flags[i]),
      })
      world.flagpole.reset()
      frame()
      if (sample(0, 4, 34) !== pole || sample(1, 22, 34) !== fabric)
        throw new Error("Reset did not restore the pole and cloth")
    }
    return results
  })
  for (const result of results) {
    expect(result).toMatchObject({ attached: true, visible: true, clear: true, gate: true })
    expect(result.platform).toBeCloseTo(1.2)
    expect(result.low).toBeGreaterThanOrEqual(0)
    expect(result.high).toBeLessThan(0.6)
    if (result.reduced) expect(result.halfway).toBe(result.high)
    else {
      expect(result.halfway).toBeGreaterThan(1)
      expect(result.halfway).toBeLessThan(23)
    }
  }
})
