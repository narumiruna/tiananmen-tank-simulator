import * as T from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { parts } from "./camp-parts"

export function provisionsGeometry() {
  const p = parts()
  const leather = 0x593d2d
  const brass = 0xc79c54
  const enamel = 0xede5cf
  const cobalt = 0x214466

  function sheet(color: number, x: number, y: number, z: number, w: number, d: number, yaw = 0) {
    const plane = new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(yaw)
    p.add(plane.translate(x, y, z), color)
  }

  // Padded quilt with woven red borders and a strapped indigo bedroll.
  p.add(new RoundedBoxGeometry(1.42, 0.09, 1.54, 1, 0.044).translate(-0.44, 0.045, 0), 0xdbc9aa)
  for (const side of [-1, 1]) {
    for (const edge of [0.55, 0.62]) {
      sheet(0xa04b46, -0.44 + side * edge, 0.092, 0, edge === 0.55 ? 0.045 : 0.015, 1.45)
    }
  }
  p.rod(0x405974, [-1.1, 0.286, -0.49], [0.22, 0.286, -0.49], 0.2, 8)
  for (const side of [-1, 1]) {
    const belt = new T.CylinderGeometry(0.204, 0.204, 0.063, 8, 1, true)
    p.add(belt.rotateZ(Math.PI / 2).translate(-0.44 + side * 0.42, 0.286, -0.49), 0xb49b69)
    const lining = new T.CircleGeometry(0.135, 8).rotateY((side * Math.PI) / 2)
    p.add(lining.translate(-0.44 + side * 0.662, 0.286, -0.49), 0x8395a3)
  }

  // Canvas field bag, folding flap, twin buckles and a raised grip.
  p.box(0x656540, 0.67, 0.176, -0.4, 0.61, 0.35, 0.26)
  p.box(0x858258, 0.67, 0.36, -0.395, 0.63, 0.042, 0.29)
  p.box(0x77764d, 0.67, 0.286, -0.255, 0.62, 0.166, 0.03)
  for (const side of [-1, 1]) {
    const x = 0.67 + side * 0.19
    p.box(leather, x, 0.2, -0.235, 0.047, 0.19, 0.019)
    p.box(brass, x, 0.173, -0.223, 0.061, 0.038, 0.01)
    p.box(leather, 0.67 + side * 0.11, 0.41, -0.4, 0.024, 0.1, 0.048, 0, 0, side * 0.55)
  }
  p.box(leather, 0.67, 0.45, -0.4, 0.18, 0.024, 0.048)

  // Lacquered vacuum flask and two blue-rimmed enamel mugs. Only cap visible ends.
  function vessel(x: number, z: number, segments: number) {
    return (color: number, base: number, top: number, radius: number, neck = radius) => {
      const ring = new T.CylinderGeometry(neck, radius, top - base, segments, 1, true)
      p.add(ring.translate(x, (base + top) / 2, z), color)
    }
  }
  const flask = vessel(0.88, 0.13, 8)
  flask(brass, 0, 0.045, 0.109)
  flask(0xb73729, 0.045, 0.389, 0.109)
  flask(brass, 0.389, 0.414, 0.109)
  flask(0x972920, 0.414, 0.47, 0.109, 0.065)
  p.rod(enamel, [0.88, 0.47, 0.13], [0.88, 0.547, 0.13], 0.067, 8)
  for (const y of [0.128, 0.35]) p.box(leather, 1.047, y, 0.13, 0.142, 0.027, 0.042)
  p.box(leather, 1.11, 0.239, 0.13, 0.03, 0.235, 0.042)

  for (const [x, z] of [
    [0.49, 0.18],
    [0.68, 0.4],
  ]) {
    const mug = vessel(x, z, 6)
    mug(enamel, 0, 0.125, 0.071, 0.08)
    mug(cobalt, 0.125, 0.139, 0.08)
    p.add(new T.CircleGeometry(0.079, 6).rotateX(-Math.PI / 2).translate(x, 0.12, z), 0x694027)
    const ear = new T.TorusGeometry(0.04, 0.009, 3, 4, Math.PI)
    p.add(ear.rotateZ(-Math.PI / 2).translate(x + 0.064, 0.071, z), enamel)
  }

  // Loose leaflets, with a masthead and blocks of print on the top copy.
  sheet(0xcfc3ac, -0.31, 0.094, 0.28, 0.28, 0.39, 0.35)
  sheet(0xe6daca, -0.12, 0.096, 0.37, 0.28, 0.39, -0.38)
  sheet(0xf2e8d3, -0.26, 0.098, 0.4, 0.28, 0.39)
  sheet(0x983833, -0.26, 0.1, 0.26, 0.21, 0.035)
  for (const z of [0.33, 0.37, 0.41, 0.49, 0.53]) sheet(0x827a6b, -0.26, 0.1, z, 0.22, 0.015)
  const geometry = p.merge()
  geometry.computeBoundingBox()
  return geometry.translate(0, -(geometry.boundingBox?.min.y ?? 0), 0)
}
