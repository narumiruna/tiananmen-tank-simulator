import * as T from "three"
import { expect, test } from "vitest"
import { createNight } from "../src/night"

test("the night keeps the approach readable and limits moving shadows to the moon", () => {
  const scene = new T.Scene()
  const { sun, dome } = createNight(scene, new T.Texture())
  const fog = scene.fog
  if (!(fog instanceof T.FogExp2)) throw new Error("Missing distance haze")
  const transmission = (distance: number) => Math.exp(-((distance * fog.density) ** 2))
  // The outer chase spawn radius must still be clearer than the distant skyline.
  expect(transmission(85)).toBeGreaterThan(0.8)
  expect(transmission(370)).toBeLessThan(0.1)
  expect(scene.children.filter((object) => object.castShadow)).toEqual([sun])
  expect(scene.children).toContain(sun.target)
  expect(dome.material.depthWrite).toBe(false)
  expect(scene.environment?.mapping).toBe(T.EquirectangularReflectionMapping)
})

test("smoke, embers, clouds and beams follow game time and freeze in reduced motion", () => {
  const scene = new T.Scene()
  const night = createNight(scene, new T.Texture())
  function frame(time: number, reduced = false) {
    night.update(time, reduced)
    const draws = []
    for (const object of scene.children) {
      if (!(object instanceof T.Mesh || object instanceof T.Points)) continue
      draws.push({
        id: object.id,
        rotation: object.quaternion.toArray(),
        time: object.material.uniforms.clock.value,
      })
    }
    return draws
  }
  const start = frame(0)
  const swept = frame(12)
  expect(swept.every((draw) => draw.time === 12)).toBe(true)
  expect(swept.map((draw) => draw.rotation)).not.toEqual(start.map((draw) => draw.rotation))
  expect(frame(12)).toEqual(swept)
  expect(frame(20, true)).toEqual(start)
  expect(frame(39, true)).toEqual(start)
  expect(frame(12)).toEqual(swept)
})
