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
          : new T.Vector3(pole + 0.32, 18.87, -99.7 + side)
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
