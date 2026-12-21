import * as T from "three"
import { context2D } from "./dom"

// Eight 128 px bays per row. Shops take two bays; the last row is flat roofing.
export function facadeAtlas() {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 1024
  const ctx = context2D(canvas)
  let state = 913
  function random() {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
  function rect(x: number, y: number, w: number, h: number, fill: string | CanvasGradient) {
    ctx.fillStyle = fill
    ctx.fillRect(x, y, w, h)
  }
  function fade(y: number, h: number, top: string, bottom: string) {
    const gradient = ctx.createLinearGradient(0, y, 0, y + h)
    gradient.addColorStop(0, top)
    gradient.addColorStop(1, bottom)
    return gradient
  }
  function pier(x: number, w: number, y: number, h: number) {
    rect(x, y, w + 5, h, "#111419")
    rect(x, y, w, h, "#303338")
    rect(x, y, 3, h, "#42464b")
    rect(x + w - 3, y, 3, h, "#1e2125")
    for (let j = y + 21; j < y + h; j += 22) {
      rect(x, j, w, 1, "#191b20")
      rect(x, j + 1, w, 1, "#43464b")
    }
  }
  function glass(x: number, y: number, w: number, h: number, panes: number, light = 0) {
    rect(x - 4, y - 5, w + 8, h + 8, "#0b0e12")
    rect(x - 2, y - 2, w + 4, h + 4, "#34383c")
    const pane =
      light === 2
        ? ["#d99a59", "#653b24"]
        : light === 1
          ? ["#98734b", "#35231f"]
          : ["#19212c", "#06080b"]
    rect(x, y, w, h, fade(y, h, pane[0], pane[1]))
    // The unused alpha channel masks sky reflections, not wall opacity.
    if (!light) {
      ctx.globalCompositeOperation = "destination-out"
      rect(x, y, w, h, "#0008")
      ctx.globalCompositeOperation = "source-over"
    }
    const sash = y + Math.floor(h * 0.29)
    for (let j = 0; j < panes; j++) {
      const left = Math.round(x + (j * w) / panes)
      const blind = Math.floor(random() * (h - 7))
      if (random() < 0.56) {
        rect(left, y, w / panes, blind, light ? "#553021b0" : "#55534f47")
        for (let k = 2; k < blind; k += 3) rect(left, y + k, w / panes, 1, "#0e090841")
      }
      rect(left, y, w / panes, h, `rgba(0,0,0,${random() * 0.55})`)
      rect(left, y, 3, h, "#0c1014")
      rect(left + 3, y, 1, h, "#4f525486")
    }
    rect(x, sash, w, 3, "#0b1016")
    rect(x, sash + 3, w, 1, "#45474b")
    rect(x, y, w, 12, fade(y, 12, "#07090dbb", "#07090d00"))
  }
  function condenser(x: number, y: number) {
    rect(x + 3, y + 4, 32, 20, "#090a0da1")
    rect(x, y, 31, 19, "#4e5150")
    rect(x, y, 31, 2, "#797973")
    rect(x + 22, y + 5, 7, 3, "#532f2a")
    ctx.fillStyle = "#10141b"
    ctx.beginPath()
    ctx.arc(x + 11, y + 10, 8, 0, 2 * Math.PI)
    ctx.fill()
    for (let k = 4; k < 19; k += 2) rect(x + k, y + 3, 1, 14, "#64645c96")
  }

  // Stone colonnades, older brick walk-ups and ribbon-window offices.
  for (let style = 0; style < 3; style++) {
    for (let i = 0; i < 8; i++) {
      ctx.setTransform(1, 0, 0, 1, i * 128, style * 128)
      if (style === 0) {
        rect(0, 0, 128, 128, "#292b2e")
        rect(23, 0, 93, 128, "#1c1f22")
        rect(29, 4, 81, 20, fade(4, 20, "#3e4043", "#242529"))
        rect(32, 6, 75, 14, "#24272a")
        rect(34, 8, 71, 12, "#303236")
        pier(0, 20, 0, 128)
      } else if (style === 1) {
        rect(0, 0, 128, 128, "#232225")
        for (let y = 0; y < 128; y += 8) {
          for (let x = y % 16 ? -8 : 0; x < 128; x += 16) {
            const left = Math.max(0, x)
            rect(left, y, Math.min(128, x + 15) - left, 7, random() < 0.6 ? "#372e2d" : "#302a2c")
          }
        }
        rect(2, 0, 6, 128, "#101316")
        rect(2, 0, 2, 128, "#444142")
      } else {
        rect(0, 0, 128, 128, "#262c32")
        rect(0, 4, 128, 20, fade(4, 20, "#121920", "#282e33"))
        rect(0, 25, 128, 3, "#515762")
        rect(0, 106, 128, 20, "#19212a")
      }
      const x = [35, 23, 6][style]
      const w = [68, 81, 116][style]
      glass(x, 33, w, 64, style === 2 ? 4 : 3, Math.max(0, i - 5))
      rect(x - 6, 101, w + 12, 14, fade(101, 14, "#04060ad4", "#04060a00"))
      rect(x - 6, 98, w + 12, 3, "#585957")
      for (let j = 0; j < 12; j++) rect(x + random() * w, 102, 1, 24 * random(), "#0807074d")
      if (style === 1 && (i === 1 || i === 6)) condenser(86, 103)
    }
  }

  const names = [
    "东华照相馆",
    "京北五金",
    "丰年粮店",
    "",
    "同安药房",
    "永顺饭庄",
    "百货商店",
    "",
    "春晖旅社",
    "红星印刷厂",
    "民生副食",
    "长宁书店",
  ]
  const enamel = ["#373939", "#512622", "#263845", "#2d3034", "#193a39", "#481f1e"]
  for (let i = 0; i < 16; i++) {
    ctx.setTransform(1, 0, 0, 1, (i % 4) * 256, (3 + Math.floor(i / 4)) * 128)
    rect(0, 0, 256, 128, "#282a2d")
    rect(0, 109, 256, 19, "#191b1e")
    const entry = i % 2 ? 35 : 159
    const shop = i % 2 ? 103 : 21
    if (i === 12 || i === 15) {
      glass(25, 49, 117, 34, 5)
      condenser(192, 30)
    } else if (i === 13 || i === 14) {
      glass(21, 32, 208, 75, 8)
      if (i === 14) {
        rect(64, 35, 122, 89, "#0d1014")
        glass(70, 39, 110, 78, 4)
        for (const x of [120, 132]) rect(x, 74, 2, 26, "#676562")
        rect(55, 121, 140, 3, "#514f4c")
        rect(45, 125, 160, 3, "#36373b")
      }
      rect(0, 17, 256, 13, "#10161d")
      rect(0, 15, 256, 3, "#4d5559")
    } else {
      if (i % 3 === 0 || i === 8) glass(shop, 41, 130, 66, 5)
      else {
        rect(shop, 40, 130, 80, fade(40, 80, "#0e1013", "#383c40"))
        for (let y = 44; y < 119; y += 4) rect(shop, y, 130, 2, "#0d101575")
        rect(shop, 119, 130, 3, "#0a0c0e")
      }
      glass(entry, 41, 60, 77, 2)
      for (const x of [entry + 26, entry + 36]) rect(x, 84, 2, 15, "#67615a")
      rect(entry - 6, 121, 72, 3, "#5b5956")
      rect(entry - 10, 125, 80, 3, "#36373b")
    }
    pier(0, 14, 0, 128)
    pier(237, 14, 0, 128)
    rect(0, 30, 256, 34, fade(30, 34, "#050609ed", "#05060900"))
    if (names[i]) {
      rect(8, 3, 240, 32, "#131517")
      rect(10, 4, 236, 28, enamel[i % 6])
      rect(10, 4, 236, 1, "#6e6355")
      ctx.font = "bold 22px 'Songti SC', SimSun, serif"
      ctx.textAlign = "center"
      const label = names[i].split("").join(" ")
      ctx.fillStyle = "#110e10"
      ctx.fillText(label, 129, 28)
      ctx.fillStyle = i % 2 ? "#96714f" : "#868276"
      ctx.fillText(label, 128, 26)
      for (let j = 0; j < 170; j++)
        rect(11 + random() * 231, 6 + random() * 22, 1, random() * 5, "#17161779")
    }
    if (i === 3 || i === 9) {
      // Timber barricade across the broken shopfront.
      ctx.save()
      ctx.translate(shop + 65, i === 3 ? 75 : 67)
      for (const tilt of i === 3 ? [-0.28, 0.32] : [-0.04, 0.08]) {
        ctx.rotate(tilt)
        rect(-68, -2, 136, 13, "#09090b")
        rect(-68, -5, 136, 11, "#493a30")
        rect(-68, -5, 136, 1, "#73604f")
        for (const x of [-61, 61]) rect(x, -2, 2, 2, "#17191b")
        ctx.rotate(-tilt)
        if (i === 9) ctx.translate(0, 20)
      }
      ctx.restore()
    }
    // Torn notices on the jambs and closed shutters.
    for (let j = 0; j < i % 5; j++) {
      const x = Math.floor(random() * 13 + (i % 2 ? 15 : 215))
      const y = Math.floor(63 + random() * 27)
      rect(x, y, 9, 12, j % 2 ? "#685d4f" : "#522b27")
      for (let k = 3; k < 10; k += 2) rect(x + 1, y + k, 7, 1, "#282527")
    }
  }

  for (let i = 0; i < 8; i++) {
    ctx.setTransform(1, 0, 0, 1, i * 128, 896)
    rect(0, 0, 128, 128, "#34383d")
    for (let x = 0; x < 128; x += 16) {
      rect(x, 0, 1, 128, "#24272b")
      rect(x, random() * 126, 16, 1, "#272a2f")
    }
    if (i === 0) {
      rect(28, 55, 71, 4, "#12161b")
      rect(28, 52, 71, 3, "#616266")
      condenser(37, 57)
      condenser(71, 57)
    } else if (i < 3) {
      rect(29, 44, 64, 46, "#12161bd0")
      rect(36, 36, 60, 42, "#16191e")
      rect(38, 37, 56, 34, "#686967")
      for (let j = 0; j < 6; j++) rect(40, 39 + j * 5, 52, 3, "#282d35")
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  map.anisotropy = 2
  map.colorSpace = T.SRGBColorSpace
  return map
}
