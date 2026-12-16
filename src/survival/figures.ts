import type { Enemy } from "./run"

// Model coordinates: feet at y=0, looking along +Z. The whole crowd shares
// bevelled solids, tailored panels, tapered spikes and luminous inlays.
export type Part = (
  color: number,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  pitch?: number,
  roll?: number,
) => void

const palette = {
  // Skin, uniform, luminous accent, step frequency
  walker: [0x72d2a0, 0x37638d, 0xffda47, 5],
  runner: [0x91c6ab, 0xe43236, 0xffd442, 11],
  brute: [0xb09bdb, 0x195eb1, 0xff5983, 4],
  exploder: [0xf99835, 0xff641f, 0xffef60, 6],
  spitter: [0xaad65c, 0x14a198, 0xc3ff24, 5.5],
}
const ink = 0x1c1e34
const ivory = 0xffe7b0
const gold = 0xffb526

export function size(enemy: Enemy) {
  const build = enemy.kind === "brute" ? 1.25 : enemy.kind === "runner" ? 0.93 : 1
  return build * (enemy.major ? 2.55 : enemy.boss ? 1.85 : 1)
}

export function drawEnemy(
  enemy: Enemy,
  time: number,
  offset: number,
  solid: Part,
  panel: Part,
  spike: Part,
  light: Part,
  fall = 0,
) {
  const { kind, boss } = enemy
  const [skin, uniform, glow, beat] = palette[kind]
  const coat = kind === "walker" && Math.sin(offset) < 0 ? 0x677448 : uniform
  const heavy = kind === "brute"
  const quick = kind === "runner"
  const round = kind === "exploder"
  const acid = kind === "spitter"
  const width = heavy ? 1.23 : round ? 1.05 : quick ? 0.59 : 0.76
  const phase = time * beat + offset
  const step = Math.cos(phase) * (1 - fall)
  const swing = Math.sin(phase) * (1 - fall)
  const hip = 0.88 + (quick ? 0.11 : 0.055) * swing * swing - 0.63 * fall
  const shoulder = hip + (quick ? 0.49 : 0.63)
  const head = shoulder + (heavy ? 0.26 : 0.43)
  const lean = (quick ? 0.61 : heavy ? 0.4 : 0.31) * (1 - fall)
  const sway = (quick ? 0.05 : 0.1) * step
  const white = 0xfaf2d9
  const trousers = round || acid ? ink : coat

  // Bent knees, planted heel, and a longer, uneven reach on the shamblers.
  function limb(
    color: number,
    x: number,
    y: number,
    z: number,
    endY: number,
    endZ: number,
    w: number,
    spread = 0,
  ) {
    const dy = y - endY
    const dz = z - endZ
    const length = Math.hypot(dy, dz, spread)
    const pitch = Math.atan2(dz, dy)
    const roll = spread ? Math.asin(spread / length) : 0
    solid(color, x + spread / 2, y - dy / 2, z - dz / 2, w, length + 0.1, w, pitch, roll)
  }
  for (let side = -1; side <= 1; side += 2) {
    const stride = step * side
    const lift = Math.max(0, side * swing) * (quick ? 0.35 : 0.15)
    const foot = stride * (quick ? 0.56 : 0.32) + (0.8 + side * 0.09) * fall
    const knee = foot / 2 + 0.12 + 0.65 * lift
    // The knees buckle before the legs settle flat.
    const kneeY = 0.48 + lift - (0.28 + side * 0.05) * fall * fall
    const leg = (heavy ? 0.25 : 0.16) * side
    const thickness = heavy ? 0.35 : 0.23
    limb(trousers, leg, hip, 0, kneeY, knee, thickness + 0.055)
    limb(trousers, leg, kneeY, knee, 0.14 + lift, foot, thickness)
    solid(quick ? white : ink, leg, 0.11 + lift, foot + 0.08, thickness + 0.05, 0.23, 0.46)
    if (quick) {
      limb(white, leg + side * 0.13, hip, 0, kneeY, knee, 0.075)
      limb(white, leg + side * 0.104, kneeY, knee, 0.14 + lift, foot, 0.073)
    }
  }

  // Rotate the entire upper model, including boss details, about the hips.
  if (fall) {
    const angle = (-fall * Math.PI) / 2
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const tip =
      (part: Part): Part =>
      (color, x, y, z, w, h, d, pitch = 0, roll) => {
        const up = hip + (y - hip) * c - z * s
        const forward = (y - hip) * s + z * c
        part(color, x, up, forward, w, h, d, pitch + angle, roll)
      }
    solid = tip(solid)
    panel = tip(panel)
    spike = tip(spike)
    light = tip(light)
  }

  for (let side = -1; side <= 1; side += 2) {
    const stride = step * side
    const arm = width * 0.56 * side + sway * 0.5
    const spread = side * 0.27 * fall
    const elbowY = shoulder - (kind === "walker" ? 0.16 + side * 0.1 : 0.35)
    const elbowZ = (quick ? -stride * 0.4 : 0.36 - stride * 0.1) * (1 - fall)
    const reach =
      (quick ? 0.28 - stride * 0.56 : heavy ? 0.57 - stride * 0.32 : 0.79 - stride * 0.16) *
      (1 - fall)
    const wrist = elbowY + (quick ? -stride * 0.35 : heavy ? -0.36 : stride * 0.17)
    const sleeve = heavy ? white : coat
    const forearm = quick ? coat : skin
    limb(sleeve, arm, shoulder, lean * 0.44, elbowY, elbowZ, heavy ? 0.52 : 0.28, spread)
    limb(forearm, arm + spread, elbowY, elbowZ, wrist, reach, heavy ? 0.5 : 0.21, spread)
    if (quick) {
      limb(white, arm + side * 0.122, shoulder, lean * 0.44, elbowY, elbowZ, 0.08, spread)
      limb(white, arm + side * 0.092 + spread, elbowY, elbowZ, wrist, reach, 0.077, spread)
    }
    const fist = heavy ? 0.61 : 0.27
    solid(skin, arm + 2 * spread, wrist - 0.07, reach, fist, fist * 1.12, fist, -0.36)
    if (boss) {
      solid(ink, arm, shoulder + 0.04, 0.13, 0.59, 0.47, 0.63)
      spike(gold, arm + side * 0.13, shoulder + 0.37, 0.11, 0.23, 0.48, 0.25, 0, -side * 0.64)
      light(glow, arm, shoulder + 0.02, 0.44, 0.25, 0.08, 0.05)
    }
  }

  const front = lean * 0.31 + 0.275
  solid(trousers, 0, hip, 0.09, width * 0.8, 0.37, 0.46)
  panel(heavy ? white : coat, 0, hip + 0.31, front - 0.27, width * 0.87, 0.81, 0.54)
  solid(coat, sway, shoulder + 0.065, lean * 0.58, 0.57, 0.24, 0.5)

  solid(skin, sway, head, lean, 0.68, 0.68, 0.6, 0.09, -sway)
  solid(ink, sway, head - 0.22, lean + 0.21, 0.48, 0.21, 0.28)
  solid(skin, sway, head - 0.33, lean + 0.21, 0.5, 0.13, 0.3, 0.14, 0.1)
  for (let side = -1; side <= 1; side += 2) {
    const eye = sway + side * 0.149
    solid(ink, eye, head - 0.012, lean + 0.23, 0.282, 0.229, 0.22, 0, side * 0.27)
    light(
      glow,
      eye,
      head - 0.012,
      lean + 0.336,
      0.155,
      side < 0 ? 0.09 : 0.073,
      0.039,
      0,
      side * 0.23,
    )
    spike(ivory, sway + side * 0.125, head - 0.19, lean + 0.34, 0.086, 0.12, 0.07, Math.PI)
  }

  // Post-1949 everyday dress, from Zhongshan work jackets to insulated delivery packs.
  if (kind === "walker") {
    solid(coat, sway, head + 0.29, lean, 0.79, 0.35, 0.71, -0.1)
    solid(ink, sway, head + 0.19, lean, 0.76, 0.1, 0.69)
    solid(coat, sway, head + 0.18, lean + 0.27, 0.7, 0.075, 0.52, 0.09)
    panel(ink, 0, hip + 0.32, front, 0.037, 0.75, 0.02)
    for (let i = 0; i < 5; i++)
      panel(gold, 0, hip + 0.015 + i * 0.144, front + 0.02, 0.04, 0.04, 0.02)
    for (let side = -1; side <= 1; side += 2) {
      for (const y of [hip + 0.09, hip + 0.45]) {
        panel(coat, side * 0.185, y, front, 0.22, 0.22, 0.065)
        panel(ink, side * 0.185, y + 0.069, front + 0.041, 0.225, 0.048, 0.03)
      }
    }
  } else if (quick) {
    solid(ink, sway, head + 0.29, lean - 0.09, 0.76, 0.36, 0.72, -0.19)
    solid(white, sway, head + 0.15, lean, 0.71, 0.11, 0.69)
    panel(white, 0, hip + 0.3, front, 0.035, 0.75, 0.03)
    for (let side = -1; side <= 1; side += 2)
      panel(white, side * 0.13, hip + 0.39, front, 0.3, 0.096, 0.05, 0, side * 0.51)
  } else if (heavy) {
    solid(gold, sway, head + 0.28, lean, 0.88, 0.49, 0.82)
    solid(gold, sway, head + 0.14, lean + 0.06, 0.99, 0.091, 0.96)
    solid(gold, sway, head + 0.34, lean, 0.17, 0.5, 0.81)
    panel(coat, 0, hip + 0.15, front - 0.26, 1.09, 0.48, 0.58)
    panel(0x13477c, 0, hip + 0.19, front + 0.04, 0.4, 0.26, 0.05)
    for (let side = -1; side <= 1; side += 2) {
      panel(coat, side * 0.34, hip + 0.51, front - 0.26, 0.14, 0.45, 0.58)
      panel(gold, side * 0.34, hip + 0.4, front + 0.05, 0.09, 0.08, 0.04)
    }
  } else if (round) {
    solid(coat, sway, head + 0.26, lean, 0.75, 0.34, 0.69)
    panel(coat, sway, head + 0.15, lean + 0.27, 0.64, 0.046, 0.44)
    for (const y of [hip + 0.02, hip + 0.21]) panel(white, 0, y, front - 0.27, 0.94, 0.093, 0.58)
    for (let side = -1; side <= 1; side += 2) {
      panel(0xe5ff62, side * 0.27, hip + 0.49, front - 0.27, 0.11, 0.47, 0.58)
      solid(0xda3816, side * 0.55, shoulder + 0.27, -0.24, 0.64, 0.78, 0.62)
      solid(skin, side * 0.68, shoulder + 0.29, -0.04, 0.44, 0.5, 0.48)
      light(glow, side * 0.69, shoulder + 0.33, 0.18, 0.15, 0.15, 0.062, 0, Math.PI / 4)
    }
  } else if (acid) {
    solid(gold, sway, head + 0.23, lean, 0.81, 0.54, 0.79)
    solid(ink, sway, head + 0.12, lean + 0.09, 0.81, 0.1, 0.88)
    panel(gold, 0, hip + 0.61, -0.5, 1.14, 1.18, 0.72)
    panel(ink, 0, hip + 1.05, -0.5, 1.16, 0.09, 0.74)
    panel(coat, 0, hip + 0.42, -0.5, 1.16, 0.17, 0.74)
    for (let side = -1; side <= 1; side += 2)
      panel(gold, side * 0.21, hip + 0.32, front, 0.09, 0.75, 0.05)
    solid(ink, sway, head - 0.24, lean + 0.33, 0.46, 0.46, 0.27)
    light(glow, sway, head - 0.26, lean + 0.46, 0.22, 0.21, 0.047, 0, Math.PI / 4)
    light(glow, sway + 0.065, head - 0.48, lean + 0.45, 0.05, 0.24, 0.046)
  }

  if (!boss) return
  // Boss crests extend above the horde and read from the overhead view too.
  for (let side = -1; side <= 1; side += 2) {
    if (boss === "king") {
      for (let i = 0; i < 3; i++) {
        const x = side * (0.58 + i * 0.23)
        const y = head + 0.32 - i * 0.24
        solid(0x186952, x, y, -0.35, 0.31, 1.18, 0.34, -0.21, -side * (0.32 + i * 0.31))
        solid(gold, x + side * (0.11 + i * 0.1), y + 0.31, -0.41, 0.2, 0.37, 0.33)
      }
    } else if (boss === "behemoth" || boss === "alpha") {
      const tilt = boss === "alpha" ? -1.06 : 0.32
      solid(ivory, side * 0.41, head + 0.19, lean, 0.25, 0.6, 0.24, tilt, -side * 1.13)
      spike(
        ivory,
        side * 0.67,
        head + (boss === "alpha" ? 0.42 : 0.54),
        lean + Math.sin(tilt) * 0.5,
        0.23,
        0.84,
        0.25,
        tilt,
        -side * 0.14,
      )
    } else if (boss === "mother") {
      solid(0x773068, side * 0.79, head, -0.39, 0.79, 1.92, 0.37, -0.22, -side * 0.57)
      solid(gold, side * 0.99, head + 0.32, -0.27, 0.44, 0.45, 0.2)
      spike(ink, side * 0.23, head + 0.48, lean, 0.14, 0.82, 0.14, -0.36, -side * 0.46)
    } else if (boss === "abomination") {
      solid(skin, side * 0.61, head + 0.27, -0.085, 0.54, 0.65, 0.53)
      solid(ink, side * 0.61, head + 0.3, 0.16, 0.4, 0.23, 0.1)
      light(glow, side * 0.61, head + 0.3, 0.21, 0.26, 0.09, 0.05)
      limb(skin, side * 1.01, shoulder + 0.08, 0, head + 0.6, -0.24, 0.37)
      solid(ink, side * 1.01, head + 0.62, -0.21, 0.47, 0.52, 0.48)
    } else if (boss === "toxic" || boss === "plague") {
      for (let i = 0; i < (boss === "plague" ? 4 : 2); i++) {
        const x = side * (0.53 + i * 0.21)
        const y = head + 0.43 - i * 0.18
        solid(coat, x, y - 0.34, -0.32, 0.23, 0.95, 0.25, 0, -side * 0.43)
        solid(glow, x + side * 0.15, y, -0.32, 0.43, 0.46, 0.43)
      }
    } else {
      const color = boss === "mega" ? 0xfe5717 : boss === "mutant" ? 0x47effb : ivory
      for (let i = 0; i < 4; i++)
        spike(
          color,
          side * (0.23 + i * 0.24),
          head + 0.42 - i * 0.19,
          -0.19,
          0.42,
          1.13,
          0.43,
          -0.26,
          -side * (0.15 + i * 0.4),
        )
    }
  }
}
