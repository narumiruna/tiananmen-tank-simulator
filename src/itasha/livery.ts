import * as T from "three"
import { blankCanvas, compose, type Design, dimensions, type Face, faces } from "./design"

// The stock model tiles its weathering UVs and shares enamel with moving parts.
// Mount printable panels in local coordinates with one full UV rectangle each.
function panel(face: Face, patina: T.Texture) {
  const width = face === "top" ? 2.04 : 5.54
  const [w, h] = dimensions[face]
  const height = (width * h) / w
  const texture = new T.CanvasTexture(blankCanvas(w, h))
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const frame = new T.Mesh(
    new T.BoxGeometry(width + 0.05, height + 0.05, 0.06),
    new T.MeshStandardMaterial({ color: 0x354049, roughness: 0.65 }),
  )
  const print = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshStandardMaterial({
      map: texture,
      bumpMap: patina,
      bumpScale: 0.002,
      roughness: 0.76,
    }),
  )
  print.position.z = 0.034
  print.receiveShadow = frame.receiveShadow = true
  frame.add(print)
  if (face === "top") {
    frame.rotation.x = -Math.PI / 2
    frame.position.set(0, 1.735, 2.24)
  } else {
    const sign = face === "left" ? -1 : 1
    frame.rotation.y = (sign * Math.PI) / 2
    frame.position.set(sign * 1.76, 1.16, 0)
  }
  return {
    frame,
    texture,
    dispose() {
      texture.dispose()
      for (const mesh of [frame, print]) {
        mesh.material.dispose()
        mesh.geometry.dispose()
      }
    },
  }
}

export function createLivery(model: T.Group, patina: T.Texture) {
  const body = model.getObjectByName("Hull")
  if (!body) throw new Error("Missing body")
  const paints = new Map<T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>, T.MeshStandardMaterial>()
  for (const name of ["HullPaint", "TurretPaint"]) {
    model.getObjectByName(name)?.traverse((mesh) => {
      if (mesh instanceof T.Mesh && ["Sage enamel", "Faded enamel"].includes(mesh.material.name)) {
        paints.set(mesh, mesh.material)
      }
    })
  }
  const panels = new Map<Face, ReturnType<typeof panel>>()
  function clear() {
    for (const [mesh, original] of paints) {
      if (mesh.material === original) continue
      mesh.material.dispose()
      mesh.material = original
    }
    for (const { frame, dispose } of panels.values()) {
      frame.removeFromParent()
      dispose()
    }
    panels.clear()
  }
  return {
    clear,
    update(design: Design, changed: Face | "all" = "all") {
      if (changed === "all") {
        for (const [mesh, original] of paints) {
          if (mesh.material === original) mesh.material = original.clone()
          mesh.material.color
            .set(design.color)
            .multiplyScalar(original.name === "Faded enamel" ? 1.45 : 1.2)
        }
      }
      for (const face of faces) {
        if (changed !== "all" && face !== changed) continue
        let item = panels.get(face)
        if (!item) {
          item = panel(face, patina)
          body.add(item.frame)
          panels.set(face, item)
        }
        compose(design, face, item.texture.image)
        item.texture.needsUpdate = true
      }
    },
  }
}
