import { describe, expect, it, vi } from "vitest"
import { createDriveSave, driveSaveKey } from "../src/drive-save"
import { flagZ, monumentZ, Simulation } from "../src/game"

const key = driveSaveKey("/game/")
const pose = { x: -5, z: 11, heading: -1.2 }

function storage(initial: string | null = null) {
  let value = initial
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn((_key: string, raw: string) => {
      value = raw
    }),
  }
}

describe("free drive save", () => {
  it("normalizes directory URLs but separates previews from production", () => {
    expect(driveSaveKey("/game/index.html")).toBe(key)
    expect(driveSaveKey("/game")).toBe(key)
    expect(driveSaveKey("/game/pr-42/")).not.toBe(key)
  })

  it("restores only the pose, and avoids repeated writes while parked", () => {
    const cache = storage()
    const drive = createDriveSave(key, () => cache)
    const car = Object.assign(new Simulation(), pose, { speed: 5 })
    drive.write(car)
    drive.write(car)
    expect(cache.setItem).toHaveBeenCalledExactlyOnceWith(key, JSON.stringify(pose))
    const restored = createDriveSave(key, () => cache)
    expect(restored.load()).toEqual(pose)
    restored.write(pose)
    expect(cache.setItem).toHaveBeenCalledTimes(1)
  })

  it.each([
    "broken!",
    "null",
    '{"x":0,"z":12}',
    '{"x":0,"z":12,"heading":1e309}',
    '{"x":900,"z":12,"heading":0}',
    JSON.stringify({ x: 0, z: monumentZ, heading: 0 }),
  ])("ignores an unusable save: %s", (raw) => {
    expect(createDriveSave(key, () => storage(raw)).load()).toBeUndefined()
  })

  it.each([
    { x: 38, z: -10, heading: 0 },
    { x: 46, z: 47, heading: 0 },
    { x: 0, z: flagZ, heading: 0 },
    { x: 2, z: flagZ, heading: 0 },
    { x: 0, z: 77, heading: Math.PI },
    { x: -90, z: 33, heading: -Math.PI / 2 },
  ])("resumes a drive at a newly accessible position ($x, $z)", (pose) => {
    expect(createDriveSave(key, () => storage(JSON.stringify(pose))).load()).toEqual(pose)
  })

  it("keeps working if accessing storage throws", () => {
    const drive = createDriveSave(key, () => {
      throw new DOMException("Blocked", "SecurityError")
    })
    expect(drive.load()).toBeUndefined()
    expect(() => drive.write(pose)).not.toThrow()
  })

  it("retries a failed write rather than treating it as saved", () => {
    const cache = storage()
    cache.setItem.mockImplementationOnce(() => {
      throw new DOMException("Full", "QuotaExceededError")
    })
    const drive = createDriveSave(key, () => cache)
    drive.write(pose)
    drive.write(pose)
    expect(cache.setItem).toHaveBeenCalledTimes(2)
    expect(drive.load()).toEqual(pose)
  })
})
