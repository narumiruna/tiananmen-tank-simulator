import { context2D } from "../dom"
import { blankCanvas, type Design, faces } from "./design"

export const stickerEdge = 1024
export const stickerPixels = 4 * stickerEdge ** 2
export const stickerCount = 32
const maxFileBytes = 12 * 1024 ** 2
const maxSourcePixels = 4096 ** 2

// Read the encoded dimensions before asking the browser to allocate a decoded frame.
export function imageDimensions(data: DataView, type: string): [number, number] {
  if (
    (!type || type === "image/png") &&
    data.getUint32(0) === 0x89504e47 &&
    data.getUint32(4) === 0x0d0a1a0a &&
    data.getUint32(12) === 0x49484452
  ) {
    return [data.getUint32(16), data.getUint32(20)]
  }
  if ((!type || type === "image/jpeg") && data.getUint16(0) === 0xffd8) {
    // Skip variable-length metadata (including EXIF) up to the start-of-frame marker.
    let i = 2
    while (data.getUint8(i++) === 0xff) {
      while (data.getUint8(i) === 0xff) i++
      const marker = data.getUint8(i++)
      const length = data.getUint16(i)
      if (length < 2 || marker === 0xda || marker === 0xd9) break
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return [data.getUint16(i + 5), data.getUint16(i + 3)]
      }
      i += length
    }
  }
  if (
    (!type || type === "image/webp") &&
    data.getUint32(0) === 0x52494646 &&
    data.getUint32(8) === 0x57454250
  ) {
    switch (data.getUint32(12)) {
      case 0x56503820: // VP8 (lossy)
        return [data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff]
      case 0x5650384c: {
        // VP8L (lossless)
        const size = data.getUint32(21, true)
        return [(size & 0x3fff) + 1, ((size >> 14) & 0x3fff) + 1]
      }
      case 0x56503858: // VP8X (extended): two little-endian 24-bit integers
        return [(data.getUint32(24, true) & 0xffffff) + 1, (data.getUint32(26, true) >>> 8) + 1]
    }
  }
  throw new Error("invalidImage")
}

export async function readSticker(file: File, design: Design): Promise<HTMLCanvasElement> {
  const stickers = faces.flatMap((face) => design.panels[face].stickers)
  if (file.size > maxFileBytes || stickers.length >= stickerCount) throw new Error("largeImage")
  const used = stickers.reduce((sum, { image }) => sum + image.width * image.height, 0)
  let bitmap: ImageBitmap | undefined
  try {
    const header =
      file.type === "image/png" || file.type === "image/webp" ? file.slice(0, 30) : file
    const [w, h] = imageDimensions(new DataView(await header.arrayBuffer()), file.type)
    if (!w || !h) throw new Error("invalidImage")
    if (w * h > maxSourcePixels) throw new Error("largeImage")
    const ratio = Math.min(1, stickerEdge / Math.max(w, h))
    const scaled = (n: number) => Math.max(1, Math.round(n * ratio))
    if (used + scaled(w) * scaled(h) > stickerPixels) throw new Error("largeImage")

    // The default image orientation applies EXIF, so use the decoded width and height.
    bitmap = await createImageBitmap(file)
    if (
      !(bitmap.width === w && bitmap.height === h) &&
      !(bitmap.width === h && bitmap.height === w)
    ) {
      throw new Error("invalidImage")
    }
    const image = blankCanvas(scaled(bitmap.width), scaled(bitmap.height))
    const ctx = context2D(image)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(bitmap, 0, 0, image.width, image.height)
    return image
  } catch (error) {
    if (error instanceof Error && error.message === "largeImage") throw error
    throw new Error("invalidImage", { cause: error })
  } finally {
    bitmap?.close()
  }
}
