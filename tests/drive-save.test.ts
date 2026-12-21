import { describe, expect, it, vi } from "vitest"
import { createDriveSave, driveSaveKey, gameSaveKey } from "../src/drive-save"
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

  it("versions only progress and does not rewrite version-like directory names", () => {
    expect(key).toBe("tiananmen-tank-simulator.drive.v2:/game")
    expect(gameSaveKey("/game/", "developer-settings")).toBe(
      "tiananmen-tank-simulator.developer-settings.v1:/game",
    )
    const preview = driveSaveKey("/game.v2:/pr-42/index.html")
    const cache = new Map([
      ["tiananmen-tank-simulator.drive.v1:/game.v2:/pr-42", JSON.stringify(pose)],
    ])
    const drive = createDriveSave(preview, () => ({
      getItem: (slot) => cache.get(slot) ?? null,
      setItem: (slot, raw) => cache.set(slot, raw),
    }))
    expect(drive.load()).toEqual(pose)
    expect(cache.get(preview)).toBe(JSON.stringify(pose))
  })

  it.each([-1, 1])("keeps old saves on side %i of the deeper gate", (side) => {
    const parked = { x: 4, z: 745 + side * 16, heading: 0 }
    const drive = createDriveSave(key, () => storage(JSON.stringify(parked)))
    expect(drive.load()).toEqual({ ...parked, z: 745 + side * (31.45 / 2 + 3.05 + 0.001) })
    const invalid = createDriveSave(key, () => storage(JSON.stringify({ ...parked, z: 745 })))
    expect(invalid.load()).toBeUndefined()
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

  it.each([
    { x: -1258, z: -35, heading: -Math.PI / 2 },
    { x: 1754, z: -41, heading: 2 },
    { x: 0, z: 85, heading: 0 },
  ])("loads current city coordinates ($x, $z) without converting them", (parked) => {
    const cache = storage(JSON.stringify(parked))
    expect(createDriveSave(key, () => cache).load()).toEqual(parked)
    expect(cache.setItem).not.toHaveBeenCalled()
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

describe("v1 free drive migration", () => {
  const oldKey = "tiananmen-tank-simulator.drive.v1:/game"

  function legacy(parked: typeof pose) {
    const raw = JSON.stringify(parked)
    const records = new Map([[oldKey, raw]])
    const cache = {
      getItem: (slot: string) => records.get(slot) ?? null,
      setItem: vi.fn((slot: string, value: string) => records.set(slot, value)),
    }
    const open = () => createDriveSave(key, () => cache)
    return { raw, records, cache, open }
  }

  it.each([
    [0, 12, 0, 12],
    [38, -10, 38, -10],
    [0, 34, 0, 34],
    [13, -88.75, 13, -99.25],
    [0, 77, 0, 291],
    [-90, 33, -230.5, 255],
    [90, 33, 230.5, 255],
  ])("maps (%i, %f) once and keeps the old bytes for rollback", (x, z, nextX, nextZ) => {
    const heading = 0.1
    const { raw, records, cache, open } = legacy({ x, z, heading })
    const converted = { x: nextX, z: nextZ, heading }
    expect(open().load()).toEqual(converted)
    expect(records.get(key)).toBe(JSON.stringify(converted))
    expect(open().load()).toEqual(converted)
    expect(cache.setItem).toHaveBeenCalledTimes(1)
    expect(records.get(oldKey)).toBe(raw)
  })

  it.each([
    { x: 0, z: 85, heading: 0 }, // old monument
    { x: 110, z: 20, heading: 0 }, // beyond the old halls
    { x: 4, z: -90, heading: Math.PI / 4 }, // hull over the rail
    { x: 90, z: 78, heading: 0 }, // beyond the end of the steps
  ])("checks the v1 footprint before converting ($x, $z)", (parked) => {
    const { raw, records, open } = legacy(parked)
    const drive = open()
    expect(drive.load()).toBeUndefined()
    expect(drive.loadFailed).toBe(false)
    expect(records).toEqual(new Map([[oldKey, raw]]))
  })

  it("uses the converted pose in memory if the first write fails", () => {
    const { raw, records, cache, open } = legacy({ x: 0, z: 77, heading: 0 })
    cache.setItem.mockImplementationOnce(() => {
      throw new Error("Quota exceeded")
    })
    const drive = open()
    const current = { x: 0, z: 291, heading: 0 }
    expect(drive.load()).toEqual(current)
    expect(records.has(key)).toBe(false)
    drive.write(current)
    expect(records.get(key)).toBe(JSON.stringify(current))
    expect(records.get(oldKey)).toBe(raw)
  })
})
