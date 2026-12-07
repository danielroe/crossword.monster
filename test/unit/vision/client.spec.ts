import { OEM } from 'tesseract.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DetectedGrid } from '../../../app/vision/grid'
import { scanCrossword } from '../../../app/vision/client'

const createWorker = vi.hoisted(() => vi.fn())

vi.mock('tesseract.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('tesseract.js')>()
  return { ...actual, createWorker: (...args: unknown[]) => createWorker(...args) }
})

const cell = { isBlack: false, darkness: 0, margin: 1, repaired: false }
const grid: DetectedGrid = {
  corners: [[0, 0], [20, 0], [20, 20], [0, 20]],
  rows: 2,
  cols: 2,
  cells: [[cell, cell], [cell, cell]],
  score: 1,
  separation: 1,
  symmetry: 1,
  repaired: 0,
}
const partitions = { page: [{ left: 0, top: 0, width: 10, height: 10 }] }

class VisionWorker {
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  terminate() {}
  postMessage(request: { id: number }) {
    queueMicrotask(() => this.onmessage?.({ data: { id: request.id, type: 'analysed', grid, page: new Uint8Array(), partitions } } as MessageEvent))
  }
}

const ocr = (recognize: () => Promise<never>) => ({
  setParameters: () => Promise.resolve(),
  recognize,
  terminate: () => Promise.resolve(),
})

describe('scanCrossword', () => {
  beforeEach(() => {
    vi.stubGlobal('Worker', VisionWorker)
    createWorker.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should serve tesseract from the app origin', async () => {
    createWorker.mockResolvedValue(ocr(() => Promise.reject('tesseract job failed')))

    await expect(scanCrossword(new Blob([new Uint8Array()]))).rejects.toThrow('tesseract job failed')

    expect(createWorker).toHaveBeenCalledWith('eng', OEM.LSTM_ONLY, {
      workerPath: '/tesseract/worker.min.js',
      corePath: '/tesseract/core',
      langPath: '/tesseract/lang',
    })
  })

  it('should report a setup failure without the underlying error', async () => {
    const cause = new Error('worker script unavailable')
    createWorker.mockRejectedValue(cause)

    const failure = await scanCrossword(new Blob([new Uint8Array()])).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toBe('Couldn\'t load text recognition. Check your connection and try again.')
    expect((failure as Error).cause).toBe(cause)
  })

  it('should fall back to a generic message for opaque rejections', async () => {
    createWorker.mockResolvedValue(ocr(() => Promise.reject(undefined)))

    await expect(scanCrossword(new Blob([new Uint8Array()]))).rejects.toThrow('Image processing failed')
  })
})
