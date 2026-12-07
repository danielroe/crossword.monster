import { encodeBmp } from './bmp'
import type { DetectedGrid } from './grid'
import { detectGrid } from './grid'
import { toGray } from './image'
import type { ClueSheet } from './page'
import { flattenBackground, prepareClueSheet } from './page'

export type VisionRequest
  = | { type: 'analyse', image: Blob }
    | { type: 'flatten' }

export type VisionResponse
  = | { type: 'analysed', grid: DetectedGrid | null, page: Uint8Array<ArrayBuffer>, partitions: ClueSheet['partitions'] }
    | { type: 'flattened', page: Uint8Array<ArrayBuffer> }
    | { type: 'error', message: string }

export type Envelope<T> = T & { id: number }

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
      const gray = toGray(await decode(request.image))
      const grid = detectGrid(gray)
      sheet = prepareClueSheet(gray, grid)
      const page = encodeBmp(sheet.image)
      scope.postMessage({ id: request.id, type: 'analysed', grid, page, partitions: sheet.partitions }, [page.buffer])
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
