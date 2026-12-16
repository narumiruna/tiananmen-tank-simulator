import { gardenBed, gardens, gardenZ, riverBeds } from "./terrain"

type Flower = {
  index: number
  x: number
  y: number
  z: number
  soil: number
  radius: number
  color: number
}

export const flowers: Flower[] = []

export const plazaBeds = gardens.map((x) => {
  const start = flowers.length
  function plant(dx: number, dz: number, color: number) {
    flowers.push({
      index: flowers.length,
      x: x + dx,
      y: gardenBed.soil + 0.29 + 0.092 * Math.sin(flowers.length),
      z: gardenZ + dz,
      soil: gardenBed.soil,
      radius: 0.36,
      color,
    })
  }
  for (let row = -48; row <= 48; row++) {
    for (let col = -5; col <= 5; col++) {
      const seed = row * 13 + col
      const dx = col * 0.55 + 0.18 * Math.sin(seed * 8.6)
      const dz = row * 0.55 + 0.18 * Math.cos(seed * 67)
      plant(dx, dz, Math.abs(dx) > 2 || Math.sin(seed) < -0.6 ? 0xeb4322 : 0xffbe34)
    }
  }
  for (const side of [-1, 1]) {
    for (let i = -59; i <= 59; i++) plant(side * 3.29, i * 0.45, 0x9e2115)
  }
  return { x, plants: flowers.slice(start) }
})

// The beds between bridges can be hit but are outside the driving area.
for (const { x, z, width } of riverBeds) {
  for (let i = 0; i < width * 19; i++) {
    const dx = (width - 0.32) * (((i * 0.618) % 1) - 0.5)
    const dz = 2.85 * (((i * 0.414) % 1) - 0.5)
    flowers.push({
      index: flowers.length,
      x: x + dx,
      y: 1.11 - dz * 0.18 + 0.1 * Math.sin(i),
      z: z + dz,
      soil: 0.88,
      radius: 0.29,
      color: dz > 0.72 ? 0xffb11d : dz > -0.6 ? 0xe72418 : 0x6b9127,
    })
  }
}
