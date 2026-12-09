import { describe, expect, it, vi } from 'vitest'
import type { ScanSource } from '#shared/types/grid'
import type { ScanBackend, ScanMeta } from '../../app/utils/scan-storage'
import { createScanStorage } from '../../app/utils/scan-storage'

const sampleSource: ScanSource = {
  corners: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]],
  rows: 15,
  cols: 15,
  clues: {
    '1-across': { corners: [[0.1, 0.7], [0.5, 0.7], [0.5, 0.75], [0.1, 0.75]], aspect: 8 },
  },
}

const blobOf = (size: number, tag = 'a') => new Blob([tag.repeat(size)], { type: 'image/jpeg' })

function createMemoryBackend(options: { failFirstPutWithQuota?: boolean, quotaBytes?: number } = {}) {
  const metas = new Map<string, ScanMeta>()
  const images = new Map<string, Blob>()
  let failOnce = options.failFirstPutWithQuota ?? false

  const totalBytes = () => [...images.values()].reduce((sum, blob) => sum + blob.size, 0)

  const quotaError = () => {
    const error = new Error('Storage quota exceeded')
    error.name = 'QuotaExceededError'
    return error
  }

  const backend: ScanBackend = {
    async get(key) {
      const meta = metas.get(key)
      const image = images.get(key)
      if (!meta || !image) return null
      return { meta: { ...meta }, image }
    },
    async listMeta() {
      return [...metas.values()].map(meta => ({ ...meta }))
    },
    async put(meta, image) {
      if (failOnce) {
        failOnce = false
        throw quotaError()
      }
      if (options.quotaBytes !== undefined) {
        const existingSize = images.get(meta.key)?.size ?? 0
        if (totalBytes() - existingSize + image.size > options.quotaBytes) throw quotaError()
      }
      metas.set(meta.key, { ...meta })
      images.set(meta.key, image)
    },
    async putIfUnchanged(expectedUpdatedAt, meta, image) {
      const current = metas.get(meta.key)
      if (!current || current.updatedAt !== expectedUpdatedAt || current.compact) return false
      metas.set(meta.key, { ...meta })
      images.set(meta.key, image)
      return true
    },
    async touch(key, updatedAt) {
      const current = metas.get(key)
      if (current) metas.set(key, { ...current, updatedAt })
    },
    async move(previousKey, nextKey, source, updatedAt, fallbackImage) {
      const previousMeta = metas.get(previousKey)
      const existingImage = images.get(previousKey)
      const image = existingImage ?? fallbackImage ?? null
      if (!image) return false
      if (previousKey !== nextKey) {
        metas.delete(previousKey)
        images.delete(previousKey)
      }
      metas.set(nextKey, {
        key: nextKey,
        source,
        size: image.size,
        compact: existingImage ? (previousMeta?.compact ?? false) : false,
        updatedAt,
      })
      images.set(nextKey, image)
      return true
    },
    async remove(keys) {
      for (const key of keys) {
        metas.delete(key)
        images.delete(key)
      }
    },
  }

  return { backend, metas, images }
}

describe('createScanStorage', () => {
  it('should keep recent scans at full size while within the soft budget', async () => {
    const { backend, metas } = createMemoryBackend()
    const reencode = vi.fn(async () => blobOf(200))
    let clock = 100
    const storage = createScanStorage({
      backend,
      reencode,
      softBudgetBytes: 2500,
      hardBudgetBytes: 4000,
      now: () => ++clock,
    })

    await storage.saveScan('first', blobOf(1000, 'a'), sampleSource)
    await storage.saveScan('second', blobOf(1000, 'b'), sampleSource)
    await storage.flushMaintenance()

    expect(reencode).not.toHaveBeenCalled()
    expect(metas.get('first')).toMatchObject({ size: 1000, compact: false })
    expect(metas.get('second')).toMatchObject({ size: 1000, compact: false })

    const loaded = await storage.loadScan('first')
    expect(loaded?.image.size).toBe(1000)
    expect(loaded?.source).toEqual(sampleSource)
  })

  it('should re-encode oldest scans first when exceeding the soft budget and leave the newest scan full size', async () => {
    const { backend, metas } = createMemoryBackend()
    const reencode = vi.fn(async (blob: Blob) => blobOf(Math.floor(blob.size / 4), 'c'))
    let clock = 100
    const storage = createScanStorage({
      backend,
      reencode,
      softBudgetBytes: 2500,
      hardBudgetBytes: 4000,
      now: () => ++clock,
    })

    await storage.saveScan('old', blobOf(1000, 'a'), sampleSource)
    await storage.saveScan('mid', blobOf(1000, 'b'), sampleSource)
    await storage.saveScan('newest', blobOf(1000, 'c'), sampleSource)
    await storage.flushMaintenance()

    expect(reencode).toHaveBeenCalledTimes(1)
    expect(metas.get('old')).toMatchObject({ size: 250, compact: true })
    expect(metas.get('mid')).toMatchObject({ size: 1000, compact: false })
    expect(metas.get('newest')).toMatchObject({ size: 1000, compact: false })
  })

  it('should keep the original image when re-encoding does not shrink it and avoid retrying it', async () => {
    const { backend, metas } = createMemoryBackend()
    const reencode = vi.fn(async (blob: Blob) => blobOf(blob.size + 100, 'x'))
    let clock = 100
    const storage = createScanStorage({
      backend,
      reencode,
      softBudgetBytes: 1500,
      hardBudgetBytes: 5000,
      now: () => ++clock,
    })

    await storage.saveScan('a', blobOf(1000, 'a'), sampleSource)
    await storage.saveScan('b', blobOf(1000, 'b'), sampleSource)
    await storage.flushMaintenance()

    expect(reencode).toHaveBeenCalledTimes(1)
    expect(metas.get('a')).toMatchObject({ size: 1000, compact: true })

    await storage.saveScan('c', blobOf(1000, 'c'), sampleSource)
    await storage.flushMaintenance()

    expect(reencode).toHaveBeenCalledTimes(2)
    expect(metas.get('b')).toMatchObject({ size: 1000, compact: true })
  })

  it.each([
    { policy: 'hard byte budget', hardBudgetBytes: 1800, maxScans: 30 },
    { policy: 'scan count cap', hardBudgetBytes: 5000, maxScans: 2 },
  ])('should evict least-recently-used scans for $policy alone', async ({ hardBudgetBytes, maxScans }) => {
    const { backend, metas } = createMemoryBackend()
    const reencode = vi.fn(async (blob: Blob) => blobOf(Math.floor(blob.size / 2)))
    let clock = 100
    const storage = createScanStorage({
      backend,
      reencode,
      softBudgetBytes: 1500,
      hardBudgetBytes,
      maxScans,
      now: () => ++clock,
    })

    await storage.saveScan('first', blobOf(1000), sampleSource)
    await storage.saveScan('second', blobOf(1000), sampleSource)
    await storage.flushMaintenance()

    await storage.loadScan('first')
    await storage.saveScan('third', blobOf(1000), sampleSource)
    await storage.flushMaintenance()

    expect(metas.has('second')).toBe(false)
    expect(metas.has('first')).toBe(true)
    expect(metas.has('third')).toBe(true)
  })

  it('should recover from QuotaExceededError by compacting or evicting older scans and compacting the new scan if needed', async () => {
    const { backend, metas } = createMemoryBackend({ quotaBytes: 1500 })
    const reencode = vi.fn(async (blob: Blob) => blobOf(Math.floor(blob.size / 4)))
    let clock = 100
    const storage = createScanStorage({
      backend,
      reencode,
      softBudgetBytes: 5000,
      hardBudgetBytes: 6000,
      now: () => ++clock,
    })

    await storage.saveScan('old', blobOf(1200), sampleSource)
    await storage.saveScan('fresh', blobOf(1200), sampleSource)
    await storage.flushMaintenance()

    expect(metas.get('old')).toMatchObject({ size: 300, compact: true })
    expect(metas.get('fresh')).toMatchObject({ size: 1200, compact: false })

    await storage.saveScan('huge', blobOf(2000), sampleSource)
    await storage.flushMaintenance()
    expect(metas.get('huge')).toMatchObject({ size: 500, compact: true })
  })

  it('should re-key and update source on replaceScan and delete on deleteScan', async () => {
    const { backend, metas } = createMemoryBackend()
    let clock = 100
    const storage = createScanStorage({ backend, now: () => ++clock })

    await storage.saveScan('before', blobOf(800), sampleSource)
    const resized: ScanSource = { ...sampleSource, rows: 16 }
    await storage.replaceScan('before', 'after', resized)

    expect(metas.has('before')).toBe(false)
    expect(await storage.loadScan('after')).toMatchObject({ source: resized })

    await storage.deleteScan('after')
    expect(await storage.loadScan('after')).toBeNull()
  })

  it('should persist unclaimed clues across scan saves, replacements, and removal', async () => {
    const { backend } = createMemoryBackend()
    const storage = createScanStorage({ backend })
    const unclaimed: NonNullable<ScanSource['unclaimed']> = [
      { number: 99, direction: 'across', text: 'Unmatched OCR clue (3)' },
    ]
    const source: ScanSource = { ...sampleSource, unclaimed }

    await storage.saveScan('original', blobOf(100), source)
    await storage.flushMaintenance()

    const reopened = createScanStorage({ backend })
    expect((await reopened.loadScan('original'))?.source.unclaimed).toEqual(unclaimed)

    const updated = [{ ...unclaimed[0]!, text: 'Corrected unmatched clue (3)' }]
    await reopened.replaceScan('original', 'edited', { ...source, unclaimed: updated })
    await reopened.flushMaintenance()
    expect((await reopened.loadScan('edited'))?.source.unclaimed).toEqual(updated)

    await reopened.replaceScan('edited', 'edited', { ...source, unclaimed: [] })
    expect((await reopened.loadScan('edited'))?.source.unclaimed ?? []).toEqual([])
  })

  it('should not resurrect a scan deleted while compaction is running', async () => {
    const { backend, metas } = createMemoryBackend()
    const started = Promise.withResolvers<undefined>()
    const gate = Promise.withResolvers<Blob>()
    let clock = 100
    const storage = createScanStorage({
      backend,
      reencode: () => {
        started.resolve(undefined)
        return gate.promise
      },
      softBudgetBytes: 1500,
      now: () => ++clock,
    })

    await storage.saveScan('old', blobOf(1000), sampleSource)
    await storage.flushMaintenance()
    await storage.saveScan('new', blobOf(1000), sampleSource)
    await started.promise
    await storage.deleteScan('old')
    gate.resolve(blobOf(200))
    await storage.flushMaintenance()

    expect(metas.has('old')).toBe(false)
    expect(metas.has('new')).toBe(true)
  })

  it('should degrade cleanly when IndexedDB is unavailable', async () => {
    const storage = createScanStorage({ backend: null })
    await expect(storage.saveScan('a', blobOf(100), sampleSource)).resolves.toBeUndefined()
    await expect(storage.loadScan('a')).resolves.toBeNull()
    await expect(storage.replaceScan('a', 'b', sampleSource, blobOf(100))).resolves.toBeUndefined()
    await expect(storage.deleteScan('a')).resolves.toBeUndefined()
  })

  it('should not resurrect deleted metadata or overwrite fresher fields when touching recency', async () => {
    const { backend, metas } = createMemoryBackend()
    let clock = 100
    const storage = createScanStorage({ backend, now: () => ++clock })

    await storage.saveScan('a', blobOf(500), sampleSource)
    await backend.remove(['a'])
    await backend.touch('a', 999)
    expect(metas.has('a')).toBe(false)

    await storage.saveScan('b', blobOf(500), sampleSource)
    await backend.put({ ...metas.get('b')!, size: 200, compact: true }, blobOf(200))
    await backend.touch('b', 999)
    expect(metas.get('b')).toMatchObject({ size: 200, compact: true, updatedAt: 999 })
  })

  it('should try compacting the incoming photo before evicting stored scans on quota error', async () => {
    const { backend, metas } = createMemoryBackend({ quotaBytes: 1000 })
    let clock = 100
    const storage = createScanStorage({
      backend,
      softBudgetBytes: 5000,
      hardBudgetBytes: 6000,
      reencode: async blob => blob.size > 1000 ? blobOf(150, 'c') : blob,
      now: () => ++clock,
    })

    await storage.saveScan('old', blobOf(800, 'a'), sampleSource)
    await storage.flushMaintenance()
    await storage.saveScan('incoming', blobOf(1200, 'b'), sampleSource)
    await storage.flushMaintenance()

    expect(metas.get('old')).toMatchObject({ size: 800, compact: true })
    expect(metas.get('incoming')).toMatchObject({ size: 150, compact: true })
  })

  it('should evict an older scan when browser quota is below the soft budget', async () => {
    const { backend } = createMemoryBackend({ quotaBytes: 1000 })
    let clock = 100
    const storage = createScanStorage({
      backend,
      softBudgetBytes: 5000,
      hardBudgetBytes: 6000,
      reencode: async blob => blob,
      now: () => ++clock,
    })

    await storage.saveScan('old', blobOf(800, 'a'), sampleSource)
    await storage.flushMaintenance()
    await storage.saveScan('new', blobOf(800, 'b'), sampleSource)
    await storage.flushMaintenance()

    expect(await storage.loadScan('new')).not.toBeNull()
  })

  it('should handle listMeta errors during quota recovery without rejecting', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { backend } = createMemoryBackend({ quotaBytes: 100 })
      const failingBackend: ScanBackend = {
        ...backend,
        async listMeta() {
          throw new Error('IndexedDB unavailable')
        },
      }
      const storage = createScanStorage({
        backend: failingBackend,
        reencode: async blob => blob,
      })
      await expect(storage.saveScan('a', blobOf(500), sampleSource)).resolves.toBeUndefined()
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('should protect a scan saved again while compaction is pending', async () => {
    const { backend } = createMemoryBackend()
    const started = Promise.withResolvers<undefined>()
    const gate = Promise.withResolvers<Blob>()
    let clock = 0
    const storage = createScanStorage({
      backend,
      softBudgetBytes: 1500,
      hardBudgetBytes: 1800,
      now: () => ++clock,
      reencode: () => {
        started.resolve(undefined)
        return gate.promise
      },
    })

    await storage.saveScan('a', blobOf(1000, 'a'), sampleSource)
    await storage.flushMaintenance()
    await storage.saveScan('b', blobOf(1000, 'b'), sampleSource)
    await started.promise
    await storage.saveScan('a', blobOf(1000, 'a'), sampleSource)
    gate.resolve(blobOf(200, 'c'))
    await storage.flushMaintenance()

    expect(await storage.loadScan('a')).not.toBeNull()
  })
})
