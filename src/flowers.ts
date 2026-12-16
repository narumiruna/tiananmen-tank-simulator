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
      y: 0.72 + 0.04 * Math.sin(flowers.length),
      z: gardenZ + dz,
      soil: gardenBed.soil,
      radius: 0.36,
      color,
    })
  }
  for (let j = 0; j < 270; j++) {
    const dx = 3.3 * Math.sin(j * 8.6)
    plant(dx, 26.5 * Math.cos(j * 67), Math.abs(dx) > 2 ? 0xdd321e : 0xffbd32)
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
