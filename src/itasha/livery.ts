import * as T from "three"
import { context2D } from "../dom"
import {
  blankCanvas,
  type Design,
  drawStickers,
  type Face,
  wheelFaces,
  wheelSize,
  wheelsPerSide,
} from "./design"
import { partGeometry } from "./part-geometry"
import { bodyFaces, localPoint, origin, type Sheet, sheetSize, wrapUV } from "./wrap"

type PaintedMesh = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
const wheelNodes = wheelFaces.map((face) => `W${face.slice(1)}`)
const sheets: Record<Sheet, readonly Face[]> = {
  body: bodyFaces,
  upper: ["upper"],
  barrel: ["barrel"],
  wheels: wheelFaces,
}

function createTexture(sheet: Sheet) {
  const texture = new T.CanvasTexture(blankCanvas(...sheetSize[sheet]))
  texture.flipY = false
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  if (sheet === "barrel") texture.wrapT = T.RepeatWrapping
  return texture
}

function paint(texture: T.CanvasTexture, design: Design, sheet: Sheet) {
  const ctx = context2D(texture.image)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  // Lay down all strokes first so adjacent regions cannot cover a wrapped sticker.
  for (const layer of ["paint", "stickers"] as const) {
    for (const face of sheets[sheet]) {
      const { x, y, sign } = origin(face)
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(sign, sign)
      const panel = design.panels[face]
      if (layer === "paint") ctx.drawImage(panel.paint, 0, 0)
      else {
        if (sheet === "wheels") {
          ctx.beginPath()
          ctx.rect(0, 0, wheelSize, wheelSize)
          ctx.clip()
        }
        drawStickers(ctx, panel.stickers, face === "barrel" ? panel.paint.height : 0)
      }
      ctx.restore()
    }
  }
  texture.needsUpdate = true
}

function shellGeometry(source: T.BufferGeometry, sheet: "body" | "upper") {
  const geometry = source.clone()
  const p = geometry.getAttribute("position")
  const uv = new T.BufferAttribute(new Float32Array(p.count * 2), 2)
  for (let i = 0; i < p.count; i++) {
    const [u, v] = wrapUV(sheet, p.getX(i), p.getY(i), p.getZ(i))
    uv.setXY(i, u, v)
  }
  return geometry.setAttribute("uv1", uv)
}

function wrap(mesh: PaintedMesh, texture: T.CanvasTexture, column: number, night: boolean) {
  // Reuse the first wheel's UVs on each side. Studio meshes supply their
  // column directly, while gameplay draws a whole row of six instances.
  const material = mesh.material.clone()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.livery = { value: texture }
    shader.uniforms.paintOffset = { value: column / wheelsPerSide }
    // Three.js defines USE_INSTANCING only in the vertex shader.
    shader.uniforms.mudTint = { value: mesh.userData.mudTint ?? new T.Vector4(0, 0, 0, 0) }
    shader.vertexShader = `
      #ifndef USE_UV1
        attribute vec2 uv1;
      #endif
      uniform float paintOffset;
      varying vec2 paintUV;
      ${shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        paintUV = uv1 + vec2(paintOffset, 0.0);
        #ifdef USE_INSTANCING
          paintUV.x += float(gl_InstanceID) / ${wheelsPerSide}.0;
        #endif
      `,
      )}`
    shader.fragmentShader = `
      uniform sampler2D livery;
      uniform vec4 mudTint;
      varying vec2 paintUV;
      ${shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
        vec4 ink = texture2D(livery, paintUV);
        ink.rgb = mix(ink.rgb, mudTint.rgb, mudTint.a);
        if (paintUV.x >= 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb, ink.a);
        #include <map_fragment>
      `,
      )}`
    if (night) {
      // Diffuse bounce on the printed layer keeps decals readable in the
      // moonlit shade. Apply it before occlusion, with the same mud tint.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `
        #include <lights_fragment_end>
        if (paintUV.x >= 0.0) reflectedLight.indirectDiffuse += 0.105 * ink.a * ink.rgb;
      `,
      )
    }
  }
  mesh.material = material
}

export function createLivery(model: T.Group, night = false) {
  const originals = new Map<
    PaintedMesh,
    { slot: number; sheet: Sheet; geometry: T.BufferGeometry; material: T.MeshStandardMaterial }
  >()
  function register(mesh: PaintedMesh, sheet: Sheet, slot = 0) {
    originals.set(mesh, { slot, sheet, geometry: mesh.geometry, material: mesh.material })
  }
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
        register(mesh, sheet)
      }
    })
  }
  model.getObjectByName("BarrelPaint")?.traverse((mesh) => {
    if (mesh instanceof T.Mesh && mesh.material.name !== "Charcoal") register(mesh, "barrel")
  })
  for (const node of model.getObjectByName("Hull")?.children ?? []) {
    const slot = wheelNodes.indexOf(node instanceof T.InstancedMesh ? `${node.name}0` : node.name)
    if (slot < 0) continue
    node.traverse((mesh) => {
      if (mesh instanceof T.Mesh) register(mesh, "wheels", slot)
    })
  }
  const textures = new Map<Sheet, T.CanvasTexture>()
  const geometries = new Map<string, T.BufferGeometry>()
  return {
    point(hit: T.Intersection) {
      const part = originals.get(hit.object as PaintedMesh)
      if (!part || !hit.uv1 || hit.uv1.x < 0) return
      const u = hit.uv1.x + (hit.instanceId ?? part.slot % wheelsPerSide) / wheelsPerSide
      return localPoint(part.sheet, u, hit.uv1.y)
    },
    clear() {
      if (!textures.size) return
      for (const [mesh, original] of originals) {
        if (mesh instanceof T.InstancedMesh) original.material.color.copy(mesh.material.color)
        mesh.material.dispose()
        mesh.material = original.material
        mesh.geometry = original.geometry
      }
      for (const geometry of geometries.values()) geometry.dispose()
      geometries.clear()
      for (const texture of textures.values()) texture.dispose()
      textures.clear()
    },
    update(design: Design, changed: Face | "all" = "all") {
      if (!textures.size) {
        for (const [mesh, { sheet, slot, geometry }] of originals) {
          const texture = textures.get(sheet) ?? createTexture(sheet)
          textures.set(sheet, texture)
          const part = sheet === "wheels" ? (slot < wheelsPerSide ? "wheelL0" : "wheelR0") : sheet
          const key = part + geometry.uuid
          let wrapped = geometries.get(key)
          if (!wrapped) {
            wrapped =
              part === "body" || part === "upper"
                ? shellGeometry(geometry, part)
                : partGeometry(geometry, part)
            geometries.set(key, wrapped)
          }
          mesh.geometry = wrapped
          wrap(mesh, texture, slot % wheelsPerSide, night)
        }
        changed = "all"
      }
      if (changed === "all") {
        for (const [mesh, { sheet, material }] of originals) {
          if (sheet !== "body" && sheet !== "upper") continue
          if (design.color === null) mesh.material.color.copy(material.color)
          else {
            const tone =
              material.name === "Dark green" ? 0.55 : material.name === "Faded enamel" ? 1.45 : 1.2
            mesh.material.color.set(design.color).multiplyScalar(tone)
          }
        }
      }
      for (const [sheet, texture] of textures) {
        if (changed === "all" || sheets[sheet].includes(changed)) paint(texture, design, sheet)
      }
    },
  }
}
