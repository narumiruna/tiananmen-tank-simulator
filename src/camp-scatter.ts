import * as T from "three"
import { parts } from "./camp-parts"

function papers({ add }: ReturnType<typeof parts>) {
  return (x: number, z: number, angle: number, w: number, d: number, curl = 0, printed = false) => {
    function panel(
      color: number,
      width: number,
      depth: number,
      offset: number,
      y: number,
      tilt = 0,
    ) {
      const sheet = new T.PlaneGeometry(width, depth)
      sheet.rotateX(-Math.PI / 2 - tilt).translate(0, y, offset)
      add(sheet.rotateY(angle).translate(x, 0.004, z), color)
    }
    const ivory = printed ? 0xfff3d8 : 0xebdfc6
    panel(ivory, w, d, 0, 0)
    if (curl) panel(ivory, w, 0.05, d / 2 + 0.025 * Math.cos(curl), 0.025 * Math.sin(curl), curl)
    if (printed) {
      panel(0xab3225, w * 0.82, 0.035, -d * 0.31, 0.002)
      for (const row of [-0.1, 0, 0.1, 0.21]) panel(0x53483f, w * 0.72, 0.009, d * row, 0.002)
    }
  }
}

export function bambooGeometry() {
  const pile = parts()
  const straw = 0xd7aa60
  const cane = 0xa27641
  const dark = 0x795130
  function pole(
    color: number,
    x: number,
    y: number,
    z: number,
    length: number,
    angle: number,
    r: number,
    joint = false,
  ) {
    function section(radius: number, size: number, offset: number, band: boolean) {
      const shape = new T.CylinderGeometry(radius, radius, size, 5, 1, band)
      shape
        .rotateZ(Math.PI / 2)
        .translate(offset, 0, 0)
        .rotateY(angle)
      pile.add(shape.translate(x, y, z), band ? dark : color)
    }
    section(r, length, 0, false)
    if (joint) {
      section(r + 0.003, 0.022, -0.43, true)
      section(r + 0.003, 0.022, 0.31, true)
    }
  }
  pole(dark, -0.16, 0.031, -0.39, 2.75, 0.25, 0.032)
  pole(cane, 0.29, 0.031, 0.17, 2.52, -0.42, 0.032)
  pole(straw, -0.34, 0.029, 0.34, 2.34, 0.32, 0.03)
  pole(cane, 0.18, 0.034, -0.08, 2.79, 0.08, 0.035)
  pole(dark, -0.81, 0.058, 0.12, 1.59, -0.95, 0.021)
  pole(cane, -0.04, 0.081, 0.18, 3.04, 0.14, 0.031)
  pole(straw, 0.1, 0.084, -0.16, 2.91, -0.26, 0.026)
  pole(dark, 0.62, 0.09, -0.05, 1.97, 0.81, 0.024)
  pole(straw, -0.13, 0.11, -0.32, 2.74, 0.05, 0.029, true)
  pole(cane, -0.39, 0.127, 0.1, 2.27, 0.59, 0.028)
  pole(straw, 0.21, 0.137, 0.32, 2.51, -0.21, 0.022, true)
  pole(dark, 0.04, 0.145, -0.04, 2.86, 0.23, 0.026)
  pole(cane, -0.28, 0.164, -0.13, 2.54, -0.34, 0.024)
  pole(straw, 0.12, 0.182, 0.07, 2.87, -0.08, 0.027, true)
  pole(cane, -0.46, 0.202, 0.04, 1.78, 0.48, 0.021)
  pole(straw, 0.32, 0.218, -0.07, 2.19, 0.2, 0.019)

  function twine(x: number, z: number, angle: number) {
    const path = new T.CatmullRomCurve3([
      new T.Vector3(-0.23, 0.06, -0.46),
      new T.Vector3(0, 0.24, 0),
      new T.Vector3(0.14, 0.245, 0.11),
      new T.Vector3(0.13, 0.226, -0.05),
      new T.Vector3(0, 0.22, 0.02),
      new T.Vector3(0.06, 0.16, 0.32),
      new T.Vector3(-0.12, 0.012, 0.56),
    ])
    pile.add(new T.TubeGeometry(path, 12, 0.009, 3).rotateY(angle).translate(x, 0, z), 0xe6d3a0)
  }
  twine(-0.55, 0.06, -0.28)
  twine(0.57, -0.09, 2.93)
  const paper = papers(pile)
  paper(-0.69, 0.65, -0.54, 0.22, 0.25, 0.6)
  paper(0.26, -0.62, 0.28, 0.19, 0.24)
  paper(0.79, 0.53, 1.1, 0.09, 0.15)
  paper(-1.28, -0.42, -0.71, 0.16, 0.21)
  const geometry = pile.merge()
  geometry.computeBoundingBox()
  if (geometry.boundingBox) geometry.translate(0, -geometry.boundingBox.min.y, 0)
  return geometry
}

export function leafletsGeometry() {
  const cluster = parts()
  const paper = papers(cluster)
  paper(-1.08, 0.27, -0.57, 0.18, 0.26, 0.7)
  paper(-0.88, -0.41, 0.45, 0.09, 0.16)
  paper(-0.68, 0.1, 1.12, 0.24, 0.3, 0.52, true)
  paper(-0.49, 0.52, 0.16, 0.16, 0.23)
  paper(-0.38, -0.23, -0.6, 0.21, 0.27, 0.86)
  paper(-0.24, 0.19, 0.43, 0.12, 0.16)
  paper(-0.11, -0.65, 0.31, 0.09, 0.18)
  paper(0.02, -0.09, -0.18, 0.23, 0.32, 0.71, true)
  paper(0.16, 0.39, -1.05, 0.2, 0.27, 0.38)
  paper(0.28, -0.42, 0.84, 0.17, 0.24)
  paper(0.47, 0.03, 0.62, 0.1, 0.13)
  paper(0.58, 0.66, -0.64, 0.08, 0.13)
  paper(0.76, -0.23, -0.52, 0.21, 0.31, 0.77)
  paper(1.02, 0.31, 1.35, 0.15, 0.19)
  paper(1.15, -0.55, 0.46, 0.06, 0.11)
  return cluster.merge()
}
