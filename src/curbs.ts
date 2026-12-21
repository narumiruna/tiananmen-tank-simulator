import * as T from "three"
import { cityClear, roads } from "./city"
import { nearbyInstances } from "./districts"
import type { Position } from "./game"
import { lightBatch } from "./lamp-mesh"

// Place street furniture only on the inaccessible side of a curb. The lamps on
// the drivable square are separate interactive objects, not part of this batch.
export function createCurbs(scenery: T.Group) {
  const stones: T.Matrix4[] = []
  const poles: T.Matrix4[] = []
  const lights: T.Matrix4[] = []
  const part = new T.Object3D()
  function block(
    target: T.Matrix4[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle: number,
  ) {
    part.position.set(x, y, z)
    part.rotation.y = angle
    part.scale.set(w, h, d)
    part.updateMatrix()
    target.push(part.matrix.clone())
  }
  function light(x: number, y: number, z: number, radius: number) {
    lights.push(new T.Matrix4().makeScale(radius, radius, radius).setPosition(x, y, z))
  }
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i++) {
      const [x, z] = road.points[i - 1]
      const [ex, ez] = road.points[i]
      const length = Math.hypot(ex - x, ez - z)
      const dx = (ex - x) / length
      const dz = (ez - z) / length
      const angle = -Math.atan2(dz, dx)
      const count = Math.ceil(length / 6)
      const segment = length / count
      for (const side of [-1, 1]) {
        const sx = side * dz
        const sz = -side * dx
        const edge = road.width / 2 + 0.35
        for (let j = 0; j < count; j++) {
          const along = segment * (j + 0.5)
          const px = x + dx * along + sx * edge
          const pz = z + dz * along + sz * edge
          if (
            cityClear(px, pz, 0) ||
            cityClear(px - (dx * segment) / 2, pz - (dz * segment) / 2, 0) ||
            cityClear(px + (dx * segment) / 2, pz + (dz * segment) / 2, 0)
          )
            continue
          block(stones, px, 0.16, pz, segment - 0.04, 0.32, 0.66, angle)
          if (j % 6 !== 2 || (road.width < 20 && side < 0)) continue
          const h = road.width > 30 ? 10 : 6
          block(poles, px, h / 2, pz, 0.155, h, 0.155, angle)
          block(poles, px, 0.75, pz, 0.29, 1.5, 0.29, angle)
          block(poles, px - sx, h, pz - sz, 0.14, 0.15, 2.2, angle)
          block(poles, px - sx * 2, h - 0.07, pz - sz * 2, 0.48, 0.23, 1.1, angle)
          // Broken stretches alternate with warm lights, without adding point lights.
          if (Math.sin(px * 7 + pz * 19) < 0.05) continue
          light(px - sx * 2, h - 0.25, pz - sz * 2, 1.8)
          light(px - sx * 2, h - 0.7, pz - sz * 2, 5)
          light(px - sx * 3, 0.032, pz - sz * 3, 12)
        }
      }
    }
  }
  const box = new T.BoxGeometry()
  function draw(parts: T.Matrix4[], color: number) {
    const batch = new T.InstancedMesh(box, new T.MeshLambertMaterial({ color }), parts.length)
    scenery.add(batch)
    return nearbyInstances(batch, parts)
  }
  const curbs = draw(stones, 0x817e77)
  const posts = draw(poles, 0x404042)
  const glow = lightBatch(lights.length)
  const pools = nearbyInstances(glow, lights)
  scenery.add(glow)
  return (car: Position) => {
    curbs(car)
    posts(car)
    pools(car)
  }
}
