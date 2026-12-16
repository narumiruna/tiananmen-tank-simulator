import { expect, test, vi } from "vitest"
import { garageSelection } from "../src/itasha/selection"

test("the original is always available and only one neighbor appears for two looks", () => {
  const empty = garageSelection([], null)
  empty.select(-1)
  expect(empty.selected).toBeNull()
  expect(empty.relative(0)).toBe(0)
  const pair = garageSelection(["a"], "a")
  expect(pair.relative(0)).toBe(1)
  pair.select(2)
  expect(pair.selected).toBeNull()
  expect(pair.active).toBe("a")
})

test("returning to a saved ID prefers it over the active one, falling back after deletion", () => {
  const works = [
    { id: "a", name: "same" },
    { id: "b", name: "same" },
  ]
  const picks = garageSelection(
    works.map((item) => item.id),
    "a",
    "b",
  )
  expect(picks.selected).toBe("b")
  expect(picks.relative(0)).toBe(1)
  expect(picks.relative(1)).toBe(-1)
  expect(garageSelection(["a"], "a", "b").selected).toBe("a")
  expect(garageSelection(["a"], null, "b").selected).toBeNull()
  expect(garageSelection(["a"], "a", null).selected).toBeNull()
})

test("changing the preview never applies it and a failed write keeps the previous look", async () => {
  const picks = garageSelection(["a", "b"], "a")
  picks.select(2)
  const save = vi.fn().mockRejectedValueOnce(new Error("blocked")).mockResolvedValue(undefined)
  await expect(picks.apply(save)).rejects.toThrow("blocked")
  expect(picks.active).toBe("a")
  expect(picks.selected).toBe("b")
  await picks.apply(save)
  expect(picks.active).toBe("b")
  picks.select(0)
  await picks.apply(save)
  expect(save).toHaveBeenLastCalledWith(null)
  expect(picks.active).toBeNull()
})

test("only the latest preview can be shown, even after returning to the same item", async () => {
  const picks = garageSelection(["a", "b"], "a")
  const slow = Promise.withResolvers<string>()
  const first = picks.load(() => slow.promise)
  picks.select(2)
  const next = picks.load(async () => {
    throw new Error("obsolete")
  })
  picks.select(1)
  expect(await picks.load(async (id) => id)).toBe("a")
  slow.resolve("old")
  expect(await first).toBeUndefined()
  expect(await next).toBeUndefined()
  await expect(
    picks.load(async () => {
      throw new Error("current")
    }),
  ).rejects.toThrow("current")
})
