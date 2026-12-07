import type { GrayImage } from './image'

/** Encodes a greyscale image as an uncompressed 8-bit palettised BMP. */
export function encodeBmp(image: GrayImage): Uint8Array<ArrayBuffer> {
  const { width, height, data } = image
  const stride = (width + 3) & ~3
  const offset = 14 + 40 + 256 * 4
  const bytes = new Uint8Array(offset + stride * height)
  const view = new DataView(bytes.buffer)
  bytes[0] = 0x42
  bytes[1] = 0x4D
  view.setUint32(2, bytes.length, true)
  view.setUint32(10, offset, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 8, true)
  view.setUint32(34, stride * height, true)
  view.setUint32(46, 256, true)
  for (let i = 0; i < 256; i++) {
    bytes[54 + i * 4] = i
    bytes[55 + i * 4] = i
    bytes[56 + i * 4] = i
  }
  for (let y = 0; y < height; y++) {
    bytes.set(data.subarray(y * width, (y + 1) * width), offset + (height - 1 - y) * stride)
  }
  return bytes
}
