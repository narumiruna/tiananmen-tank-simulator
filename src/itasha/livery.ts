import * as T from "three"
import { context2D } from "../dom"
import { blankCanvas, type Design, drawStickers, type Face } from "./design"
import { bodyFaces, localPoint, origin, type Sheet, sheetSize, wrapUV } from "./wrap"

type PaintedMesh = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

function createTexture(sheet: Sheet) {
  const texture = new T.CanvasTexture(blankCanvas(...sheetSize[sheet]))
  texture.flipY = false
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function paint(texture: T.CanvasTexture, design: Design, faces: Face[]) {
  const ctx = context2D(texture.image)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  // Lay down all strokes first so adjacent regions cannot cover a wrapped sticker.
  for (const layer of ["paint", "stickers"] as const) {
    for (const face of faces) {
      const { x, y, sign } = origin(face)
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(sign, sign)
      const panel = design.panels[face]
      if (layer === "paint") ctx.drawImage(panel.paint, 0, 0)
      else drawStickers(ctx, panel.stickers)
      ctx.restore()
    }
  }
  texture.needsUpdate = true
}

function wrap(mesh: PaintedMesh, sheet: Sheet, texture: T.CanvasTexture) {
  const geometry = mesh.geometry.clone()
  const p = geometry.getAttribute("position")
  const uv = new T.BufferAttribute(new Float32Array(p.count * 2), 2)
  for (let i = 0; i < p.count; i++) {
    const [u, v] = wrapUV(sheet, p.getX(i), p.getY(i), p.getZ(i))
    uv.setXY(i, u, v)
  }
  geometry.setAttribute("uv1", uv)
  mesh.geometry = geometry

  // Blend the transparent paint before the original weathering, vertex shading
  // and lighting. The tiled UVs and materials on other moving parts stay intact.
  const material = mesh.material.clone()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.livery = { value: texture }
    shader.vertexShader = `
      #ifndef USE_UV1
        attribute vec2 uv1;
      #endif
      varying vec2 paintUV;
      ${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\npaintUV = uv1;")}`
    shader.fragmentShader = `
      uniform sampler2D livery;
      varying vec2 paintUV;
      ${shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
        vec4 ink = texture2D(livery, paintUV);
        diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb, ink.a);
        #include <map_fragment>
      `,
      )}`
  }
  mesh.material = material
}

export function createLivery(model: T.Group) {
  const originals = new Map<
    PaintedMesh,
    { sheet: Sheet; geometry: T.BufferGeometry; material: T.MeshStandardMaterial }
  >()
  for (const [name, sheet] of [
    ["HullPaint", "body"],
    ["TurretPaint", "upper"],
  ] as const) {
    model.getObjectByName(name)?.traverse((mesh) => {
      if (
        mesh instanceof T.Mesh &&
        (["Sage enamel", "Faded enamel"].includes(mesh.material.name) ||
          (sheet === "body" && mesh.material.name === "Dark green"))
      ) {
        originals.set(mesh, { sheet, geometry: mesh.geometry, material: mesh.material })
      }
    })
  }
  let textures: Record<Sheet, T.CanvasTexture> | undefined
  return {
    point(hit: T.Intersection) {
      const part = originals.get(hit.object as PaintedMesh)
      if (part && hit.uv1) return localPoint(part.sheet, hit.uv1.x, hit.uv1.y)
    },
    clear() {
      if (!textures) return
      for (const [mesh, original] of originals) {
        mesh.material.dispose()
        mesh.geometry.dispose()
        mesh.material = original.material
        mesh.geometry = original.geometry
      }
      textures.body.dispose()
      textures.upper.dispose()
      textures = undefined
    },
    update(design: Design, changed: Face | "all" = "all") {
      if (!textures) {
        textures = { body: createTexture("body"), upper: createTexture("upper") }
        for (const [mesh, { sheet }] of originals) wrap(mesh, sheet, textures[sheet])
        changed = "all"
      }
      if (changed === "all") {
        for (const [mesh, { material }] of originals) {
          if (design.color === null) mesh.material.color.copy(material.color)
          else {
            const tone =
              material.name === "Dark green" ? 0.55 : material.name === "Faded enamel" ? 1.45 : 1.2
            mesh.material.color.set(design.color).multiplyScalar(tone)
          }
        }
      }
      if (changed !== "upper") paint(textures.body, design, bodyFaces)
      if (changed === "all" || changed === "upper") paint(textures.upper, design, ["upper"])
    },
  }
}
