import type { Mat3 } from './geometry'

/** Single-channel 8-bit image in row-major order. */
export interface GrayImage {
  width: number
  height: number
  data: Uint8Array
}

/** Four-channel 8-bit image in row-major order, as produced by `ImageData`. */
export interface RgbaImage {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
}

export function toGray(image: RgbaImage): GrayImage {
  const { width, height, data } = image
  const out = new Uint8Array(width * height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (data[j]! * 4899 + data[j + 1]! * 9617 + data[j + 2]! * 1868 + 8192) >> 14
  }
  return { width, height, data: out }
}

function areaWeights(srcSize: number, dstSize: number) {
  const scale = srcSize / dstSize
  const taps: { index: number, weight: number }[][] = []
  for (let d = 0; d < dstSize; d++) {
    const s0 = d * scale
    const s1 = (d + 1) * scale
    const row: { index: number, weight: number }[] = []
    for (let s = Math.floor(s0); s < Math.min(srcSize, Math.ceil(s1)); s++) {
      const cover = Math.min(s1, s + 1) - Math.max(s0, s)
      if (cover > 1e-9) row.push({ index: s, weight: cover / scale })
    }
    taps.push(row)
  }
  return taps
}

/** Downscales by averaging the source area under each output pixel. */
export function resizeArea(image: GrayImage, width: number, height: number): GrayImage {
  const { width: sw, height: sh, data } = image
  const horizontal = areaWeights(sw, width)
  const vertical = areaWeights(sh, height)
  const tmp = new Float32Array(width * sh)
  for (let y = 0; y < sh; y++) {
    const row = y * sw
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (const { index, weight } of horizontal[x]!) sum += data[row + index]! * weight
      tmp[y * width + x] = sum
    }
  }
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const taps = vertical[y]!
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (const { index, weight } of taps) sum += tmp[index * width + x]! * weight
      out[y * width + x] = Math.min(255, Math.round(sum))
    }
  }
  return { width, height, data: out }
}

function integral(image: GrayImage): Float64Array {
  const { width, height, data } = image
  const stride = width + 1
  const sums = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let rowSum = 0
    for (let x = 0; x < width; x++) {
      rowSum += data[y * width + x]!
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + rowSum
    }
  }
  return sums
}

/** Mean over a `size` x `size` window around each pixel, clipped at the image edges. */
function boxMean(image: GrayImage, size: number): Float32Array {
  const { width, height } = image
  const sums = integral(image)
  const stride = width + 1
  const r = size >> 1
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r)
    const y1 = Math.min(height, y + r + 1)
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(width, x + r + 1)
      const sum = sums[y1 * stride + x1]! - sums[y0 * stride + x1]! - sums[y1 * stride + x0]! + sums[y0 * stride + x0]!
      out[y * width + x] = sum / ((x1 - x0) * (y1 - y0))
    }
  }
  return out
}

/**
 * Marks pixels that are lighter (`polarity: 'light'`) or not lighter (`'dark'`)
 * than their local mean minus `offset`. Output pixels are 1 or 0.
 */
export function adaptiveThreshold(image: GrayImage, blockSize: number, offset: number, polarity: 'light' | 'dark'): GrayImage {
  const means = boxMean(image, blockSize)
  const { data } = image
  const out = new Uint8Array(data.length)
  const light = polarity === 'light' ? 1 : 0
  for (let i = 0; i < data.length; i++) {
    out[i] = data[i]! > Math.round(means[i]!) - offset ? light : 1 - light
  }
  return { width: image.width, height: image.height, data: out }
}

export function boxBlur(image: GrayImage, size: number): GrayImage {
  const means = boxMean(image, size)
  const out = new Uint8Array(means.length)
  for (let i = 0; i < means.length; i++) out[i] = Math.round(means[i]!)
  return { width: image.width, height: image.height, data: out }
}

/** 3x3 binomial blur with mirrored edges. */
export function blur3(image: GrayImage): GrayImage {
  const { width, height, data } = image
  const tmp = new Uint16Array(data.length)
  const mirror = (i: number, n: number) => (i < 0 ? 1 : i >= n ? n - 2 : i)
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      tmp[row + x] = data[row + mirror(x - 1, width)]! + 2 * data[row + x]! + data[row + mirror(x + 1, width)]!
    }
  }
  const out = new Uint8Array(data.length)
  for (let y = 0; y < height; y++) {
    const up = mirror(y - 1, height) * width
    const down = mirror(y + 1, height) * width
    const row = y * width
    for (let x = 0; x < width; x++) {
      out[row + x] = (tmp[up + x]! + 2 * tmp[row + x]! + tmp[down + x]! + 8) >> 4
    }
  }
  return { width, height, data: out }
}

function slidingExtreme(
  src: Uint8Array,
  dst: Uint8Array,
  start: number,
  step: number,
  length: number,
  size: number,
  isMin: boolean,
  queue: Int32Array,
) {
  const anchor = size >> 1
  let head = 0
  let tail = 0
  let next = 0
  for (let i = 0; i < length; i++) {
    const hi = Math.min(length - 1, i - anchor + size - 1)
    while (next <= hi) {
      const v = src[start + next * step]!
      while (tail > head) {
        const last = src[start + queue[tail - 1]! * step]!
        if (isMin ? last >= v : last <= v) tail--
        else break
      }
      queue[tail++] = next++
    }
    while (queue[head]! < i - anchor) head++
    dst[start + i * step] = src[start + queue[head]! * step]!
  }
}

function rectFilter(image: GrayImage, size: number, isMin: boolean): GrayImage {
  const { width, height, data } = image
  const tmp = new Uint8Array(data.length)
  const out = new Uint8Array(data.length)
  const queue = new Int32Array(Math.max(width, height))
  for (let y = 0; y < height; y++) slidingExtreme(data, tmp, y * width, 1, width, size, isMin, queue)
  for (let x = 0; x < width; x++) slidingExtreme(tmp, out, x, width, height, size, isMin, queue)
  return { width, height, data: out }
}

/** Morphological opening with a `size` x `size` square. */
export function open(image: GrayImage, size: number): GrayImage {
  return rectFilter(rectFilter(image, size, true), size, false)
}

/** Morphological closing with a `size` x `size` square. */
export function close(image: GrayImage, size: number): GrayImage {
  return rectFilter(rectFilter(image, size, false), size, true)
}

/** `255 * a / b` per pixel, saturated, and 0 where `b` is 0. */
export function divide(a: GrayImage, b: GrayImage): GrayImage {
  const out = new Uint8Array(a.data.length)
  for (let i = 0; i < out.length; i++) {
    const d = b.data[i]!
    out[i] = d ? Math.min(255, Math.round((a.data[i]! * 255) / d)) : 0
  }
  return { width: a.width, height: a.height, data: out }
}

/**
 * Bilinear perspective warp. `sourceFromTarget` maps output pixel coordinates
 * to source coordinates. Samples outside the source take the nearest edge
 * pixel, or `fill` when given.
 */
export function warpPerspective(image: GrayImage, sourceFromTarget: Mat3, width: number, height: number, fill?: number): GrayImage {
  const { width: sw, height: sh, data } = image
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = sourceFromTarget
  const out = new Uint8Array(width * height)
  const replicate = fill === undefined
  const at = (px: number, py: number) => (px < 0 || py < 0 ? fill! : data[py * sw + px]!)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const w = m6 * x + m7 * y + m8
      let sx = (m0 * x + m1 * y + m2) / w
      let sy = (m3 * x + m4 * y + m5) / w
      if (replicate) {
        sx = Math.min(sw - 1, Math.max(0, sx))
        sy = Math.min(sh - 1, Math.max(0, sy))
      }
      else if (!(sx > -1 && sy > -1 && sx < sw && sy < sh)) {
        out[y * width + x] = fill
        continue
      }
      const x0 = Math.floor(sx)
      const y0 = Math.floor(sy)
      const fx = sx - x0
      const fy = sy - y0
      const x1 = Math.min(sw - 1, x0 + 1)
      const y1 = Math.min(sh - 1, y0 + 1)
      const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx
      const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx
      out[y * width + x] = Math.round(top * (1 - fy) + bottom * fy)
    }
  }
  return { width, height, data: out }
}
