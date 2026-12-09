import type { ScanSource } from '#shared/types/grid'

const DB_NAME = 'crossword_scans'
const DB_VERSION = 1
const META_STORE = 'meta'
const IMAGE_STORE = 'images'

const DEFAULT_SOFT_BUDGET = 25 * 1024 * 1024
const DEFAULT_HARD_BUDGET = 40 * 1024 * 1024
const DEFAULT_MAX_SCANS = 30
const MAX_COMPACT_DIM = 2400
const COMPACT_QUALITY = 0.82

export interface ScanMeta {
  key: string
  source: ScanSource
  size: number
  compact: boolean
  updatedAt: number
}

export interface StoredScan {
  image: Blob
  source: ScanSource
}

export interface ScanBackend {
  get: (key: string) => Promise<{ meta: ScanMeta, image: Blob } | null>
  listMeta: () => Promise<ScanMeta[]>
  put: (meta: ScanMeta, image: Blob) => Promise<void>
  putIfUnchanged: (expectedUpdatedAt: number, meta: ScanMeta, image: Blob) => Promise<boolean>
  touch: (key: string, updatedAt: number) => Promise<void>
  move: (previousKey: string, nextKey: string, source: ScanSource, updatedAt: number, fallbackImage?: Blob | null) => Promise<boolean>
  remove: (keys: string[]) => Promise<void>
}

export interface ScanStorageOptions {
  backend?: ScanBackend | null
  reencode?: (blob: Blob) => Promise<Blob | null>
  softBudgetBytes?: number
  hardBudgetBytes?: number
  maxScans?: number
  now?: () => number
}

function plainSource(source: ScanSource): ScanSource {
  return {
    corners: source.corners.map(([x, y]) => [x, y]),
    rows: source.rows,
    cols: source.cols,
    ...(source.clues
      ? {
          clues: Object.fromEntries(
            Object.entries(source.clues).map(([key, clue]) => [key, {
              corners: clue.corners.map(([x, y]) => [x, y]),
              aspect: clue.aspect,
            }]),
          ),
        }
      : {}),
    ...(source.unclaimed?.length
      ? {
          unclaimed: source.unclaimed.map(({ number, direction, text }) => ({ number, direction, text })),
        }
      : {}),
  }
}

function isQuotaError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
}

function requestPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function createIndexedDbBackend(): ScanBackend | null {
  if (typeof indexedDB === 'undefined') return null

  let dbPromise: Promise<IDBDatabase> | null = null

  function openDb(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains(IMAGE_STORE)) {
          db.createObjectStore(IMAGE_STORE)
        }
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          dbPromise = null
        }
        db.onclose = () => {
          dbPromise = null
        }
        resolve(db)
      }
      request.onerror = () => {
        dbPromise = null
        reject(request.error ?? new Error('Failed to open IndexedDB'))
      }
      request.onblocked = () => {
        dbPromise = null
        reject(new Error('IndexedDB open blocked'))
      }
    })
    return dbPromise
  }

  return {
    async get(key) {
      const db = await openDb()
      const tx = db.transaction([META_STORE, IMAGE_STORE], 'readonly')
      const [meta, image] = await Promise.all([
        requestPromise(tx.objectStore(META_STORE).get(key) as IDBRequest<ScanMeta | undefined>),
        requestPromise(tx.objectStore(IMAGE_STORE).get(key) as IDBRequest<Blob | undefined>),
      ])
      if (!meta || !(image instanceof Blob)) return null
      return { meta, image }
    },

    async listMeta() {
      const db = await openDb()
      const tx = db.transaction(META_STORE, 'readonly')
      return await requestPromise(tx.objectStore(META_STORE).getAll() as IDBRequest<ScanMeta[]>)
    },

    async put(meta, image) {
      const db = await openDb()
      const tx = db.transaction([META_STORE, IMAGE_STORE], 'readwrite')
      tx.objectStore(META_STORE).put(meta)
      tx.objectStore(IMAGE_STORE).put(image, meta.key)
      await transactionDone(tx)
    },

    async putIfUnchanged(expectedUpdatedAt, meta, image) {
      const db = await openDb()
      const tx = db.transaction([META_STORE, IMAGE_STORE], 'readwrite')
      const metaStore = tx.objectStore(META_STORE)
      const current = await requestPromise(metaStore.get(meta.key) as IDBRequest<ScanMeta | undefined>)
      if (!current || current.updatedAt !== expectedUpdatedAt || current.compact) {
        await transactionDone(tx)
        return false
      }
      metaStore.put(meta)
      tx.objectStore(IMAGE_STORE).put(image, meta.key)
      await transactionDone(tx)
      return true
    },

    async touch(key, updatedAt) {
      const db = await openDb()
      const tx = db.transaction(META_STORE, 'readwrite')
      const metaStore = tx.objectStore(META_STORE)
      const current = await requestPromise(metaStore.get(key) as IDBRequest<ScanMeta | undefined>)
      if (current) metaStore.put({ ...current, updatedAt })
      await transactionDone(tx)
    },

    async move(previousKey, nextKey, source, updatedAt, fallbackImage) {
      const db = await openDb()
      const tx = db.transaction([META_STORE, IMAGE_STORE], 'readwrite')
      const metaStore = tx.objectStore(META_STORE)
      const imageStore = tx.objectStore(IMAGE_STORE)

      const [previousMeta, existingImage] = await Promise.all([
        requestPromise(metaStore.get(previousKey) as IDBRequest<ScanMeta | undefined>),
        requestPromise(imageStore.get(previousKey) as IDBRequest<Blob | undefined>),
      ])

      const image = existingImage instanceof Blob ? existingImage : (fallbackImage ?? null)
      if (!image) {
        await transactionDone(tx)
        return false
      }

      if (previousKey !== nextKey) {
        metaStore.delete(previousKey)
        imageStore.delete(previousKey)
      }

      metaStore.put({
        key: nextKey,
        source,
        size: image.size,
        compact: existingImage instanceof Blob ? (previousMeta?.compact ?? false) : false,
        updatedAt,
      } satisfies ScanMeta)
      if (previousKey !== nextKey || !(existingImage instanceof Blob)) {
        imageStore.put(image, nextKey)
      }

      await transactionDone(tx)
      return true
    },

    async remove(keys) {
      if (!keys.length) return
      const db = await openDb()
      const tx = db.transaction([META_STORE, IMAGE_STORE], 'readwrite')
      const metaStore = tx.objectStore(META_STORE)
      const imageStore = tx.objectStore(IMAGE_STORE)
      for (const key of keys) {
        metaStore.delete(key)
        imageStore.delete(key)
      }
      await transactionDone(tx)
    },
  }
}

async function defaultReencode(blob: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function') return null
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, MAX_COMPACT_DIM / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) return null
      context.fillStyle = '#fff'
      context.fillRect(0, 0, width, height)
      context.drawImage(bitmap, 0, 0, width, height)
      return await canvas.convertToBlob({ type: 'image/jpeg', quality: COMPACT_QUALITY })
    }

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return null
      context.fillStyle = '#fff'
      context.fillRect(0, 0, width, height)
      context.drawImage(bitmap, 0, 0, width, height)
      return await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', COMPACT_QUALITY))
    }

    return null
  }
  catch {
    return null
  }
  finally {
    bitmap?.close()
  }
}

/**
 * Creates a scan persistence store that keeps recent photos at full resolution
 * and re-encodes or evicts older ones once the store approaches its budget.
 */
export function createScanStorage(options: ScanStorageOptions = {}) {
  const getBackend = () => options.backend === undefined ? createIndexedDbBackend() : options.backend
  const reencode = options.reencode ?? defaultReencode
  const softBudgetBytes = options.softBudgetBytes ?? DEFAULT_SOFT_BUDGET
  const hardBudgetBytes = options.hardBudgetBytes ?? DEFAULT_HARD_BUDGET
  const maxScans = options.maxScans ?? DEFAULT_MAX_SCANS
  const now = options.now ?? (() => Date.now())

  let backend: ScanBackend | null | undefined
  let maintenance: Promise<void> = Promise.resolve()
  let latestKey: string | undefined

  function resolveBackend(): ScanBackend | null {
    if (backend === undefined) backend = getBackend()
    return backend
  }

  async function runMaintenance(keepKey?: string, aggressive = false): Promise<void> {
    const store = resolveBackend()
    if (!store) return

    const isProtected = (key: string) => key === (latestKey ?? keepKey)

    try {
      let entries = (await store.listMeta()).sort((a, b) => a.updatedAt - b.updatedAt)
      let total = entries.reduce((sum, entry) => sum + entry.size, 0)
      let compacted = false

      if (aggressive || total > softBudgetBytes) {
        for (const entry of entries) {
          if (!aggressive && total <= softBudgetBytes) break
          if (isProtected(entry.key) || entry.compact) continue

          const record = await store.get(entry.key)
          if (!record || record.meta.updatedAt !== entry.updatedAt || record.meta.compact) continue

          compacted = true
          const smaller = await reencode(record.image)
          const nextImage = smaller && smaller.size < record.image.size ? smaller : record.image
          const updated: ScanMeta = {
            ...record.meta,
            size: nextImage.size,
            compact: true,
          }
          const written = await store.putIfUnchanged(entry.updatedAt, updated, nextImage)
          if (written) {
            total += nextImage.size - entry.size
            entry.size = nextImage.size
            entry.compact = true
          }
        }
      }

      if (compacted) {
        entries = (await store.listMeta()).sort((a, b) => a.updatedAt - b.updatedAt)
        total = entries.reduce((sum, entry) => sum + entry.size, 0)
      }

      const toEvict: string[] = []
      let remaining = entries.length
      for (const entry of entries) {
        if (isProtected(entry.key)) continue
        if (!aggressive && total <= hardBudgetBytes && remaining <= maxScans) break
        if (aggressive && total <= softBudgetBytes && remaining <= maxScans) break
        toEvict.push(entry.key)
        total -= entry.size
        remaining--
      }

      if (toEvict.length) await store.remove(toEvict)
    }
    catch (error) {
      console.error('Failed to maintain scan storage:', error)
    }
  }

  function enqueueMaintenance(keepKey?: string, aggressive = false): Promise<void> {
    maintenance = maintenance
      .catch(() => {})
      .then(() => runMaintenance(keepKey, aggressive))
    return maintenance
  }

  async function saveScan(key: string, image: Blob, source: ScanSource): Promise<void> {
    const store = resolveBackend()
    if (!store || !key) return

    latestKey = key
    const meta: ScanMeta = {
      key,
      source: plainSource(source),
      size: image.size,
      compact: false,
      updatedAt: now(),
    }

    try {
      await store.put(meta, image)
    }
    catch (error) {
      if (!isQuotaError(error)) {
        console.error('Failed to save scanned photo:', error)
        return
      }
      await enqueueMaintenance(key, true)
      try {
        await store.put(meta, image)
      }
      catch (retryError) {
        if (!isQuotaError(retryError)) {
          console.error('Failed to save scanned photo:', retryError)
          return
        }
        try {
          let candidateMeta = meta
          let candidateImage = image
          const smaller = await reencode(image)
          if (smaller && smaller.size < image.size) {
            candidateMeta = { ...meta, size: smaller.size, compact: true }
            candidateImage = smaller
            try {
              await store.put(candidateMeta, candidateImage)
              void enqueueMaintenance(key, false)
              return
            }
            catch (compactError) {
              if (!isQuotaError(compactError)) {
                console.error('Failed to save compacted photo:', compactError)
                return
              }
            }
          }

          const older = (await store.listMeta())
            .filter(entry => entry.key !== key)
            .sort((a, b) => a.updatedAt - b.updatedAt)
          let stored = false
          for (const entry of older) {
            try {
              await store.remove([entry.key])
              await store.put(candidateMeta, candidateImage)
              stored = true
              break
            }
            catch (evictError) {
              if (!isQuotaError(evictError)) {
                console.error('Failed to save scanned photo:', evictError)
                return
              }
            }
          }
          if (!stored) return
        }
        catch (recoveryError) {
          console.error('Failed to save scanned photo:', recoveryError)
          return
        }
      }
    }

    void enqueueMaintenance(key, false)
  }

  async function loadScan(key: string): Promise<StoredScan | null> {
    const store = resolveBackend()
    if (!store || !key) return null

    try {
      const record = await store.get(key)
      if (!record) return null

      void store.touch(key, now()).catch(() => {})
      return { image: record.image, source: record.meta.source }
    }
    catch (error) {
      console.error('Failed to load scanned photo:', error)
      return null
    }
  }

  async function replaceScan(
    previousKey: string,
    nextKey: string,
    source: ScanSource,
    fallbackImage?: Blob | null,
  ): Promise<void> {
    const store = resolveBackend()
    if (!store || !nextKey) return

    latestKey = nextKey
    const clean = plainSource(source)
    try {
      const moved = await store.move(previousKey, nextKey, clean, now(), fallbackImage)
      if (moved) void enqueueMaintenance(nextKey, false)
    }
    catch (error) {
      if (isQuotaError(error) && fallbackImage) {
        await saveScan(nextKey, fallbackImage, clean)
        return
      }
      console.error('Failed to update scanned photo:', error)
    }
  }

  async function deleteScan(key: string): Promise<void> {
    const store = resolveBackend()
    if (!store || !key) return

    try {
      await store.remove([key])
    }
    catch (error) {
      console.error('Failed to delete scanned photo:', error)
    }
  }

  function flushMaintenance(): Promise<void> {
    return maintenance
  }

  return {
    saveScan,
    loadScan,
    replaceScan,
    deleteScan,
    flushMaintenance,
  }
}

const defaultStorage = createScanStorage()

export const saveScan = defaultStorage.saveScan
export const loadScan = defaultStorage.loadScan
export const replaceScan = defaultStorage.replaceScan
export const deleteScan = defaultStorage.deleteScan
