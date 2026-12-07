import type { OcrLine, ResolvedClue } from './clues'
import { gridSlots, readClues } from './clues'
import type { DetectedGrid } from './grid'
import type { Envelope, VisionRequest, VisionResponse } from './worker'

export interface CrosswordScan {
  grid: DetectedGrid
  clues: ResolvedClue[]
}

function connect(worker: Worker) {
  let next = 0
  const pending = new Map<number, (response: VisionResponse) => void>()
  worker.onmessage = ({ data }: MessageEvent<Envelope<VisionResponse>>) => {
    pending.get(data.id)?.(data)
    pending.delete(data.id)
  }
  worker.onerror = (event) => {
    for (const settle of pending.values()) settle({ type: 'error', message: event.message || 'Image processing failed' })
    pending.clear()
  }
  return <T extends VisionResponse['type']>(request: VisionRequest, expected: T) => {
    const id = next++
    return new Promise<Extract<VisionResponse, { type: T }>>((resolve, reject) => {
      pending.set(id, (response) => {
        if (response.type === expected) resolve(response as Extract<VisionResponse, { type: T }>)
        else reject(new Error(response.type === 'error' ? response.message : `Unexpected ${response.type} response`))
      })
      worker.postMessage({ ...request, id } satisfies Envelope<VisionRequest>)
    })
  }
}

/** tesseract.js fetches these at runtime; the `tesseract-assets` module copies the files into `public/` at build time. */
const ocrAssets = {
  workerPath: '/tesseract/worker.min.js',
  corePath: '/tesseract/core',
  langPath: '/tesseract/lang',
}

async function createOcr() {
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  try {
    const ocr = await createWorker('eng', OEM.LSTM_ONLY, ocrAssets)
    await ocr.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' })
    return ocr
  }
  catch (cause) {
    throw new Error('Couldn\'t load text recognition. Check your connection and try again.', { cause })
  }
}

function asError(thrown: unknown) {
  if (thrown instanceof Error) return thrown
  return new Error(typeof thrown === 'string' && thrown ? thrown : 'Image processing failed')
}

/**
 * Finds the crossword grid in an image and reads its clues. Resolves to
 * `null` when the image has no recognisable grid. Aborting `signal` rejects
 * with its reason and stops both workers.
 */
export async function scanCrossword(image: Blob, onProgress: (message: string) => void = () => {}, signal?: AbortSignal): Promise<CrosswordScan | null> {
  signal?.throwIfAborted()
  const vision = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const ocrReady = createOcr()
  ocrReady.catch(() => {})
  const aborted = Promise.withResolvers<never>()
  aborted.promise.catch(() => {})
  const abort = () => aborted.reject(signal?.reason)
  signal?.addEventListener('abort', abort, { once: true })
  try {
    return await Promise.race([scan(vision, ocrReady, image, onProgress), aborted.promise])
  }
  catch (error) {
    throw signal?.aborted ? error : asError(error)
  }
  finally {
    signal?.removeEventListener('abort', abort)
    vision.terminate()
    ocrReady.then(ocr => ocr.terminate()).catch(() => {})
  }
}

async function scan(vision: Worker, ocrReady: ReturnType<typeof createOcr>, image: Blob, onProgress: (message: string) => void): Promise<CrosswordScan | null> {
  const call = connect(vision)
  onProgress('Detecting crossword grid…')
  const analysed = await call({ type: 'analyse', image }, 'analysed')
  if (!analysed.grid) return null

  onProgress('Reading clues…')
  const ocr = await ocrReady
  const { clues } = await readClues({
    slots: gridSlots(analysed.grid.cells),
    partitions: analysed.partitions,
    page: async variant => variant === 'plain' ? analysed.page : (await call({ type: 'flatten' }, 'flattened')).page,
    recognise: async (page, rectangle) => {
      const { data } = await ocr.recognize(new Blob([page as Uint8Array<ArrayBuffer>]), { rectangle }, { blocks: true, text: true })
      return (data.blocks ?? [])
        .flatMap(b => b.paragraphs.flatMap(p => p.lines))
        .map((l): OcrLine => ({ text: l.text.replace(/\s+/g, ' ').trim(), bbox: l.bbox }))
        .filter(l => l.text)
    },
    onPass: (pass, total) => onProgress(`Reading clues (pass ${pass} of ${total})…`),
  })
  return { grid: analysed.grid, clues }
}
