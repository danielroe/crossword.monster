<script setup lang="ts">
import { ClockIcon, DocumentDuplicateIcon, SquaresPlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { useClipboard, useObjectUrl } from '@vueuse/core'
import { toast, Toaster } from 'vue-sonner'
import type { Clue, ClueSource, Crossword, Grid, ScanSource } from '#shared/types/grid'
import { recheckClues, reconcileClues } from '~/utils/clue-check'
import type { GridResize } from '~/utils/lens-transform'
import { adjustScanSource } from '~/utils/lens-transform'
import type { PuzzleHistoryEntry } from '~/utils/puzzle-history'
import type { StoredScan } from '~/utils/scan-storage'
import { deleteScan, loadScan, replaceScan, saveScan } from '~/utils/scan-storage'

const route = useRoute()

const uploadedImage = shallowRef<Blob | null>(null)
const crossword = ref<Crossword | null>(null)
const processingError = ref<string | null>(null)
const shareLink = ref('')
const editor = ref<'grid' | 'clues' | null>(null)
const skipPlateIn = ref(false)
let scanLoadToken = 0
let pendingScanRestore: { key: string, promise: Promise<StoredScan | null> } | null = null

onPrehydrate(() => {
  // Puzzle links begin with a character from the payload's version field, `I` to `P`. Anything else,
  // such as `#main`, is a page anchor.
  const first = location.hash[1]
  if (first && first >= 'I' && first <= 'P') {
    document.documentElement.classList.add('puzzle-loading')
  }
})

const photoUrl = useObjectUrl(() => uploadedImage.value)

const step = computed(() => crossword.value ? 'solve' : uploadedImage.value ? 'process' : 'upload')
const crosswordKey = computed(() => crossword.value ? encodeCrosswordData(crossword.value.grid, crossword.value.clues) : '')

const heading = useTemplateRef('heading')
const shareDialog = useTemplateRef('shareDialog')
const shareTitleId = useId()
const shareHintId = useId()
const historyEntries = shallowRef<PuzzleHistoryEntry[]>([])
const historyOpened = ref(false)
const historyDialog = useTemplateRef('historyDialog')
const historyTitleId = useId()

const { copy } = useClipboard({ legacy: true })

if (import.meta.client) {
  window.addEventListener('pwa:update-ready', () => {
    toast('A new version of crossword.monster is ready', {
      description: 'Reload when you have a moment.',
      duration: Infinity,
      action: { label: 'Reload', onClick: () => location.reload() },
    })
  })
}

useSeoMeta({
  title: () => ({
    upload: 'crossword.monster',
    process: 'Scanning | crossword.monster',
    solve: 'Solve the puzzle | crossword.monster',
  })[step.value],
  description: 'Take a photo of a printed crossword and solve it on your phone. Everything stays on your device.',
  ogTitle: 'crossword.monster | Scan, Solve, Share',
  ogDescription: 'Take a photo of a printed crossword and solve it on your phone.',
  ogImage: 'https://crossword.monster/og.png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: 'The crossword.monster logo, a crossword square with a face, in the corner of an empty grid.',
})

async function focusHeading() {
  await nextTick()
  heading.value?.focus({ preventScroll: true })
}

async function restoreScan(key: string) {
  const token = ++scanLoadToken
  const promise = loadScan(key)
  pendingScanRestore = { key, promise }
  const stored = await promise
  if (pendingScanRestore?.promise === promise) pendingScanRestore = null
  if (!stored || token !== scanLoadToken || crosswordKey.value !== key || !crossword.value) return
  uploadedImage.value = stored.image
  crossword.value = {
    ...crossword.value,
    source: stored.source,
    ...(stored.source.unclaimed?.length ? { unclaimed: stored.source.unclaimed } : {}),
  }
}

function carryPendingScan(previousKey: string, nextKey: string, transform: (source: ScanSource) => ScanSource) {
  const pending = pendingScanRestore
  if (!pending || pending.key !== previousKey) return
  const token = ++scanLoadToken
  const promise = pending.promise.then(async (stored) => {
    if (!stored) return null
    const nextSource = transform(stored.source)
    await replaceScan(previousKey, nextKey, nextSource, stored.image)
    return { image: stored.image, source: nextSource }
  })
  pendingScanRestore = { key: nextKey, promise }
  void promise.then((moved) => {
    if (pendingScanRestore?.promise === promise) pendingScanRestore = null
    if (!moved || token !== scanLoadToken || crosswordKey.value !== nextKey || !crossword.value) return
    uploadedImage.value = moved.image
    crossword.value = {
      ...crossword.value,
      source: moved.source,
      ...(moved.source.unclaimed?.length ? { unclaimed: moved.source.unclaimed } : {}),
    }
  })
}

function handleImageUpload(image: Blob) {
  scanLoadToken++
  pendingScanRestore = null
  uploadedImage.value = image
  crossword.value = null
  processingError.value = null
  focusHeading()
}

function handleProcessed(result: Crossword) {
  if (!uploadedImage.value) return
  scanLoadToken++
  pendingScanRestore = null
  skipPlateIn.value = false
  crossword.value = result
  processingError.value = null
  const key = encodeCrosswordData(result.grid, result.clues)
  if (result.source) void saveScan(key, uploadedImage.value, result.source)
  updateUrlWithShareData(result.grid, result.clues)
  trackEvent({ name: 'puzzle scanned', data: { size: `${result.grid.length}x${result.grid[0]?.length ?? 0}`, clues: result.clues.length } })
  recordPuzzleInHistory(result.grid, result.clues)
  refreshHistory()
  focusHeading()
}

function handleProcessingError(error: string) {
  processingError.value = error
  trackEvent({ name: 'scan failed' })
}

function clearState() {
  scanLoadToken++
  pendingScanRestore = null
  uploadedImage.value = null
  crossword.value = null
  processingError.value = null
  editor.value = null
  skipPlateIn.value = false
}

function startEditing(mode: 'grid' | 'clues') {
  skipPlateIn.value = true
  editor.value = mode
}

function withUnclaimed(source: ScanSource | null | undefined, unclaimed: Clue[], clueSources?: Record<string, ClueSource>): ScanSource | null | undefined {
  if (!source) return source
  const { unclaimed: _, clues: _c, ...rest } = source
  const nextClues = clueSources === undefined ? source.clues : clueSources
  return {
    ...rest,
    ...(nextClues ? { clues: nextClues } : {}),
    ...(unclaimed.length ? { unclaimed } : {}),
  }
}

function saveGrid(grid: Grid, resize?: GridResize) {
  const current = crossword.value
  if (!current) return

  const previousKey = encodeCrosswordData(current.grid, current.clues)
  const { clues, unclaimed } = reconcileClues(grid, current.clues, current.unclaimed ?? current.source?.unclaimed)
  const nextKey = encodeCrosswordData(grid, clues)
  const adjusted = current.source && resize ? adjustScanSource(current.source, resize) : current.source
  const source = withUnclaimed(adjusted, unclaimed)
  saveGridProgress(grid, clues)
  crossword.value = { ...current, grid, clues, unclaimed, source }
  if (source) void replaceScan(previousKey, nextKey, source, uploadedImage.value)
  else carryPendingScan(previousKey, nextKey, pendingSource => withUnclaimed(resize ? adjustScanSource(pendingSource, resize) : pendingSource, unclaimed)!)
  updateUrlWithShareData(grid, clues)
  trackEvent({ name: 'grid edited' })
  replacePuzzleInHistory(current, { grid, clues })
  refreshHistory()
  stopEditing()
}

function saveClues(clues: Clue[], unclaimed: Clue[], clueSources?: Record<string, ClueSource>) {
  const current = crossword.value
  if (!current) return

  const previousKey = encodeCrosswordData(current.grid, current.clues)
  const checked = recheckClues(current.grid, clues)
  const nextKey = encodeCrosswordData(current.grid, checked)
  const source = withUnclaimed(current.source, unclaimed, clueSources)
  saveGridProgress(current.grid, checked)
  crossword.value = { ...current, clues: checked, unclaimed, source }
  if (source) void replaceScan(previousKey, nextKey, source, uploadedImage.value)
  else carryPendingScan(previousKey, nextKey, pendingSource => withUnclaimed(pendingSource, unclaimed, clueSources)!)
  updateUrlWithShareData(current.grid, checked)
  trackEvent({ name: 'clues edited' })
  replacePuzzleInHistory(current, { grid: current.grid, clues: checked })
  refreshHistory()
  stopEditing()
}

function stopEditing() {
  skipPlateIn.value = true
  editor.value = null
  focusHeading()
}

function resetApp() {
  const hadContent = step.value !== 'upload'
  clearState()
  if (route.hash) navigateTo({ hash: '' })
  if (hadContent) focusHeading()
}

function loadFromHash(hash: string) {
  const shared = getShareDataFromUrl(hash)
  if (!shared) return
  uploadedImage.value = null
  processingError.value = null
  editor.value = null
  crossword.value = shared
  void restoreScan(encodeCrosswordData(shared.grid, shared.clues))
  trackEvent({ name: 'shared puzzle opened' })
  recordPuzzleInHistory(shared.grid, shared.clues)
  refreshHistory()
}

watch(() => route.hash, (hash) => {
  if (!hash) {
    if (crossword.value) clearState()
    return
  }
  if (hash !== `#${crosswordKey.value}`) loadFromHash(hash)
})

onMounted(async () => {
  const preloaded = document.documentElement.classList.contains('puzzle-loading')
  refreshHistory()
  loadFromHash(route.hash)
  if (crossword.value) {
    skipPlateIn.value = preloaded
    await nextTick()
  }
  document.documentElement.classList.remove('puzzle-loading')
})

function refreshHistory() {
  historyEntries.value = loadPuzzleHistory()
}

async function openHistory() {
  refreshHistory()
  historyOpened.value = true
  await nextTick()
  historyDialog.value?.showModal()
}

function openHistoryEntry(entry: PuzzleHistoryEntry) {
  historyDialog.value?.close()
  if (entry.data === crosswordKey.value) return

  loadFromHash(`#${entry.data}`)
  if (window.location.hash !== `#${entry.data}`) window.location.hash = entry.data
  focusHeading()
}

function forgetHistoryEntry(entry: PuzzleHistoryEntry) {
  forgetPuzzle(entry.data)
  void deleteScan(entry.data)
  refreshHistory()
}

async function shareCrossword() {
  if (!crossword.value) return

  updateUrlWithShareData(crossword.value.grid, crossword.value.clues)
  shareLink.value = window.location.href
  trackEvent({ name: 'puzzle shared' })

  const data: ShareData = {
    title: 'Crossword',
    text: 'Here\'s a crossword to solve.',
    url: shareLink.value,
  }
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data)
      return
    }
    catch (error) {
      if ((error as Error).name === 'AbortError') return
      console.error('Error sharing:', error)
    }
  }

  await nextTick()
  shareDialog.value?.showModal()
}

async function copyShareLink() {
  try {
    await copy(shareLink.value)
    toast.success('Link copied')
  }
  catch (error) {
    console.error('Error copying share link:', error)
    toast.error('Couldn\'t copy the link. Select it and copy it yourself.')
  }
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-room-900 font-sans text-steel-200">
    <a
      class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-lamp-400 focus:px-3 focus:py-2 focus:text-[0.75rem] focus:font-semibold focus:text-ink-900"
      href="#main"
    >
      Skip to content
    </a>

    <header class="safe-top sticky top-0 z-40 border-b border-room-700 bg-room-850">
      <div class="mx-auto flex h-14 w-full max-w-[64rem] items-center justify-between gap-3 px-4 sm:px-6">
        <div class="flex min-w-0 items-center gap-2 py-1">
          <CrosswordMonster :size="22" />
          <span class="truncate text-[0.78125rem] font-semibold tracking-[0.01em] text-plate-100">crossword.monster</span>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <button
            v-if="historyEntries.length"
            type="button"
            class="pressable flex items-center gap-1.5 rounded-sm border border-room-700 bg-room-800 px-2.5 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-200 hover:bg-room-700"
            @click="openHistory"
          >
            <ClockIcon class="size-3.5" />
            <span class="sr-only sm:not-sr-only">History</span>
          </button>

          <button
            v-if="crossword"
            type="button"
            class="pressable flex items-center gap-1.5 rounded-sm border border-room-700 bg-room-800 px-2.5 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-200 hover:bg-room-700"
            @click="resetApp"
          >
            <SquaresPlusIcon class="size-3.5" />
            <span class="sr-only sm:not-sr-only">New puzzle</span>
          </button>
        </div>
      </div>
    </header>

    <main
      id="main"
      class="mx-auto w-full flex-1 px-4 pb-10 sm:px-6"
      :class="step === 'solve' ? 'pt-2 lg:pt-7' : 'pt-5 sm:pt-7'"
    >
      <template v-if="step === 'upload'">
        <section class="upload-view mx-auto flex w-full max-w-[26rem] flex-col gap-3 sm:max-w-[34rem]">
          <h1
            ref="heading"
            tabindex="-1"
            class="font-serif text-[1.375rem] leading-tight text-balance text-plate-100 focus:outline-none"
          >
            Scan a crossword
          </h1>
          <p class="max-w-[42ch] text-[0.78125rem] leading-relaxed text-steel-400">
            Take a photo of a printed crossword, with the grid and the clues in the picture, and solve it here.
          </p>

          <ImageUpload
            class="mt-1"
            @uploaded="handleImageUpload"
          />

          <p class="mt-1 max-w-[60ch] text-[0.75rem] leading-relaxed text-steel-400">
            Works with newspapers, printouts and screenshots. For a photo, keep the page flat and well lit, with the whole grid in frame.
          </p>

          <button
            v-if="historyEntries.length"
            type="button"
            class="pressable mt-1 flex items-center gap-2 rounded-sm border border-room-700 bg-room-850 px-3 py-2.5 text-left hover:bg-room-800"
            @click="openHistory"
          >
            <ClockIcon class="size-4 shrink-0 text-steel-300" />
            <span class="text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-steel-200">Recent puzzles</span>
            <span class="tabular ml-auto text-[0.6875rem] text-steel-400">{{ historyEntries.length }}</span>
          </button>
        </section>

        <div
          class="puzzle-skeleton pt-1"
          aria-hidden="true"
        >
          <div class="solve-layout">
            <div class="solve-plate">
              <PlatePanel class="plate-in">
                <div class="p-2.5 sm:p-3">
                  <div class="aspect-square bg-plate-200/70" />
                </div>
              </PlatePanel>
            </div>

            <div class="solve-clue border border-room-700 bg-room-850 px-3.5 pb-3 pt-2 max-lg:flex max-lg:h-[calc(4.5rem+2px)] max-lg:flex-col max-lg:justify-center max-lg:px-11 max-lg:py-0">
              <div class="flex h-8 items-center max-lg:hidden">
                <span class="h-2.5 w-20 rounded-xs bg-room-700" />
              </div>
              <div class="mt-1.5 space-y-2 pb-1 max-lg:mt-0 max-lg:pb-0">
                <div class="h-4 w-4/5 rounded-xs bg-room-700/80" />
                <div class="h-4 w-2/5 rounded-xs bg-room-700/60" />
              </div>
            </div>
          </div>
        </div>
      </template>

      <section
        v-else-if="step === 'process' && uploadedImage"
        class="mx-auto flex w-full max-w-[26rem] flex-col gap-3 sm:max-w-[34rem]"
      >
        <div class="flex items-start justify-between gap-3">
          <h1
            ref="heading"
            tabindex="-1"
            class="font-serif text-[1.375rem] leading-tight text-plate-100 focus:outline-none"
          >
            Scanning your photo
          </h1>
          <button
            type="button"
            class="pressable -mt-1 shrink-0 rounded-sm px-2 py-1 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-400 hover:bg-room-800 hover:text-steel-200"
            @click="resetApp"
          >
            Cancel
          </button>
        </div>

        <CrosswordProcessor
          :image="uploadedImage"
          @processed="handleProcessed"
          @error="handleProcessingError"
        />

        <div
          v-if="processingError"
          role="alert"
          class="mt-1 border border-reticle-600 bg-room-850 p-3"
        >
          <p class="flex items-start gap-2 text-[0.75rem] leading-relaxed text-plate-100">
            <span
              class="mt-1.5 size-1.5 shrink-0 rounded-full bg-reticle-500"
              aria-hidden="true"
            />
            {{ processingError }}
          </p>
          <button
            type="button"
            class="pressable mt-2 h-9 rounded-sm bg-lamp-400 px-3 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-ink-900 hover:bg-lamp-300"
            @click="resetApp"
          >
            Try another photo
          </button>
        </div>
      </section>

      <section
        v-else-if="crossword"
        class="pt-1"
      >
        <h1
          ref="heading"
          tabindex="-1"
          class="sr-only"
        >
          Solve the puzzle
        </h1>

        <GridEditor
          v-if="editor === 'grid'"
          :grid="crossword.grid"
          :photo-url="photoUrl"
          :source="crossword.source"
          @save="saveGrid"
          @cancel="stopEditing"
        />
        <ClueEditor
          v-else-if="editor === 'clues'"
          :grid="crossword.grid"
          :clues="crossword.clues"
          :unclaimed="crossword.unclaimed"
          :photo-url="photoUrl"
          :source="crossword.source"
          @save="saveClues"
          @cancel="stopEditing"
        />
        <CrosswordGrid
          v-else
          :key="crosswordKey"
          :grid="crossword.grid"
          :clues="crossword.clues"
          :photo-url="photoUrl"
          :source="crossword.source"
          :animate="!skipPlateIn"
          @share="shareCrossword"
          @edit="startEditing('grid')"
          @edit-clues="startEditing('clues')"
        />
      </section>
    </main>

    <footer class="safe-bottom border-t border-room-700 bg-room-850">
      <p class="mx-auto flex w-full max-w-[64rem] flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 text-[0.5625rem] uppercase tracking-[0.14em] text-steel-400 sm:px-6 sm:py-4">
        <span class="max-sm:sr-only">the friendly puzzle scanner</span>
        <span
          class="max-sm:hidden"
          aria-hidden="true"
        >·</span>
        <span>
          made with ❤️ by
          <a
            class="text-steel-400 underline decoration-steel-600 underline-offset-2 hover:text-plate-100 hover:decoration-lamp-400"
            href="https://roe.dev"
          >daniel roe</a>
        </span>
        <span aria-hidden="true">·</span>
        <a
          class="text-steel-400 underline decoration-steel-600 underline-offset-2 hover:text-plate-100 hover:decoration-lamp-400"
          href="https://github.com/danielroe/crossword.monster"
        >source</a>
      </p>
    </footer>

    <dialog
      ref="historyDialog"
      closedby="any"
      :aria-labelledby="historyTitleId"
      class="m-auto w-[calc(100%-2rem)] max-w-md border border-room-700 bg-room-850 p-5 text-steel-200"
    >
      <h2
        :id="historyTitleId"
        class="font-serif text-[1.125rem] leading-snug text-plate-100"
      >
        Recent puzzles
      </h2>
      <p class="mt-1.5 text-[0.75rem] leading-relaxed text-steel-300">
        Puzzles opened on this device, with the letters you've filled in.
      </p>

      <ul
        v-if="historyOpened && historyEntries.length"
        class="mt-3 max-h-[60vh] overflow-y-auto border-t border-room-800 p-1.5"
      >
        <li
          v-for="entry in historyEntries"
          :key="entry.data"
          class="flex items-center border-b border-room-800 [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]"
        >
          <button
            type="button"
            class="pressable flex min-w-0 flex-1 items-center gap-3 rounded-sm px-1 py-2.5 text-left hover:bg-room-800"
            @click="openHistoryEntry(entry)"
          >
            <PuzzleThumbnail
              :grid="entry.grid"
              class="w-14 shrink-0 sm:w-16"
            />
            <span class="min-w-0">
              <span class="tabular block text-[0.75rem] font-semibold text-plate-100">{{ entry.cols }} × {{ entry.rows }}</span>
              <span class="tabular mt-0.5 block text-[0.625rem] uppercase tracking-[0.14em] text-steel-400">
                {{ entry.filled === entry.total ? 'Complete' : `${entry.filled} of ${entry.total} filled` }}
              </span>
              <NuxtTime
                :datetime="entry.updatedAt"
                relative
                numeric="auto"
                class="mt-0.5 block text-[0.625rem] text-steel-400"
              />
            </span>
          </button>
          <button
            type="button"
            aria-label="Remove from history"
            class="pressable flex size-9 shrink-0 items-center justify-center rounded-sm text-steel-400 hover:bg-room-800 hover:text-plate-100"
            @click="forgetHistoryEntry(entry)"
          >
            <XMarkIcon class="size-4" />
          </button>
        </li>
      </ul>
      <p
        v-else-if="historyOpened"
        class="mt-3 border-t border-room-800 pt-3 text-[0.75rem] text-steel-400"
      >
        Nothing here yet. Puzzles you scan or open are kept on this device.
      </p>

      <form
        method="dialog"
        class="mt-4 flex justify-end"
      >
        <button class="pressable h-9 rounded-sm px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-steel-300 hover:bg-room-800">
          Done
        </button>
      </form>
    </dialog>

    <dialog
      ref="shareDialog"
      closedby="any"
      :aria-labelledby="shareTitleId"
      class="m-auto w-[calc(100%-2rem)] max-w-md border border-room-700 bg-room-850 p-5 text-steel-200"
    >
      <h2
        :id="shareTitleId"
        class="font-serif text-[1.125rem] leading-snug text-plate-100"
      >
        Share this puzzle
      </h2>
      <p
        :id="shareHintId"
        class="mt-1.5 text-[0.75rem] leading-relaxed text-steel-300"
      >
        Anyone with the link gets the grid and the clues, but not your answers.
      </p>
      <label
        for="share-link"
        class="mt-4 block text-[0.625rem] uppercase tracking-[0.14em] text-steel-400"
      >
        Link
      </label>
      <div class="mt-1.5 flex rounded-sm outline-offset-2 has-focus-visible:outline-2 has-focus-visible:outline-lamp-400">
        <input
          id="share-link"
          type="text"
          readonly
          autofocus
          :value="shareLink"
          :aria-describedby="shareHintId"
          class="min-w-0 flex-1 rounded-l-sm border border-room-700 bg-room-900 px-2 py-1.5 text-base text-plate-100 focus-visible:outline-none sm:text-[0.75rem]"
          @focus="($event.target as HTMLInputElement).select()"
        >
        <button
          type="button"
          class="pressable flex items-center gap-1.5 rounded-r-sm bg-lamp-400 px-3 py-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-ink-900 hover:bg-lamp-300 focus-visible:outline-none"
          @click="copyShareLink"
        >
          <DocumentDuplicateIcon class="size-4" />
          Copy
        </button>
      </div>
      <form
        method="dialog"
        class="mt-5 flex justify-end"
      >
        <button class="pressable h-9 rounded-sm px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-steel-300 hover:bg-room-800">
          Done
        </button>
      </form>
    </dialog>

    <Toaster
      theme="dark"
      position="bottom-center"
      :toast-options="{
        style: {
          background: 'rgb(16 27 34)',
          border: '1px solid rgb(29 52 65)',
          color: 'rgb(202 221 229)',
          fontSize: '12px',
          fontFamily: 'Archivo, ui-sans-serif, system-ui, sans-serif',
        },
      }"
    />
  </div>
</template>
