import { encodeBmp } from './bmp'
import type { Mat3 } from './geometry'
import type { DetectedGrid } from './grid'
import { detectGrid } from './grid'
import { toGray } from './image'
import type { ClueSheet, Rect } from './page'
import { flattenBackground, prepareClueSheet } from './page'

export type VisionRequest
  = | { type: 'analyse', image: Blob }
    | { type: 'flatten' }

export type VisionResponse
  = | { type: 'analysed', grid: DetectedGrid | null, imageSize: Size, page: Uint8Array<ArrayBuffer>, pageSize: Size, pageGrid?: Rect, partitions: ClueSheet['partitions'], sourceFromTarget?: Mat3 }
    | { type: 'flattened', page: Uint8Array<ArrayBuffer> }
    | { type: 'error', message: string }

export type Envelope<T> = T & { id: number }

export interface Size {
  width: number
  height: number
}

/** Longest side, in pixels, that images are decoded at. */
const MAX_INPUT = 3200

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Envelope<VisionRequest>>) => void) | null
  postMessage: (message: Envelope<VisionResponse>, transfer?: Transferable[]) => void
}

let sheet: ClueSheet | null = null

async function decode(blob: Blob) {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, MAX_INPUT / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return { width, height, data: context.getImageData(0, 0, width, height).data }
}

scope.onmessage = async ({ data: request }) => {
  try {
    if (request.type === 'analyse') {
      const decoded = await decode(request.image)
      const gray = toGray(decoded)
      const grid = detectGrid(gray)
      sheet = prepareClueSheet(gray, grid)
      const page = encodeBmp(sheet.image)
      const imageSize = { width: decoded.width, height: decoded.height }
      const pageSize = { width: sheet.image.width, height: sheet.image.height }
      scope.postMessage({ id: request.id, type: 'analysed', grid, imageSize, page, pageSize, pageGrid: sheet.grid, partitions: sheet.partitions, sourceFromTarget: sheet.sourceFromTarget }, [page.buffer])
    }
    else {
      if (!sheet) throw new Error('No page to flatten')
      const page = encodeBmp(flattenBackground(sheet.image))
      scope.postMessage({ id: request.id, type: 'flattened', page }, [page.buffer])
    }
  }
  catch (error) {
    scope.postMessage({ id: request.id, type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
