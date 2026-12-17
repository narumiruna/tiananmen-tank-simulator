import { expect, test } from "@playwright/test"
import { gameSaveKey } from "../src/save-key"

type Storage = typeof import("../src/itasha/storage")
type Design = typeof import("../src/itasha/design")
const urls = { storage: "/src/itasha/storage.ts", design: "/src/itasha/design.ts" }

test.beforeEach(async ({ page }) => {
  // Use the Vite origin for IndexedDB and imports without loading the game's UI.
  await page.route("/", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  )
  await page.goto("/")
})

test("same-name copies keep independent layers, ordered stickers and thumbnails after reload", async ({
  page,
}) => {
  const ids = await page.evaluate(async (urls) => {
    const { saveDesign }: Storage = await import(urls.storage)
    const { blankCanvas, createDesign, faces }: Design = await import(urls.design)
    const design = createDesign()
    design.color = "#ff0000"
    for (const [i, face] of faces.entries()) {
      design.panels[face].paint.getContext("2d")?.fillRect(i, 0, 1, 1)
    }
    for (const angle of [-30, 45]) {
      const image = blankCanvas(8, 4)
      image.getContext("2d")?.fillRect(2, 1, 1, 1)
      design.panels.left.stickers.push({ image, x: 17, y: 23, scale: 1.5, angle })
    }
    const a = await saveDesign(null, "same", design, true)
    const b = await saveDesign(null, "same", design, false)
    design.color = "#0000ff"
    design.panels.left.stickers[0].x = 99
    design.panels.left.paint.getContext("2d")?.clearRect(0, 0, 1, 1)
    await saveDesign(b, "same", design, false)
    return { a, b }
  }, urls)
  expect(ids.a).not.toBe(ids.b)
  await page.reload()
  const result = await page.evaluate(
    async ({ urls, a, b }) => {
      const { gallery, loadDesign, activeDesign }: Storage = await import(urls.storage)
      const { faces }: Design = await import(urls.design)
      const objectStore = IDBTransaction.prototype.objectStore
      IDBTransaction.prototype.objectStore = function (name) {
        if (name === "designs") throw new Error("Gallery read full designs")
        return objectStore.call(this, name)
      }
      const { items, active } = await gallery()
      IDBTransaction.prototype.objectStore = objectStore
      const original = await loadDesign(a)
      const copy = await loadDesign(b)
      const pixel = (canvas: HTMLCanvasElement, x: number, y: number) =>
        canvas.getContext("2d")?.getImageData(x, y, 1, 1).data[3]
      const thumbnails = []
      const ctx = document.createElement("canvas").getContext("2d")
      if (!ctx) throw new Error("Canvas unavailable")
      for (const id of [a, b]) {
        const thumbnail = items.find((item) => item.id === id)?.thumbnail
        if (!thumbnail) throw new Error("Missing thumbnail")
        const bitmap = await createImageBitmap(thumbnail)
        ctx.drawImage(bitmap, 0, 0)
        bitmap.close()
        thumbnails.push([...ctx.getImageData(100, 20, 1, 1).data])
      }
      return {
        names: items.map((item) => item.name),
        active,
        color: (await activeDesign())?.color,
        paint: faces.map((face, i) => pixel(original.panels[face].paint, i, 0)),
        stickers: original.panels.left.stickers.map(({ image, x, y, scale, angle }) => [
          x,
          y,
          scale,
          angle,
          pixel(image, 2, 1),
          pixel(image, 0, 0),
        ]),
        copy: [copy.color, copy.panels.left.stickers[0].x, pixel(copy.panels.left.paint, 0, 0)],
        thumbnails,
      }
    },
    { urls, ...ids },
  )
  expect(result).toEqual({
    names: ["same", "same"],
    active: ids.a,
    color: "#ff0000",
    paint: Array(17).fill(255),
    stickers: [
      [17, 23, 1.5, -30, 255, 0],
      [17, 23, 1.5, 45, 255, 0],
    ],
    copy: ["#0000ff", 99, 0],
    thumbnails: [
      [255, 0, 0, 255],
      [0, 0, 255, 255],
    ],
  })
})

test("brush, eraser and sticker wrap at the barrel seam without crossing the opposite side", async ({
  page,
}) => {
  const result = await page.evaluate(
    async (urls) => {
      const { createDesign, blankCanvas, drawStickers }: Design = await import(urls.design)
      const { createStroke }: typeof import("../src/itasha/stroke") = await import(urls.stroke)
      const design = createDesign()
      const { width, height } = design.panels.barrel.paint
      const alpha = (canvas: HTMLCanvasElement) =>
        [0, height / 2, height - 1].map(
          (y) => canvas.getContext("2d")?.getImageData(80, y, 1, 1).data[3],
        )
      function draw(tool: "round" | "eraser") {
        const stroke = createStroke(design, { tool, size: 12, opacity: 1, color: "#ff00ff" })
        const start = { face: "barrel" as const, x: 80, y: height - 3 }
        stroke.draw(start)
        stroke.draw({ ...start, y: 3 }, start)
        stroke.render()
        return alpha(design.panels.barrel.paint)
      }
      const image = blankCanvas(24, 24)
      image.getContext("2d")?.fillRect(0, 0, 24, 24)
      const target = blankCanvas(width, height)
      const ctx = target.getContext("2d")
      if (!ctx) throw new Error("No canvas")
      drawStickers(ctx, [{ image, x: 80, y: height - 1, scale: 0.75, angle: 45 }], height)
      return [draw("round"), draw("eraser"), alpha(target)]
    },
    { ...urls, stroke: "/src/itasha/stroke.ts" },
  )
  expect(result).toEqual([
    [255, 0, 255],
    [0, 0, 0],
    [255, 0, 255],
  ])
})

test("a large gallery reads only summaries and the active key, with or without posters", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const db: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const design = createDesign()
    const first = await db.saveDesign(null, "legacy", design, true)
    const poster = new Blob(["car preview"], { type: "image/webp" })
    const edited = await db.saveDesign(null, "edit", design, false, poster)
    await db.saveDesign(edited, "edited", design, false, null)
    for (let i = 0; i < 40; i++) {
      await db.saveDesign(null, `copy ${i}`, design, false, i % 2 ? poster : null)
    }
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (this.name !== "settings" || key !== "active") throw new Error("Unexpected gallery read")
      return get.call(this, key)
    }
    const objectStore = IDBTransaction.prototype.objectStore
    IDBTransaction.prototype.objectStore = function (name) {
      if (name === "designs") throw new Error("Gallery read full designs")
      return objectStore.call(this, name)
    }
    const { active, items } = await db.gallery()
    return {
      legacyActive: active === first,
      count: items.length,
      thumbnails: items.every((item) => item.thumbnail.type === "image/png"),
      posters: items.filter((item) => item.poster?.size === poster.size).length,
      edited: items.some((item) => item.id === edited && !("poster" in item)),
    }
  }, urls)
  expect(result).toEqual({
    legacyActive: true,
    count: 42,
    thumbnails: true,
    posters: 20,
    edited: true,
  })
})

test("selection follows committed edits; only deleting the active design restores stock", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const db: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const design = createDesign()
    const a = await db.saveDesign(null, "a", design, true)
    const b = await db.saveDesign(null, "b", design, false)
    await db.activate(b)
    design.color = "#123456"
    await db.saveDesign(b, "edited", design, false)
    const edited = (await db.activeDesign())?.color
    await db.activate(null)
    const stock = await db.activeDesign()
    const count = (await db.gallery()).items.length
    await db.activate(b)
    await db.deleteDesign(a)
    const missing = await db.activate(a).then(
      () => false,
      () => true,
    )
    const retained = (await db.gallery()).active === b
    await db.deleteDesign(b)
    return {
      edited,
      stock,
      count,
      missing,
      retained,
      gallery: await db.gallery(),
      current: await db.activeDesign(),
    }
  }, urls)
  expect(result).toEqual({
    edited: "#123456",
    stock: null,
    count: 2,
    missing: true,
    retained: true,
    gallery: { items: [], active: null },
    current: null,
  })
})

test("a poster that exceeds quota is omitted without losing the save or its selection", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const db: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const design = createDesign()
    design.color = "#123456"
    const put = IDBObjectStore.prototype.put
    const attempts: boolean[] = []
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "summaries") {
        attempts.push("poster" in value)
        if (value.poster) throw new DOMException("Full", "QuotaExceededError")
      }
      return put.call(this, value, key)
    }
    const id = await db.saveDesign(null, "saved", design, true, new Blob(["poster"]))
    const { active, items } = await db.gallery()
    return {
      attempts,
      active: active === id,
      names: items.map((item) => item.name),
      thumbnail: items[0].thumbnail.type,
      color: (await db.activeDesign())?.color,
    }
  }, urls)
  expect(result).toEqual({
    attempts: [true, false],
    active: true,
    names: ["saved"],
    thumbnail: "image/png",
    color: "#123456",
  })
})

test("quota errors and late transaction aborts roll back layers, summary and selection", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const db: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const design = createDesign()
    const a = await db.saveDesign(null, "a", design, true)
    design.color = "#abcdef"
    const b = await db.saveDesign(null, "b", design, false)
    design.color = "#999999"
    const poster = new Blob(["poster"])
    const put = IDBObjectStore.prototype.put
    const attempts: string[] = []
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "summaries") {
        attempts.push(args[0].name)
        throw new DOMException("Full", "QuotaExceededError")
      }
      return put.apply(this, args)
    }
    const quota = await db.saveDesign(b, "full", design, true).catch((error) => error.name)
    const stillFull = await db.saveDesign(b, "retry", design, true, poster).catch((e) => e.name)
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args)
      if (this.name === "summaries") attempts.push(args[0].name)
      if (this.name === "settings") request.onsuccess = () => this.transaction.abort()
      return request
    }
    const failed = await db.saveDesign(b, "bad", design, true, poster).then(
      () => false,
      () => true,
    )
    IDBObjectStore.prototype.put = put
    const { items, active } = await db.gallery()
    const name = items.find((item) => item.id === b)?.name
    return {
      failed,
      quota,
      stillFull,
      attempts,
      name,
      color: (await db.loadDesign(b)).color,
      unchanged: active === a,
      draft: design.color,
    }
  }, urls)
  expect(result).toEqual({
    failed: true,
    quota: "QuotaExceededError",
    stillFull: "QuotaExceededError",
    attempts: ["full", "retry", "retry", "bad"],
    name: "b",
    color: "#abcdef",
    unchanged: true,
    draft: "#999999",
  })
})

test("legacy designs keep their three editable layers and get a blank upper shell", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const { saveDesign, activeDesign, gallery }: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const design = createDesign()
    design.color = "#527882"
    design.panels.left.paint.getContext("2d")?.fillRect(4, 5, 1, 1)
    const id = await saveDesign(null, "legacy", design, true)
    const request = indexedDB.open("tiananmen-tank-simulator.itasha.v1:/", 1)
    await new Promise<void>((resolve, reject) => {
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction(["designs", "summaries"], "readwrite")
        const summaries = tx.objectStore("summaries")
        const item = summaries.get(id)
        item.onsuccess = () => summaries.put({ ...item.result, poster: "invalid" }, id)
        const store = tx.objectStore("designs")
        const record = store.get(id)
        record.onsuccess = () => {
          const data = record.result
          for (const key of Object.keys(data.panels)) {
            if (!["left", "right", "top"].includes(key)) delete data.panels[key]
          }
          store.put(data, id)
        }
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onabort = () => reject(tx.error)
      }
    })
    const loaded = await activeDesign()
    if (!loaded) throw new Error("No active design")
    const alpha = (c: HTMLCanvasElement) => c.getContext("2d")?.getImageData(4, 5, 1, 1).data[3]
    const { items, active } = await gallery()
    return [
      loaded.color,
      alpha(loaded.panels.left.paint),
      alpha(loaded.panels.upper.paint),
      alpha(loaded.panels.barrel.paint),
      alpha(loaded.panels.wheelR5.paint),
      active === id,
      "poster" in items[0],
    ]
  }, urls)
  expect(result).toEqual(["#527882", 255, 0, 0, 0, true, false])
})

test("a four-panel save keeps turret artwork and gains blank, editable moving parts", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const { saveDesign, loadDesign }: Storage = await import(urls.storage)
    const { createDesign, blankCanvas, wheelFaces }: Design = await import(urls.design)
    const design = createDesign()
    design.color = "#123456"
    design.panels.upper.stickers.push({
      image: blankCanvas(2, 2),
      x: 51,
      y: 106,
      scale: 0.6,
      angle: -28,
    })
    const id = await saveDesign(null, "legacy", design, true)
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("tiananmen-tank-simulator.itasha.v1:/", 1)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction("designs", "readwrite")
        const store = tx.objectStore("designs")
        const record = store.get(id)
        record.onsuccess = () => {
          const data = record.result
          for (const face of [...wheelFaces, "barrel"]) delete data.panels[face]
          store.put(data, id)
        }
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        db.close()
      }
    })
    const restored = await loadDesign(id)
    for (const face of [...wheelFaces, "barrel"] as const) {
      const { paint, stickers } = restored.panels[face]
      const ctx = paint.getContext("2d")
      if (
        !ctx ||
        stickers.length ||
        ctx.getImageData(0, 0, paint.width, paint.height).data.some(Boolean)
      )
        throw new Error("Expected a blank part")
    }
    restored.panels.wheelL5.paint.getContext("2d")?.fillRect(15, 20, 1, 1)
    await saveDesign(id, "updated", restored, false)
    const { color, panels } = await loadDesign(id)
    const { x, y, scale, angle } = panels.upper.stickers[0]
    return [
      color,
      x,
      y,
      scale,
      angle,
      panels.wheelL5.paint.getContext("2d")?.getImageData(15, 20, 1, 1).data[3],
    ]
  }, urls)
  expect(result).toEqual(["#123456", 51, 106, 0.6, -28, 255])
})

test("a missing or malformed selected design never blocks play", async ({ page }) => {
  const results = await page.evaluate(async (urls) => {
    const { saveDesign, activeDesign, activate, gallery }: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const id = await saveDesign(null, "a", createDesign(), true)
    function read<T>(request: IDBRequest<T>) {
      return new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    }
    const db = await read(indexedDB.open("tiananmen-tank-simulator.itasha.v1:/"))
    const { color, panels } = await read(db.transaction("designs").objectStore("designs").get(id))
    const sticker = { image: panels.left.paint, x: 2, y: 3, scale: NaN, angle: 0 }
    const results = []
    for (const data of [
      { color: "not a color", panels },
      { color, panels: { ...panels, top: panels.left } },
      { color, panels: { ...panels, left: { ...panels.left, stickers: [sticker] } } },
      {
        color,
        panels: {
          ...panels,
          right: { paint: new Blob(["bad"], { type: "image/png" }), stickers: [] },
        },
      },
      null,
    ]) {
      const tx = db.transaction("designs", "readwrite")
      const store = tx.objectStore("designs")
      if (data) store.put(data, id)
      else store.delete(id)
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
      results.push(await activeDesign())
    }
    const valid = await saveDesign(null, "valid", createDesign(), true)
    await read(db.transaction("designs", "readwrite").objectStore("designs").put({ color }, id))
    db.close()
    const [activation] = await Promise.allSettled([activate(id)])
    return { results, status: activation.status, retained: (await gallery()).active === valid }
  }, urls)
  expect(results).toEqual({
    results: [null, null, null, null, null],
    status: "rejected",
    retained: true,
  })
})

test("the latest garage view survives reload without changing works, selection or progress", async ({
  page,
}) => {
  const progress = gameSaveKey("/", "drive")
  const id = await page.evaluate(
    async ({ urls, progress }) => {
      const db: Storage = await import(urls.storage)
      const { createDesign }: Design = await import(urls.design)
      const design = createDesign()
      design.color = "#abcdef"
      const id = await db.saveDesign(null, "active", design, true)
      localStorage.setItem(progress, "unchanged")
      await Promise.all([
        db.saveGarageView("strip"),
        db.saveGarageView("ring"),
        db.saveGarageView("wall"),
      ])
      return id
    },
    { urls, progress },
  )
  await page.reload()
  const result = await page.evaluate(
    async ({ urls, progress }) => {
      const db: Storage = await import(urls.storage)
      const { items, active } = await db.gallery()
      return {
        view: await db.garageView(),
        active,
        names: items.map((item) => item.name),
        color: (await db.activeDesign())?.color,
        progress: localStorage.getItem(progress),
      }
    },
    { urls, progress },
  )
  expect(result).toEqual({
    view: "wall",
    active: id,
    names: ["active"],
    color: "#abcdef",
    progress: "unchanged",
  })
})

test("invalid preferences and failed writes do not block later choices or design saves", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const db: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const initial = await db.garageView()
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === "garageView") return put.call(this, "broken", key)
      return put.call(this, value, key)
    }
    await db.saveGarageView("strip")
    const corrupt = await db.garageView()
    IDBObjectStore.prototype.put = put
    await db.saveGarageView("wall")
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (key === "garageView") request.onsuccess = () => this.transaction.abort()
      return request
    }
    const [id] = await Promise.all([
      db.saveDesign(null, "saved", createDesign(), true),
      db.saveGarageView("ring"),
    ])
    const retained = await db.garageView()
    IDBObjectStore.prototype.put = put
    await db.saveGarageView("strip")
    return {
      initial,
      corrupt,
      retained,
      view: await db.garageView(),
      active: (await db.gallery()).active === id,
    }
  }, urls)
  expect(result).toEqual({
    initial: "ring",
    corrupt: "ring",
    retained: "wall",
    view: "strip",
    active: true,
  })
})

test("blocked storage reports failures to the editor but play uses stock", async ({ page }) => {
  const result = await page.evaluate(async (urls) => {
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw new DOMException("Denied", "SecurityError")
      },
    })
    const db: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    const attempts = await Promise.allSettled([
      db.gallery(),
      db.saveDesign(null, "a", createDesign(), true),
    ])
    await db.saveGarageView("wall")
    return [
      await db.garageView(),
      await db.activeDesign(),
      ...attempts.map((attempt) => attempt.status),
    ]
  }, urls)
  expect(result).toEqual(["ring", null, "rejected", "rejected"])
})

test("game directories are isolated and '/index.html' shares the directory's selection", async ({
  page,
}) => {
  const result = await page.evaluate(async (urls) => {
    const db: Storage = await import(urls.storage)
    const { createDesign }: Design = await import(urls.design)
    Object.defineProperty(crypto, "randomUUID", { value: undefined })
    history.replaceState(null, "", "/one/")
    const id = await db.saveDesign(null, "one", createDesign(), true)
    const pending = db.saveGarageView("strip")
    history.replaceState(null, "", "/two/")
    await pending
    const sibling = await db.gallery()
    const other = await db.garageView()
    await db.saveGarageView("wall")
    await db.saveDesign(null, "two", createDesign(), true)
    history.replaceState(null, "", "/one/index.html")
    const { items, active } = await db.gallery()
    return {
      sibling,
      other,
      view: await db.garageView(),
      selected: active === id,
      names: items.map((item) => item.name),
    }
  }, urls)
  expect(result).toEqual({
    sibling: { items: [], active: null },
    other: "ring",
    view: "strip",
    selected: true,
    names: ["one"],
  })
})
