import * as T from "three"
import { parts } from "./camp-parts"

type Point = [number, number, number]

export function bicycleGeometry(cargo = false) {
  const p = parts()
  const enamel = 0x283747
  const rubber = 0x202732
  const chrome = 0xc1ccce
  const steel = 0x84939e
  const leather = 0x493733
  const rear = cargo ? -1.02 : -0.585
  const front = 0.585
  // Match the tyre vertex precision so the contact patches land exactly at y = 0.
  const axle = Math.fround(0.365)

  // Tube ends are buried in the joints, so omit their caps.
  function tube(color: number, a: Point, b: Point, radius: number, sides = 4) {
    const start = new T.Vector3(...a)
    const axis = new T.Vector3(...b).sub(start)
    const mid = start.addScaledVector(axis, 0.5)
    const mesh = new T.CylinderGeometry(radius, radius, axis.length(), sides, 1, true)
    mesh.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()),
    )
    p.add(mesh.translate(mid.x, mid.y, mid.z), color)
  }

  function wheel(x: number, offset: number) {
    // Revolve the tyre and polished rim about the axle. Angle zero is down.
    function ring(
      color: number,
      profile: [number, number][],
      segments = cargo ? 16 : 20,
      start = 0,
      arc = 2 * Math.PI,
    ) {
      const points = profile.map(([radius, z]) => new T.Vector2(radius, z))
      const mesh = new T.LatheGeometry(points, segments, start, arc)
      p.add(mesh.rotateX(Math.PI / 2).translate(x, axle, offset), color)
    }
    ring(rubber, [
      [0.328, -0.016],
      [axle, -0.013],
      [axle, 0.013],
      [0.328, 0.016],
    ])
    ring(chrome, [
      [0.328, 0.016],
      [0.311, 0],
      [0.328, -0.016],
    ])
    ring(
      enamel,
      [
        [0.38, -0.031],
        [0.38, 0.031],
      ],
      x === rear ? 12 : 9,
      x === rear ? 1.1 : 2.25,
      x === rear ? 3.67 : 2.85,
    )
    p.rod(steel, [x, axle, offset - 0.06], [x, axle, offset + 0.06], 0.021, 4)

    // Flat spoke ribbons alternate between the two hub flanges.
    for (let i = 0; i < 16; i++) {
      const z = i % 2 ? 0.032 : -0.032
      const spoke = new T.PlaneGeometry(0.004, 0.314)
      spoke
        .translate(0, 0.157, 0)
        .rotateX(-Math.atan(z / 0.312))
        .translate(0, 0, z)
      p.add(spoke.rotateZ((i * Math.PI) / 8).translate(x, axle, offset), steel)
    }
  }

  if (cargo) {
    wheel(rear, -0.49)
    wheel(rear, 0.49)
    tube(steel, [rear, axle, -0.49], [rear, axle, 0.49], 0.026)
    p.box(0xa57a51, rear, 0.53, 0, 1.06, 0.06, 0.86)
    for (const side of [-1, 1]) {
      p.box(enamel, rear, 0.45, side * 0.35, 1.04, 0.12, 0.04)
      p.box(0x599351, rear + side * 0.24, 0.645, 0, 0.025, 0.17, 0.76)
      p.box(0x599351, rear, 0.645, side * 0.39, 0.51, 0.17, 0.025)
    }

    // Only the shoulders and necks rise above the crate.
    const profile = [
      new T.Vector2(0.059, 0.71),
      new T.Vector2(0.059, 0.8),
      new T.Vector2(0.024, 0.86),
      new T.Vector2(0.022, 0.94),
    ]
    const soda = [0xe78c21, 0x218457, 0xeac742]
    for (let row = 0; row < 3; row++) {
      const x = rear + (row - 1) * 0.15
      for (let i = -2; i <= 2; i++) {
        const z = i * 0.15
        p.add(new T.LatheGeometry(profile, 5).translate(x, 0, z), soda[row])
        p.add(new T.CircleGeometry(0.025, 5).rotateX(-Math.PI / 2).translate(x, 0.94, z), chrome)
      }
    }
  } else {
    wheel(rear, 0)
  }
  wheel(front, 0)

  const crank: Point = [-0.1, 0.315, 0]
  const seat: Point = [-0.24, 0.825, 0]
  const head: Point = [0.37, 0.825, 0]
  const crown: Point = [0.425, 0.69, 0]
  tube(enamel, crank, seat, 0.021)
  tube(enamel, seat, head, 0.019)
  tube(enamel, crank, crown, 0.022)
  tube(enamel, crown, head, 0.027)
  tube(chrome, seat, [-0.27, 0.94, 0], 0.016)
  tube(chrome, head, [0.305, 0.99, 0], 0.018)

  // Broad leather saddle with a narrow nose.
  const saddle = new T.CylinderGeometry(0.1, 0.082, 0.06, 5).rotateY(Math.PI / 2)
  saddle.scale(1.55, 1, 1)
  p.add(saddle.translate(-0.255, 0.95, 0), leather)

  for (const side of [-1, 1]) {
    const z = side * 0.05
    const dropout: Point = [rear, axle, z]
    tube(enamel, dropout, crank, 0.014, 3)
    tube(enamel, cargo ? [-0.49, 0.53, z] : dropout, seat, 0.013, 3)
    const bend: Point = [0.518, 0.448, z]
    tube(enamel, [0.425, 0.69, z], bend, 0.017)
    tube(enamel, bend, [front, axle, z], 0.014)
    tube(steel, [front, axle, z], [0.21, 0.41, z * 0.6], 0.006, 3)

    // Swept-back city bars and rubber grips.
    const rise: Point = [0.34, 1.075, side * 0.16]
    const grip: Point = [0.268, 1.08, side * 0.247]
    tube(chrome, [0.305, 0.99, 0], rise, 0.016)
    tube(chrome, rise, grip, 0.016)
    tube(rubber, grip, [0.137, 1.065, side * 0.27], 0.023)

    if (!cargo) {
      // Rear carrier rails and stays.
      const rail: Point = [-0.842, 0.772, z * 1.5]
      tube(enamel, rail, [-0.23, 0.772, 0], 0.012, 3)
      tube(enamel, dropout, rail, 0.011, 3)
      tube(enamel, dropout, [-0.515, 0.772, z * 0.7], 0.01, 3)
    }
    const px = crank[0] + side * 0.136
    const py = crank[1] + side * 0.087
    tube(chrome, [crank[0], crank[1], side * 0.085], [px, py, side * 0.085], 0.014)
    p.box(rubber, px, py, side * 0.132, 0.082, 0.031, 0.109)
  }
  tube(enamel, [0.425, 0.69, -0.06], [0.425, 0.69, 0.06], 0.023)
  tube(steel, [-0.1, 0.315, -0.09], [-0.1, 0.315, 0.09], 0.029)
  if (!cargo) {
    tube(enamel, [-0.842, 0.772, -0.075], [-0.842, 0.772, 0.075], 0.012)
    tube(steel, [-0.18, 0.325, -0.02], [-0.31, 0.011, -0.28], 0.012)
  }

  // Pressed chain case, tail reflector and dynamo headlamp.
  const cover = new T.Shape()
  cover.moveTo(rear, 0.405)
  cover.lineTo(-0.1, 0.416)
  cover.absarc(-0.1, 0.315, 0.101, Math.PI / 2, -Math.PI / 2, true)
  cover.lineTo(rear, 0.325)
  cover.closePath()
  p.add(new T.ShapeGeometry(cover, 4).translate(0, 0, 0.065), enamel)
  p.box(0xb33429, cargo ? -1.55 : -0.85, cargo ? 0.53 : 0.76, 0, 0.024, 0.052, 0.079)
  tube(steel, head, [0.47, 0.825, 0], 0.049, 6)
  p.add(new T.CircleGeometry(0.049, 6).rotateY(Math.PI / 2).translate(0.47, 0.825, 0), 0xffe6af)
  const geometry = p.merge()
  return cargo ? geometry.translate(0.3, 0, 0) : geometry
}
