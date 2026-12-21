import * as T from "three"
import { afterEach, expect, test, vi } from "vitest"
import { createPulse, feedbackDuration } from "../src/pulse"

afterEach(() => vi.unstubAllGlobals())

test("muzzle gas follows the firing axis, not a later turn or a moving camera", () => {
  vi.stubGlobal("document", { querySelector: () => ({ dataset: {} }) })
  const scene = new T.Scene()
  const pulse = createPulse(scene, vi.fn())
  const origin = new T.Object3D()
  origin.position.set(12, 3, -25)
  origin.rotation.y = Math.PI / 2
  const light = scene.children.find((node) => node instanceof T.PointLight)
  function visible() {
    const sprites: T.Sprite[] = []
    scene.traverseVisible((node) => {
      if (node instanceof T.Sprite) sprites.push(node)
    })
    return sprites
  }
  pulse.start(0, origin)
  pulse.update(0, false)
  expect(light?.intensity).toBeGreaterThan(0)
  expect(light?.position).toEqual(origin.position)
  const ignition = visible()
  expect(ignition).toHaveLength(2)
  const position = (sprite: T.Sprite) => sprite.getWorldPosition(new T.Vector3())
  const gas = ignition.reduce((a, b) => (position(a).x < position(b).x ? a : b))
  const start = position(gas)
  origin.rotation.y = 0
  origin.position.x += 2
  pulse.update(0.08, false)
  expect(position(gas).x).toBeLessThan(start.x)
  expect(position(gas).z).toBeCloseTo(start.z)

  // Changing the preference mid-shot must hide the moving plume, dust and point light.
  pulse.update(0.08, true)
  expect(light?.intensity).toBe(0)
  expect(visible()).toHaveLength(1)
  expect(gas.visible).toBe(false)
  pulse.update(feedbackDuration, false)
  expect(visible()).toHaveLength(0)
})
