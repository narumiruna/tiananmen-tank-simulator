import * as T from "three"
import { campSize } from "./camp-layout"
import { parts } from "./camp-parts"

export function campMaterial(map: T.Texture | undefined, clock: T.Uniform<number>) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    map: map ?? null,
    roughness: 0.91,
    side: T.DoubleSide,
  })
  if (!map) return material
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = clock
    // Only printed cloth above the last atlas row moves. Stop as the pole falls.
    shader.vertexShader = `uniform float wind;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      `
      #include <begin_vertex>
      if (uv.y > 0.125) {
        float freeEnd = uv.y < 0.5 ? fract(uv.x * 2.) : sin(uv.x * 3.14159);
        float phase = position.x * 3.4 + position.y * 1.8 + batchingMatrix[3].x - wind * 3.;
        float sway = freeEnd * smoothstep(0., 1., batchingMatrix[1].y);
        transformed.z += sway * (0.13 * sin(phase) + 0.07 * cos(0.53 * phase));
        transformed.y += sway * 0.065 * cos(phase);
      }
    `,
    )}`
    // Each side of a sign reads left-to-right, even when viewed from the gate.
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      vec2 printUV = vMapUv;
      if (!gl_FrontFacing && printUV.y > 0.125) {
        float columns = printUV.y > 0.5 ? 1. : 2.;
        printUV.x += (1. - 2. * fract(printUV.x * columns)) / columns;
      }
      diffuseColor *= texture2D(map, printUV);
    `,
    )
  }
  return material
}

// The first four atlas rows are banners, followed by three pairs of school flags.
export function clothGeometry(kind: "banner" | "aid" | "flag", print: number) {
  const p = parts()
  const flag = kind === "flag"
  const width = flag ? 2.2 : campSize[kind][0]
  const height = flag ? 4.25 + 0.47 * Math.sin(print * 4) : kind === "aid" ? 2.72 : 3.3
  const fabric = flag ? 1.31 : 0.97
  const start = flag ? 0 : -width / 2
  for (const x of flag ? [0] : [start, -start]) {
    p.rod(0xc29c6d, [x, 0, 0], [x, height, 0], 0.039)
    for (const y of [height - 0.13, height - fabric - 0.06])
      p.rod(0xe8d8b1, [x, y - 0.03, 0], [x, y + 0.03, 0], 0.052)
  }
  const cloth = new T.PlaneGeometry(1, 1, 16, 4)
  const { position, uv } = cloth.attributes
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i)
    const v = uv.getY(i)
    const sag = flag ? u : Math.sin(Math.PI * u)
    const wave = Math.sin(u * 13 + 2 * v + print)
    const y = height - 0.09 - (1 - v) * fabric - sag * (0.32 + 0.08 * wave)
    const fold = (flag ? 0.24 : 0.13) * sag * wave
    position.setXYZ(i, start + width * u, y, fold)
    const row = flag ? 4 + Math.floor(print / 2) : print
    const col = flag ? print % 2 : 0
    uv.setXY(i, (col + 0.012 + u * 0.976) / (flag ? 2 : 1), 1 - (row + 0.03 + (1 - v) * 0.94) / 8)
  }
  cloth.computeVertexNormals()
  p.add(cloth, 0xffffff, true)
  return p.merge()
}

export function stripedBarrier() {
  const p = parts()
  for (const x of [-1.29, 1.29]) {
    for (let i = 0; i < 5; i++) {
      const width = 0.62 - 0.056 * i
      p.box(i % 2 ? 0xcb4938 : 0xdfd7bd, x, 0.075 + 0.15 * i, 0, width, 0.15, width)
    }
  }
  p.box(0xb44531, 0, 0.56, 0, 3.2, 0.083, 0.08)
  p.box(0xd2c3a8, 0, 0.36, 0, 2.76, 0.054, 0.05)
  return p.merge()
}

// White looped lane dividers on broad weighted feet, rather than modern crowd fencing.
export function dividerGeometry() {
  const p = parts()
  const paint = 0xe7dfce
  p.box(paint, 0, 0.22, 0, 3.2, 0.083, 0.075)
  for (const x of [-1.53, 1.53]) {
    p.box(0x807973, x, 0.065, 0, 0.24, 0.13, 0.62)
    p.box(paint, x, 0.59, 0, 0.085, 0.98, 0.085)
    p.box(0xd36043, x, 0.91, 0, 0.093, 0.11, 0.093)
  }
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.33
    for (const s of [-1, 1]) p.box(paint, x + s * 0.14, 0.56, 0, 0.034, 0.68, 0.034)
    p.add(new T.TorusGeometry(0.14, 0.021, 4, 6, Math.PI).translate(x, 0.9, 0), paint)
  }
  return p.merge()
}
