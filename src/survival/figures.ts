import { MathUtils } from "three"
import type { Enemy, Stance } from "./run"
import type { Anatomy, Shape } from "./undead-model"

// Feet at y=0, facing +Z. The simple solids describe combat volumes and
// illusion silhouettes. The optional anatomy follows the same joint pose.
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
  // Skin, workwear, trousers, step frequency
  walker: [0xc6b4a4, 0x83939c, 0x464c53, 5],
  runner: [0xc4b6a8, 0xb33737, 0x802322, 11],
  brute: [0xbba091, 0xb49e83, 0x4a617d, 4],
  exploder: [0xb49881, 0x9b5842, 0x494345, 6],
  spitter: [0xb1ae91, 0x3e7777, 0x344044, 5.5],
}
const white = 0xffffff
const marrow = 0xc3a787

export function size(enemy: Enemy) {
  const build = enemy.kind === "brute" ? 1.25 : enemy.kind === "runner" ? 0.93 : 1
  return build * (enemy.major ? 2.55 : enemy.boss ? 1.85 : 1)
}

export const reducedStrike = 0.35

// Local coordinates of the glowing mouth, also used by the projectile at release.
export function spitMouth(strike: number, ready = 0) {
  return { y: 1.68 + 0.22 * ready - 0.15 * strike, z: 0.77 - 0.17 * ready + 0.52 * strike }
}

export function enemyPose(
  enemy: Enemy,
  time: number,
  offset: number,
  stance?: Stance,
  reduced = false,
  fall = 0,
) {
  const { kind } = enemy
  const beat = palette[kind][3]
  const heavy = kind === "brute"
  const quick = kind === "runner"
  const acid = kind === "spitter"
  const planted = stance?.planted ?? 0
  const swell = (stance?.swell ?? 0) * (reduced ? reducedStrike : 1)
  const remaining = enemy.attackAt - time
  // Use the same addition as Run.attack so contact is exactly age zero.
  const age = time + enemy.interval - enemy.attackAt
  let hand = stance?.hand
  let ready = 0
  let strike = 0
  // The deadline resets on contact. Wind up only while planted, never while
  // chasing an overdue target. The first hit goes straight to full extension.
  if (planted && age >= 0) {
    if (reduced) {
      if (age < 0.22) strike = reducedStrike
    } else if (remaining > 0 && remaining < enemy.interval / 2 && planted === 1) {
      if (hand) hand = -hand
      strike = 1 - MathUtils.smoothstep(remaining, 0, quick ? 0.09 : 0.18)
      ready = (1 - strike) * (1 - MathUtils.smoothstep(remaining, 0.24, heavy ? 0.82 : 0.55))
    } else {
      const recovery = quick ? 0.35 : heavy ? 1.05 : acid ? 0.52 : 0.82
      strike = planted * (1 - MathUtils.smoothstep(age, 0.09, recovery))
    }
  }
  // Vary the limp and the load-bearing leg independently from attack timing.
  // The recovery foot swings from the back to the front while off the ground.
  const limp = Math.sin(offset * 1.71 + 0.9)
  const cycle = (reduced ? 0 : time * beat * (1 + limp * 0.047)) + offset
  const phase = cycle + (quick ? 0.037 : 0.185) * Math.sin(cycle) * limp
  const gait = (1 - fall) * (1 - planted)
  const step = Math.cos(phase) * gait
  const swing = Math.sin(phase) * gait
  const crouch = quick ? 0.11 * planted + 0.12 * ready : heavy ? 0.24 * strike : 0.24 * swell
  const hip = 0.88 + (quick ? 0.091 : 0.055) * swing * swing - 0.63 * fall - crouch
  const shoulder = hip + (quick ? 0.49 : 0.63) - (quick ? 0.12 * strike : 0)
  const sway = (quick ? 0.06 : 0.092) * step + 0.04 * swing + 0.031 * limp
  const sideLean = 0.094 * limp + 0.062 * swing
  const shoulderZ =
    ((quick ? 0.355 : heavy ? 0.247 : 0.173) +
      (quick ? 0.394 : 0.279) * strike -
      0.127 * ready +
      0.16 * swell +
      0.031 * swing) *
    (1 - fall)
  let head = shoulder + (heavy ? 0.192 : quick ? 0.199 : 0.221) - 0.048 * strike - 0.024 * step
  let lean = shoulderZ + (quick ? 0.241 : heavy ? 0.202 : 0.164) * (1 - fall)
  if (acid && planted) {
    const mouth = spitMouth(strike, ready)
    head = MathUtils.lerp(head, mouth.y + 0.083, planted)
    lean = MathUtils.lerp(lean, mouth.z - 0.139, planted)
  }

  return {
    limp,
    step,
    swing,
    shoulder,
    sway,
    sideLean,
    shoulderZ,
    hip,
    head,
    lean,
    planted,
    strike,
    ready,
    swell,
    hand,
    gait,
    crouch,
  }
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
  stance?: Stance,
  reduced = false,
  anatomy?: Anatomy,
) {
  const { kind, boss } = enemy
  const [skin, uniform, trousers, beat] = palette[kind]
  const coat = kind === "walker" && Math.sin(offset) < 0 ? 0x97947a : uniform
  const heavy = kind === "brute"
  const quick = kind === "runner"
  const round = kind === "exploder"
  const acid = kind === "spitter"
  const width = heavy ? 1.23 : round ? 1.05 : quick ? 0.59 : 0.76
  const big = heavy || !!boss
  const torsoWidth = heavy ? 0.975 : round ? 0.764 : quick ? 0.485 : 0.566
  const {
    limp,
    step,
    swing,
    shoulder,
    sway,
    sideLean,
    shoulderZ,
    hip,
    head,
    lean,
    planted,
    strike,
    ready,
    swell,
    hand,
    gait,
    crouch,
  } = enemyPose(enemy, time, offset, stance, reduced, fall)

  function segment(
    shape: Shape,
    color: number,
    x: number,
    y: number,
    z: number,
    endX: number,
    endY: number,
    endZ: number,
    diameter: number,
    hitWidth: number,
  ) {
    const dx = endX - x
    const dy = y - endY
    const dz = z - endZ
    const length = Math.hypot(dx, dy, dz)
    const pitch = Math.atan2(dz, dy)
    const roll = Math.atan2(dx, Math.hypot(dy, dz))
    const cx = x + dx / 2
    const cy = y - dy / 2
    const cz = z - dz / 2
    solid(color, cx, cy, cz, hitWidth, length + 0.1, hitWidth, pitch, roll)
    anatomy?.(shape, color, cx, cy, cz, diameter, length + diameter * 0.61, diameter, pitch, roll)
  }

  for (const side of [-1, 1]) {
    const stride = step * side
    const lift = Math.max(0, -side * swing) * (quick ? 0.331 : 0.118 + 0.048 * side * limp)
    const foot = stride * (quick ? 0.526 : 0.332) + (0.8 + side * 0.09) * fall
    const knee = foot / 2 + 0.114 + 0.87 * lift + 0.31 * crouch
    const kneeY = 0.473 + lift * 0.716 - (0.28 + side * 0.05) * fall * fall
    const leg = (heavy ? 0.218 : 0.128) * side
    const ankle = leg + side * (0.036 + 0.02 * swing)
    const kneeX = leg + 0.041 * side * lift + 0.19 * sway
    const thickness = heavy ? 0.35 : 0.23
    const cut = quick ? "stripe" : "denim"
    segment(cut, trousers, leg, hip, 0, kneeX, kneeY, knee, heavy ? 0.36 : 0.235, thickness + 0.055)
    segment(
      cut,
      trousers,
      kneeX,
      kneeY,
      knee,
      ankle,
      0.125 + lift,
      foot,
      heavy ? 0.271 : 0.191,
      thickness,
    )
    const shoe = quick ? 0xb1a694 : 0x443835
    solid(shoe, ankle, 0.11 + lift, foot + 0.08, thickness + 0.05, 0.23, 0.46)
    anatomy?.(
      "boot",
      shoe,
      ankle,
      lift,
      foot + 0.078,
      heavy ? 0.22 : 0.151,
      1,
      heavy ? 0.399 : 0.338,
      lift * 1.27 - 0.76 * fall,
    )
  }

  // Rotate the complete upper body around the same hip pivot on a crush.
  if (fall) {
    const angle = (-fall * Math.PI) / 2
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const tip =
      (part: Part): Part =>
      (color, x, y, z, w, h, d, pitch = 0, roll) => {
        part(
          color,
          x,
          hip + (y - hip) * c - z * s,
          (y - hip) * s + z * c,
          w,
          h,
          d,
          pitch + angle,
          roll,
        )
      }
    solid = tip(solid)
    panel = tip(panel)
    spike = tip(spike)
    light = tip(light)
    if (anatomy) {
      const draw = anatomy
      anatomy = (shape, color, x, y, z, w, h, d, pitch = 0, roll) => {
        draw(
          shape,
          color,
          x,
          hip + (y - hip) * c - z * s,
          (y - hip) * s + z * c,
          w,
          h,
          d,
          pitch + angle,
          roll,
        )
      }
    }
  }

  for (const side of [-1, 1]) {
    const stride = step * side
    const arm = torsoWidth * 0.49 * side + sway * 0.67
    let spread = side * (0.044 + 0.27 * fall)
    const armY = shoulder - 0.024 + side * sideLean * 0.36
    let armZ = shoulderZ - 0.057 * stride
    const reaching = kind === "walker" && side === hand
    let elbowY = armY - (kind === "walker" ? 0.257 + side * limp * 0.072 : 0.326)
    let elbowZ = (quick ? 0.171 - stride * 0.357 : 0.318 - stride * 0.136) * (1 - fall)
    let reach =
      (quick ? 0.382 - stride * 0.553 : heavy ? 0.508 - stride * 0.29 : 0.705 - stride * 0.145) *
      (1 - fall)
    let wrist =
      elbowY + (quick ? -stride * 0.32 : heavy ? -0.361 : -0.147 + stride * 0.185 - side * 0.079)
    if (reaching) {
      armZ += 0.221 * strike
      elbowZ += 0.773 * strike - 0.338 * ready
      reach += 0.965 * strike - 0.473 * ready
      wrist += 0.267 * strike
    } else if (quick) {
      spread += side * (0.18 * ready + 0.05 * strike)
      elbowZ += 1.064 * strike - 0.31 * ready
      elbowY += 0.3 * strike
      reach += 1.358 * strike - 0.26 * ready
      wrist += 0.44 * strike
    } else if (heavy) {
      spread += side * (0.38 * ready - 0.12 * strike)
      elbowY += 0.84 * ready + 0.08 * strike
      elbowZ += 0.49 * strike - 0.44 * ready
      reach += 0.902 * strike - 0.47 * ready
      wrist += 1.63 * ready
    } else if (round) {
      spread += side * 0.15 * swell
      reach -= 0.34 * swell
    }
    const elbowX = arm + spread + side * (0.035 + 0.038 * step)
    const palmX = arm + 2 * spread
    const sleeve = quick ? "stripe" : heavy ? "flesh" : "sleeve"
    segment(
      sleeve,
      heavy ? skin : coat,
      arm,
      armY,
      armZ,
      elbowX,
      elbowY,
      elbowZ,
      heavy ? 0.387 : 0.206,
      heavy ? 0.52 : 0.28,
    )
    segment(
      quick ? "stripe" : "flesh",
      quick ? coat : skin,
      elbowX,
      elbowY,
      elbowZ,
      palmX,
      wrist,
      reach,
      heavy ? 0.325 : 0.145,
      heavy ? 0.5 : 0.21,
    )
    const fist = heavy ? 0.61 : 0.27
    const curl =
      (heavy ? -0.44 : -0.897) - (reaching || quick ? 0.536 : 0.27) * strike + 0.195 * stride
    const handSize = heavy ? 1.941 : 1.127
    solid(skin, palmX, wrist - 0.07, reach, fist, fist * 1.12, fist, -0.36)
    anatomy?.(
      side < 0 ? "left" : "right",
      skin,
      palmX,
      wrist,
      reach - 0.028,
      handSize,
      handSize,
      handSize,
      curl,
      side * 0.175,
    )
    if (boss) {
      solid(skin, arm, shoulder + 0.04, 0.13, 0.59, 0.47, 0.63)
      spike(marrow, arm + side * 0.13, shoulder + 0.37, 0.11, 0.23, 0.48, 0.25, 0, -side * 0.64)
    }
  }

  const length = Math.hypot(shoulder - hip, shoulderZ)
  const pitch = Math.atan2(shoulderZ, shoulder - hip)
  const roll = -Math.atan2(sway * 0.67, length)
  solid(trousers, 0, hip, 0.09, width * 0.8, 0.37, 0.46)
  // Keep the original axis-aligned centre mass stable under gait sway.
  const chest =
    (quick ? 0.61 : heavy ? 0.4 : 0.31) * (1 - fall) +
    (quick ? 0.43 : heavy ? 0.32 : 0.2) * strike -
    0.16 * ready +
    0.17 * swell
  const bob = Math.sin((reduced ? 0 : time * beat) + offset) * gait
  const axis = 0.88 + (quick ? 0.11 : 0.055) * bob * bob - 0.63 * fall - crouch
  panel(coat, 0, axis + 0.31, chest * 0.31 + 0.005, width * 0.87, 0.81, 0.54)
  if (quick) panel(white, 0, axis + 0.3, chest * 0.31 + 0.275, 0.035, 0.75, 0.03)
  solid(coat, sway, shoulder + 0.065, shoulderZ, 0.57, 0.24, 0.5)
  anatomy?.(
    kind,
    kind === "walker" ? coat : white,
    0,
    hip,
    0,
    torsoWidth,
    length,
    heavy ? 0.545 : round ? 0.466 : 0.367,
    pitch,
    roll,
  )

  const headScale = heavy ? 1.232 : boss ? 1.098 : 1
  const nod = acid ? -0.139 * ready : 0.082 + 0.069 * swing - 0.129 * strike
  const cant = acid ? -sway : -sideLean * 1.745 + 0.082 * step
  const faceX = acid ? sway * (1 - planted) : sway
  const neck = big ? 0.227 : 0.171
  segment(
    "neck",
    skin,
    faceX,
    head,
    lean - 0.033,
    sway * 0.65,
    shoulder - 0.014,
    shoulderZ,
    neck,
    0.225,
  )
  solid(skin, faceX, head, lean, 0.68, 0.68, 0.6, nod, cant)
  solid(coat, faceX, head + 0.211, lean, heavy ? 0.88 : 0.76, 0.389, 0.717, nod, cant)
  const hat = kind === "walker" ? coat : white
  anatomy?.("face", white, faceX, head, lean, headScale, headScale, headScale, nod, cant)
  anatomy?.(`${kind}Cap`, hat, faceX, head, lean, headScale, headScale, headScale, nod, cant)

  // Apply the head rotation to the two differently recessed cloudy corneas.
  for (const side of [-1, 1]) {
    const eyeX = side * 0.045
    const eyeY = 0.02295 - side * 0.003
    const eyeZ = 0.0938 - side * 0.004
    const x = eyeX * Math.cos(cant) - eyeY * Math.sin(cant)
    const y = eyeX * Math.sin(cant) + eyeY * Math.cos(cant)
    light(
      side < 0 ? 0x9d9784 : 0x817f72,
      faceX + x * headScale,
      head + (y * Math.cos(nod) - eyeZ * Math.sin(nod)) * headScale,
      lean + (y * Math.sin(nod) + eyeZ * Math.cos(nod)) * headScale,
      0.024 * headScale,
      (side < 0 ? 0.014 : 0.011) * headScale,
      0.017 * headScale,
      nod,
      cant,
    )
  }

  if (acid) {
    const open = 0.028 * strike
    const y = head - 0.083 * headScale
    const z = lean + 0.139 * headScale
    light(0xaac354, faceX, y, z, 0.044 + open, 0.022 + open, 0.02)
    light(0x838c41, faceX + 0.023, y - 0.041, z, 0.006, 0.079 + open, 0.008)
    panel(0x80602f, 0, hip + 0.61, -0.5, 1.14, 1.18, 0.72)
  }
  if (round) {
    for (const side of [-1, 1]) {
      const bulge = 0.25 * swell
      const x = side * (0.398 + bulge) + sway * 0.67
      const y = shoulder + 0.124 + side * 0.059
      const d = 0.527 + 0.064 * side + bulge
      solid(skin, x, y, -0.103, 0.723 + bulge, 0.738 + bulge, 0.72 + bulge)
      anatomy?.(
        "cyst",
        side < 0 ? 0xcd7646 : 0x995136,
        x,
        y,
        -0.075,
        d,
        d * 1.22,
        d,
        -0.31,
        side * 0.386,
      )
      light(
        0xe38935,
        x,
        y + 0.051,
        -0.065 + d * 0.479,
        0.057 + bulge * 0.36,
        0.088 + bulge * 0.4,
        0.069,
        0.182,
        side * 0.384,
      )
    }
  }
  if (!boss || enemy.encounter) return

  // Minor mutations grow from a diseased scapula. Keep the old bosses from
  // saved runs in the same silhouette families as their live successors.
  for (const side of [-1, 1]) {
    const x = torsoWidth * 0.521 * side
    const y = shoulder + side * 0.047
    const tumor = boss === "titan" || boss === "abomination" ? 0.826 : 0.467
    anatomy?.(
      "cyst",
      boss === "toxic" ? 0x77794c : 0x935647,
      x,
      y,
      0.017,
      tumor,
      tumor * 1.15,
      tumor,
      -0.37,
      -side * 0.286,
    )
    if (boss === "king" || boss === "mother") {
      // A flared crown of broken ribs protruding through the coat.
      for (let i = 0; i < 3; i++) {
        const bx = side * (0.321 + 0.184 * i)
        const by = head + 0.163 - i * 0.147
        const tilt = -side * (0.305 + i * 0.314)
        const h = 1.078 - i * 0.116 + 0.062 * side
        spike(marrow, bx, by, -0.255, 0.305, h, 0.294, -0.227, tilt)
        anatomy?.("spur", white, bx, by, -0.255, 0.284, h, 0.279, -0.227, tilt)
      }
    } else if (boss === "alpha" || boss === "behemoth") {
      for (let i = 0; i < 3; i++) {
        const bx = x + side * (0.174 + i * 0.109)
        const by = y + 0.202 - i * 0.098
        const tilt = -side * (0.492 + i * 0.125)
        spike(marrow, bx, by, -0.29, 0.257, 1.135, 0.249, -1.093, tilt)
        anatomy?.("spur", white, bx, by, -0.29, 0.167, 1.27 - i * 0.117, 0.19, -1.093, tilt)
      }
    } else if (boss === "toxic" || boss === "plague") {
      for (let i = 0; i < 3; i++) {
        const bx = side * (0.289 + i * 0.236)
        const by = head + 0.147 - i * 0.162
        solid(skin, bx, by, -0.378, 0.38, 0.919, 0.373, 0, -side * 0.46)
        anatomy?.(
          "cyst",
          i % 2 ? 0x818d4f : 0xb7ae5b,
          bx,
          by,
          -0.376,
          0.36,
          0.881,
          0.329,
          0,
          -side * 0.46,
        )
      }
    } else if (boss === "mega") {
      for (let i = 0; i < 3; i++) {
        const bx = side * (0.27 + i * 0.325)
        const by = head + 0.229 - i * 0.204
        solid(skin, bx, by, -0.236, 0.729, 0.862, 0.704)
        anatomy?.(
          "cyst",
          i === 1 ? 0x90432e : 0xd47138,
          bx,
          by,
          -0.236,
          0.627,
          0.885,
          0.619,
          0.305,
          -side * 0.314,
        )
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const bx = side * (0.398 + i * 0.193)
        const by = head + 0.224 - i * 0.179
        const tilt = -side * (0.333 + i * 0.404)
        spike(marrow, bx, by, -0.088, 0.423, 1.105, 0.406, -0.26, tilt)
        anatomy?.("spur", white, bx, by, -0.088, 0.442, 1.096, 0.439, -0.26, tilt)
      }
    }
  }
}
