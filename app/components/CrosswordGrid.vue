<script setup lang="ts">
import { ChevronLeftIcon, ChevronRightIcon, MagnifyingGlassIcon, ShareIcon, TrashIcon } from '@heroicons/vue/24/outline'
import { useEventListener, useFocus, useMediaQuery, usePreferredReducedMotion, useResizeObserver } from '@vueuse/core'
import { toast } from 'vue-sonner'
import type { Cell, Clue, Grid, ScanSource } from '#shared/types/grid'
import type { PatchTransform } from '~/utils/lens-transform'
import { cellPatchTransform, cluePatchTransform, patchCanvasMatrix } from '~/utils/lens-transform'

type Direction = 'across' | 'down'

const props = withDefaults(defineProps<{
  grid: Grid
  clues: Clue[]
  photoUrl?: string | null
  source?: ScanSource | null
  animate?: boolean
}>(), {
  animate: true,
})

const emit = defineEmits<{
  share: []
  edit: []
}>()

const input = useTemplateRef('input')
const { focused } = useFocus(input)
const keypad = useMediaQuery('(pointer: coarse)')
const reducedMotion = usePreferredReducedMotion()
const clearDialog = useTemplateRef('clearDialog')
const clueId = useId()
const progressId = useId()
const clearTitleId = useId()

const selectedCell = shallowRef<Cell | null>(null)
const direction = ref<Direction>('across')
const lensOn = ref(false)
const clueLensOn = ref(false)

const rows = computed(() => props.grid.length)
const cols = computed(() => props.grid[0]?.length ?? 0)
const cells = computed(() => props.grid.flat())
const whiteCells = computed(() => cells.value.filter(cell => !cell.isBlack))
const filledCount = computed(() => {
  let count = 0
  for (const cell of whiteCells.value) {
    if (cell.value) count++
  }
  return count
})
const completion = computed(() => whiteCells.value.length ? Math.round((filledCount.value / whiteCells.value.length) * 100) : 0)

const cluesByDirection = computed(() => {
  const across: Clue[] = []
  const down: Clue[] = []
  const acrossIndex = new Map<number, number>()
  const downIndex = new Map<number, number>()
  for (const clue of props.clues) {
    if (clue.direction === 'across') {
      if (!acrossIndex.has(clue.number)) acrossIndex.set(clue.number, across.length)
      across.push(clue)
    }
    else {
      if (!downIndex.has(clue.number)) downIndex.set(clue.number, down.length)
      down.push(clue)
    }
  }
  return {
    across: { list: across, indexByNumber: acrossIndex },
    down: { list: down, indexByNumber: downIndex },
  }
})

const currentWord = computed(() => selectedCell.value
  ? getAllCellsInWord(props.grid, selectedCell.value.row, selectedCell.value.col, direction.value)
  : [])
const currentWordCells = computed(() => new Set(currentWord.value))
const currentWordNumber = computed(() => currentWord.value[0]?.number)
const currentDirectionClues = computed(() => cluesByDirection.value[direction.value])
const currentClueIndex = computed(() => currentWordNumber.value !== undefined
  ? (currentDirectionClues.value.indexByNumber.get(currentWordNumber.value) ?? -1)
  : -1)
const currentClue = computed(() => currentClueIndex.value >= 0 ? currentDirectionClues.value.list[currentClueIndex.value] : undefined)
const directionLabel = computed(() => direction.value === 'across' ? 'Across' : 'Down')
const cluePosition = computed(() => ({
  index: currentClueIndex.value + 1,
  total: currentDirectionClues.value.list.length,
}))

const suspectCells = computed(() => cells.value.filter(cell => cell.uncertain).length)
const suspectClues = computed(() => props.clues.filter(clue => clue.uncertain).length)
const suspectSummary = computed(() => {
  const parts = []
  if (suspectCells.value) parts.push(`${suspectCells.value} ${suspectCells.value === 1 ? 'cell' : 'cells'}`)
  if (suspectClues.value) parts.push(`${suspectClues.value} ${suspectClues.value === 1 ? 'clue' : 'clues'}`)
  return parts.length ? `${parts.join(' and ')} may be misread` : ''
})

const cluesAfterCurrent = computed(() => {
  const { list } = currentDirectionClues.value
  const index = currentClueIndex.value
  if (index === -1) return list.slice(0, 3)
  return [...list.slice(index + 1), ...list.slice(0, index)].slice(0, 3)
})

const inputLabel = computed(() => {
  const cell = selectedCell.value
  if (!cell) return 'Crossword grid'
  const word = currentWordNumber.value ? `${currentWordNumber.value} ${directionLabel.value}, ` : ''
  return `${word}letter ${currentWord.value.indexOf(cell) + 1} of ${currentWord.value.length}, ${cell.value || 'blank'}`
})

function cellTone(cell: Cell) {
  if (cell.isBlack) return 'bg-ink-900'
  if (selectedCell.value === cell) return 'bg-lamp-300'
  if (currentWordCells.value.has(cell)) return 'bg-lamp-100'
  return 'bg-plate-50'
}

const wordOutline = computed(() => {
  const first = currentWord.value[0]
  const last = currentWord.value.at(-1)
  if (!first || !last) return undefined
  const spanCols = last.col - first.col + 1
  const spanRows = last.row - first.row + 1
  return {
    width: `${(spanCols / cols.value) * 100}%`,
    height: `${(spanRows / rows.value) * 100}%`,
    transform: `translate3d(${(first.col / spanCols) * 100}%, ${(first.row / spanRows) * 100}%, 0)`,
  }
})

const cursorTravel = ref(0)
const cursorStyle = computed(() => {
  const cell = selectedCell.value
  if (!cell) return undefined
  const travel = cursorTravel.value
  return {
    width: `${100 / cols.value}%`,
    height: `${100 / rows.value}%`,
    transform: `translate3d(${cell.col * 100}%, ${cell.row * 100}%, 0) scale(1.1)`,
    transitionDuration: `${travel ? Math.min(100 + (travel - 1) * 20, 180) : 0}ms`,
  }
})

const inputStyle = computed(() => {
  const cell = selectedCell.value ?? whiteCells.value[0]
  if (!cell) return undefined
  return {
    width: `${100 / cols.value}%`,
    height: `${100 / rows.value}%`,
    transform: `translate3d(${cell.col * 100}%, ${cell.row * 100}%, 0)`,
  }
})

const photo = shallowRef<HTMLImageElement | null>(null)
const lensCanvas = useTemplateRef('lensCanvas')
const clueLensCanvas = useTemplateRef('clueLensCanvas')
const lensAvailable = computed(() => !!props.source && !!photo.value)
const hasClueLensControl = computed(() => !!props.photoUrl && !!props.source?.clues && Object.keys(props.source.clues).length > 0)
const currentClueSource = computed(() => {
  if (!currentWordNumber.value || !props.source?.clues) return undefined
  return props.source.clues[`${currentWordNumber.value}-${direction.value}`]
})

const clueCanvasStyle = computed(() => {
  const clue = currentClueSource.value
  if (!clue) return undefined
  return {
    aspectRatio: `${clue.aspect}`,
    width: `min(100%, calc(7rem * ${clue.aspect}))`,
  }
})

const loupeStyle = computed(() => {
  const cell = selectedCell.value
  if (!cell) return undefined
  return {
    left: `${((cell.col + 0.5) / cols.value) * 100}%`,
    top: `${((cell.row + 0.5) / rows.value) * 100}%`,
  }
})

function paintPatch(canvas: HTMLCanvasElement, image: HTMLImageElement, width: number, height: number, transform: PatchTransform) {
  const matrix = patchCanvasMatrix(transform)
  if (!matrix) return

  const ratio = Math.min(window.devicePixelRatio || 1, 3)
  const targetWidth = Math.round(width * ratio)
  const targetHeight = Math.round(height * ratio)
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth
    canvas.height = targetHeight
  }

  const context = canvas.getContext('2d')
  if (!context) return

  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.setTransform(...matrix.map(value => value * ratio) as [number, number, number, number, number, number])
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0)
}

function drawLens() {
  const canvas = lensCanvas.value
  const image = photo.value
  const source = props.source
  const cell = selectedCell.value
  if (!canvas || !image || !source || !cell) return

  const size = canvas.clientWidth
  if (!size) return
  const transform = cellPatchTransform({
    source,
    row: cell.row,
    col: cell.col,
    size,
    imageWidth: image.naturalWidth,
    imageHeight: image.naturalHeight,
  })
  if (transform) paintPatch(canvas, image, size, size, transform)
}

function drawClueLens() {
  const canvas = clueLensCanvas.value
  const image = photo.value
  const clue = currentClueSource.value
  if (!canvas || !image || !clue) return

  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const transform = cluePatchTransform({
    clue,
    width,
    height,
    imageWidth: image.naturalWidth,
    imageHeight: image.naturalHeight,
  })
  if (transform) paintPatch(canvas, image, width, height, transform)
}

watch(() => props.photoUrl, (url) => {
  if (!url) {
    photo.value = null
    lensOn.value = false
    clueLensOn.value = false
    return
  }
  const image = new Image()
  image.addEventListener('load', () => {
    photo.value = image
  })
  image.src = url
}, { immediate: true })

watch([lensOn, selectedCell, photo], async () => {
  if (!lensOn.value) return
  await nextTick()
  drawLens()
})

watch([clueLensOn, currentClueSource, photo], async () => {
  if (!clueLensOn.value) return
  await nextTick()
  drawClueLens()
})

useResizeObserver(clueLensCanvas, () => {
  if (clueLensOn.value) drawClueLens()
})

function toggleLens() {
  if (!lensAvailable.value) return
  if (!lensOn.value && !selectedCell.value) select(whiteCells.value[0])
  lensOn.value = !lensOn.value
}

function toggleClueLens() {
  if (!photo.value || !hasClueLensControl.value) return
  if (!clueLensOn.value && !selectedCell.value) select(whiteCells.value[0])
  if (!clueLensOn.value && !currentClueSource.value) return
  clueLensOn.value = !clueLensOn.value
}

const storageKey = computed(() => generateGridHash(props.grid, props.clues))

let saveTimer: ReturnType<typeof setTimeout> | undefined
let savePending = false

function flushSave() {
  if (!savePending) return
  savePending = false
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (props.grid.length > 0) saveGridProgress(props.grid, props.clues, storageKey.value)
}

function cancelSave() {
  savePending = false
  clearTimeout(saveTimer)
  saveTimer = undefined
}

function scheduleSave() {
  savePending = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flushSave, 250)
}

useEventListener('pagehide', flushSave)
useEventListener(() => typeof document !== 'undefined' ? document : undefined, 'visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave()
})
onBeforeUnmount(flushSave)

onMounted(() => {
  if (!hasSavedProgress(props.grid, props.clues, storageKey.value)) return

  let restored = false
  loadGridProgress(props.grid, props.clues, storageKey.value).forEach((row, rowIndex) => {
    row.forEach((saved, colIndex) => {
      const cell = props.grid[rowIndex]?.[colIndex]
      if (saved.value && cell && cell.value !== saved.value) {
        cell.value = saved.value
        restored = true
      }
    })
  })

  if (restored) {
    toast.success('Restored your answers from last time')
  }
})

function otherDirection(value: Direction): Direction {
  return value === 'across' ? 'down' : 'across'
}

function wordStart(cell: Cell, dir: Direction) {
  return getAllCellsInWord(props.grid, cell.row, cell.col, dir)[0]
}

function cursorTravelFrom(previous: Cell | null, previousDirection: Direction, next: Cell, nextDirection: Direction) {
  if (!previous || previousDirection !== nextDirection || reducedMotion.value === 'reduce') return 0
  const before = wordStart(previous, previousDirection)
  const after = wordStart(next, nextDirection)
  // A jump between words redraws the whole highlighted row or column, so there is no
  // path for the cell cursor to travel that the eye can follow: only moves within one
  // word animate, and then over a distance that scales the duration.
  if (!before || !after || before.row !== after.row || before.col !== after.col) return 0
  return Math.abs(next.row - previous.row) + Math.abs(next.col - previous.col)
}

function select(cell: Cell | null | undefined, preferred = direction.value) {
  if (!cell || cell.isBlack) return
  const previous = selectedCell.value
  const other = otherDirection(preferred)
  const next = !isCellInWordDirection(props.grid, cell, preferred) && isCellInWordDirection(props.grid, cell, other)
    ? other
    : preferred
  cursorTravel.value = cursorTravelFrom(previous, direction.value, cell, next)
  selectedCell.value = cell
  direction.value = next
}

function toggleDirection() {
  const other = otherDirection(direction.value)
  if (selectedCell.value && isCellInWordDirection(props.grid, selectedCell.value, other)) {
    cursorTravel.value = 0
    direction.value = other
  }
}

function stepInWord(delta: 1 | -1) {
  if (!selectedCell.value) return
  return currentWord.value[currentWord.value.indexOf(selectedCell.value) + delta]
}

function focusInput() {
  if (document.activeElement !== input.value) input.value?.focus()
}

function handleCellClick(cell: Cell) {
  if (cell.isBlack) return
  if (focused.value && cell === selectedCell.value) toggleDirection()
  else select(cell)
  focusInput()
}

function handleFocus() {
  if (!selectedCell.value) select(whiteCells.value[0])
}

const arrowOffsets: Record<string, [row: number, col: number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

function findNeighbour(cell: Cell, [rowOffset, colOffset]: [number, number]) {
  let row = cell.row + rowOffset
  let col = cell.col + colOffset
  while (props.grid[row]?.[col]?.isBlack) {
    row += rowOffset
    col += colOffset
  }
  return props.grid[row]?.[col]
}

function moveToAdjacentWord(event: KeyboardEvent) {
  const start = currentWord.value[0]
  if (!start) return
  const target = event.shiftKey
    ? findPreviousWordInSameOrientation(props.grid, start, direction.value)
    : findNextWordInSameOrientation(props.grid, start, direction.value)
  if (!target || target === start) return

  const isAfterStart = target.row > start.row || (target.row === start.row && target.col > start.col)
  if (isAfterStart === event.shiftKey) return

  event.preventDefault()
  select(target)
}

function goToWord(delta: 1 | -1) {
  const start = currentWord.value[0]
  if (!start) return
  const target = delta === 1
    ? findNextWordInSameOrientation(props.grid, start, direction.value)
    : findPreviousWordInSameOrientation(props.grid, start, direction.value)
  if (!target) return
  select(target)
  focusInput()
}

function enterLetter(letter: string) {
  const cell = selectedCell.value
  if (!cell) return
  cell.value = letter.toUpperCase()
  scheduleSave()
  select(stepInWord(1) ?? findNextWordInSameOrientation(props.grid, cell, direction.value))
}

function eraseLetter() {
  const cell = selectedCell.value
  if (!cell) return

  if (cell.value) {
    cell.value = ''
    scheduleSave()
    select(stepInWord(-1))
    return
  }

  const previous = stepInWord(-1)
  if (previous) {
    if (previous.value) {
      previous.value = ''
      scheduleSave()
    }
    select(previous)
    return
  }

  const previousWord = findPreviousWordInSameOrientation(props.grid, cell, direction.value)
  if (previousWord) {
    select(getAllCellsInWord(props.grid, previousWord.row, previousWord.col, direction.value).at(-1))
  }
}

function typeLetter(letter: string) {
  input.value?.focus()
  enterLetter(letter)
}

function pressKey(action: () => void) {
  const selected = selectedCell.value
  input.value?.focus()
  if (selected) action()
}

function handleKeydown(event: KeyboardEvent) {
  const cell = selectedCell.value
  if (!cell || event.ctrlKey || event.metaKey || event.altKey) return

  const offset = arrowOffsets[event.key]
  if (offset) {
    const target = findNeighbour(cell, offset)
    if (target) {
      event.preventDefault()
      select(target)
    }
    return
  }

  switch (event.key) {
    case 'Tab':
      moveToAdjacentWord(event)
      return
    case 'Enter':
      event.preventDefault()
      select(findNextWordInSameOrientation(props.grid, cell, direction.value))
      return
    case ' ':
      event.preventDefault()
      toggleDirection()
      return
    case 'Backspace':
      event.preventDefault()
      eraseLetter()
      return
    case 'Delete':
      event.preventDefault()
      if (cell.value) {
        cell.value = ''
        scheduleSave()
      }
      return
  }

  if (/^[a-z]$/i.test(event.key)) {
    event.preventDefault()
    enterLetter(event.key)
  }
}

function handleInput(event: Event) {
  const target = event.target as HTMLInputElement
  const letter = target.value.slice(-1)
  target.value = ''
  if (/^[a-z]$/i.test(letter)) enterLetter(letter)
}

function openClearDialog() {
  if (!clearDialog.value) return
  clearDialog.value.returnValue = ''
  clearDialog.value.showModal()
}

function handleClearDialogClose() {
  if (clearDialog.value?.returnValue !== 'clear') return

  cancelSave()
  for (const cell of whiteCells.value) {
    cell.value = undefined
  }
  clearGridProgress(props.grid, props.clues, storageKey.value)
  toast.success('Answers cleared')
}
</script>

<template>
  <div class="solve-layout">
    <div
      class="solve-stage"
      :class="{ 'has-keypad': keypad }"
    >
      <div class="solve-plate">
        <div
          class="plate-fit"
          :style="{ '--aspect': cols / rows }"
        >
          <PlatePanel :class="{ 'plate-in': animate }">
            <div class="p-(--plate-pad)">
              <div class="relative">
                <div
                  class="board grid touch-manipulation select-none gap-px bg-plate-300 p-px"
                  :style="{
                    'gridTemplateRows': `repeat(${rows}, 1fr)`,
                    'gridTemplateColumns': `repeat(${cols}, 1fr)`,
                    'aspectRatio': `${cols} / ${rows}`,
                    '--cols': cols,
                  }"
                  aria-hidden="true"
                  @mousedown.prevent
                >
                  <div
                    v-for="cell in cells"
                    :key="`${cell.row}-${cell.col}`"
                    v-memo="[cell.value, selectedCell === cell, currentWordCells.has(cell), cell.isBlack, cell.number, cell.uncertain]"
                    class="cell relative"
                    :class="cellTone(cell)"
                    @click="handleCellClick(cell)"
                  >
                    <span
                      v-if="cell.number"
                      class="cell-number tabular absolute left-0.5 top-0 font-semibold leading-none text-ink-700"
                    >{{ cell.number }}</span>
                    <span class="cell-letter absolute inset-0 flex items-end justify-center font-medium leading-none text-ink-900">{{ cell.value }}</span>
                    <span
                      v-if="cell.uncertain"
                      class="pointer-events-none absolute inset-0 ring-1 ring-inset ring-reticle-500"
                      aria-hidden="true"
                    />
                  </div>

                  <div
                    v-if="wordOutline"
                    v-show="focused"
                    class="pointer-events-none absolute left-0 top-0 z-10 ring-1 ring-lamp-500"
                    :style="wordOutline"
                  />
                  <div
                    v-if="cursorStyle"
                    v-show="focused"
                    class="cursor pointer-events-none absolute left-0 top-0 z-20"
                    :style="cursorStyle"
                    aria-hidden="true"
                  />
                </div>

                <input
                  ref="input"
                  type="text"
                  class="pointer-events-none absolute left-0 top-0 m-0 border-0 bg-transparent p-0 text-base text-transparent caret-transparent outline-hidden"
                  :style="inputStyle"
                  :aria-label="inputLabel"
                  :aria-describedby="clueId"
                  autocomplete="off"
                  autocorrect="off"
                  autocapitalize="characters"
                  spellcheck="false"
                  enterkeyhint="next"
                  :inputmode="keypad ? 'none' : undefined"
                  @focus="handleFocus"
                  @keydown="handleKeydown"
                  @input="handleInput"
                >

                <div
                  v-if="lensOn && loupeStyle"
                  class="loupe pointer-events-none absolute z-30"
                  :style="loupeStyle"
                  aria-hidden="true"
                >
                  <canvas
                    ref="lensCanvas"
                    class="size-full"
                  />
                </div>
              </div>
            </div>
          </PlatePanel>
        </div>

        <div class="mt-1 flex items-center justify-between gap-3">
          <button
            v-if="source && photoUrl"
            type="button"
            role="switch"
            class="pressable -ml-2 flex items-center gap-2 rounded-sm px-2 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] hover:bg-room-800 disabled:opacity-45"
            :class="lensOn ? 'text-lamp-300' : 'text-steel-200'"
            :aria-checked="lensOn"
            :disabled="!lensAvailable"
            @click="toggleLens"
          >
            <span
              class="relative h-4 w-[30px] rounded-full ring-1 ring-inset"
              :class="lensOn ? 'bg-lamp-400 ring-lamp-400' : 'bg-room-700 ring-steel-600'"
              aria-hidden="true"
            >
              <span
                class="absolute left-0.5 top-0.5 size-3 rounded-full motion-safe:transition-transform motion-safe:duration-150"
                :class="lensOn ? 'translate-x-3.5 bg-ink-900' : 'bg-steel-300'"
              />
            </span>
            <MagnifyingGlassIcon
              class="size-4"
              aria-hidden="true"
            />
            Lens
          </button>
          <button
            type="button"
            class="pressable -mr-2 ml-auto shrink-0 rounded-sm px-2 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-300 hover:bg-room-800 hover:text-steel-200"
            @click="emit('edit')"
          >
            Fix grid
          </button>
        </div>
        <p
          v-if="suspectSummary"
          class="tabular mt-1 flex items-center gap-1.5 text-[0.5625rem] uppercase tracking-[0.16em] text-steel-300"
        >
          <span
            class="size-1.5 rounded-full bg-reticle-500"
            aria-hidden="true"
          />
          {{ suspectSummary }}
        </p>
      </div>

      <section
        :id="clueId"
        class="solve-clue clue-bar border border-room-700 bg-room-850 lg:px-3.5 lg:pb-3 lg:pt-2"
        :class="{ 'has-clue-lens': hasClueLensControl }"
        aria-live="polite"
        aria-atomic="true"
      >
        <div class="clue-head flex items-center gap-2 text-[0.5625rem] uppercase tracking-[0.16em] max-lg:hidden">
          <span class="text-steel-300"><span
            v-if="currentWordNumber"
            class="tabular text-[0.75rem] font-semibold text-lamp-400"
          >{{ currentWordNumber }}</span> {{ directionLabel }}</span>
          <span
            v-if="currentClue?.uncertain"
            class="flex items-center gap-1.5 tracking-[0.14em] text-steel-300"
          >
            <span
              class="size-1.5 rounded-full bg-reticle-500"
              aria-hidden="true"
            />
            may be misread
          </span>
          <span
            v-if="cluePosition.index"
            class="tabular ml-auto text-steel-400"
          >{{ cluePosition.index }} of {{ cluePosition.total }}</span>
        </div>
        <button
          v-if="hasClueLensControl"
          type="button"
          class="clue-lens pressable flex items-center justify-center hover:bg-room-800 disabled:opacity-40 lg:size-8 lg:rounded-sm lg:border"
          :class="clueLensOn
            ? 'bg-room-800 text-lamp-300 lg:border-lamp-500/60'
            : 'text-steel-300 lg:border-room-700'"
          aria-label="Compare clue with photo"
          :aria-pressed="clueLensOn"
          :disabled="!photo || (!clueLensOn && !!selectedCell && !currentClueSource)"
          @mousedown.prevent
          @click="toggleClueLens"
        >
          <MagnifyingGlassIcon
            class="size-4"
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          class="clue-prev pressable flex items-center justify-center text-steel-300 hover:bg-room-800 disabled:opacity-40 lg:size-8 lg:rounded-sm lg:border lg:border-room-700"
          aria-label="Previous clue"
          :disabled="!currentWordNumber"
          @mousedown.prevent
          @click="goToWord(-1)"
        >
          <ChevronLeftIcon class="size-4" />
        </button>
        <button
          type="button"
          class="clue-next pressable flex items-center justify-center text-steel-300 hover:bg-room-800 disabled:opacity-40 lg:size-8 lg:rounded-sm lg:border lg:border-room-700"
          aria-label="Next clue"
          :disabled="!currentWordNumber"
          @mousedown.prevent
          @click="goToWord(1)"
        >
          <ChevronRightIcon class="size-4" />
        </button>
        <p
          class="clue-text font-serif text-[0.9375rem] leading-[1.3] text-pretty lg:mt-1.5 lg:min-h-[2.7em] lg:text-[1.0625rem] lg:leading-[1.35]"
          :class="clues.length && currentWordNumber ? 'text-plate-100' : 'text-steel-300'"
        >
          <span
            v-if="currentWordNumber"
            class="mr-1.5 font-sans text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-lamp-400 lg:hidden"
          ><span class="tabular">{{ currentWordNumber }}</span> {{ directionLabel }}</span>
          <span
            v-if="currentClue?.uncertain"
            class="mr-1.5 inline-block size-1.5 rounded-full bg-reticle-500 align-middle lg:hidden"
            role="img"
            aria-label="may be misread"
          />
          <template v-if="!clues.length">
            {{ source ? 'Couldn\'t read the clues from the photo, so use the printed ones.' : 'This puzzle was shared without its clues.' }}
          </template>
          <template v-else-if="currentWordNumber">
            {{ currentClue?.text ?? 'No clue found for this answer' }}
          </template>
          <template v-else>
            Select a cell to see its clue.
          </template>
        </p>
        <div
          v-if="clueLensOn && currentClueSource"
          class="clue-photo mx-2 mb-2 overflow-hidden rounded-xs border border-lamp-500/50 bg-plate-50 p-1 lg:mx-0 lg:mb-0 lg:mt-2"
        >
          <canvas
            ref="clueLensCanvas"
            class="mx-auto block max-h-28 max-w-full"
            :style="clueCanvasStyle"
            role="img"
            aria-label="Photographed clue"
          />
        </div>
      </section>

      <SolveKeypad
        v-if="keypad"
        class="solve-keys"
        :direction="direction"
        @letter="typeLetter"
        @erase="pressKey(eraseLetter)"
        @toggle="pressKey(toggleDirection)"
      />
    </div>

    <div class="solve-rest">
      <section
        v-if="cluesAfterCurrent.length"
        class="solve-index border-t border-room-700 pt-3"
      >
        <h2 class="text-[0.5625rem] uppercase tracking-[0.16em] text-steel-400">
          Next {{ direction }}
        </h2>
        <ol class="mt-1.5">
          <li
            v-for="(clue, index) in cluesAfterCurrent"
            :key="index"
            class="flex items-baseline gap-2 border-b border-room-800 py-1.5 text-[0.75rem] last:border-b-0"
          >
            <span class="tabular w-5 shrink-0 text-right text-[0.625rem] font-semibold text-steel-400">{{ clue.number }}</span>
            <span class="truncate text-steel-300">{{ clue.text }}</span>
            <span
              v-if="clue.uncertain"
              class="ml-auto size-1.5 shrink-0 rounded-full bg-reticle-500"
              aria-label="may be misread"
            />
          </li>
        </ol>
      </section>

      <div class="solve-rack">
        <div class="flex items-center gap-2.5 text-[0.5625rem] uppercase tracking-[0.16em] text-steel-400">
          <label
            :for="progressId"
            class="tabular"
          >{{ filledCount }} / {{ whiteCells.length }}</label>
          <span class="relative h-0.5 flex-1 bg-room-700">
            <span
              class="absolute inset-0 origin-left bg-lamp-400"
              :style="{ transform: `scaleX(${completion / 100})` }"
            />
          </span>
          <span class="tabular">{{ completion }}%</span>
        </div>
        <progress
          :id="progressId"
          class="sr-only"
          :value="filledCount"
          :max="whiteCells.length || 1"
        />

        <div class="mt-3 flex gap-2">
          <button
            type="button"
            class="pressable flex h-10 flex-1 items-center justify-center gap-1.5 rounded-sm border border-room-700 bg-room-800 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-steel-200 hover:bg-room-700"
            @click="emit('share')"
          >
            <ShareIcon class="size-4" />
            Share
          </button>
          <button
            type="button"
            class="pressable flex h-10 items-center justify-center gap-1.5 rounded-sm px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-steel-400 hover:bg-room-800 hover:text-steel-200"
            @click="openClearDialog"
          >
            <TrashIcon class="size-4" />
            <span class="hidden sm:inline">Clear</span>
            <span class="sr-only sm:hidden">Clear all answers</span>
          </button>
        </div>
      </div>

      <details class="solve-help border-t border-room-700 pt-3 text-[0.6875rem] leading-relaxed text-steel-400">
        <summary class="text-[0.5625rem] uppercase tracking-[0.16em] text-steel-300">
          How to solve
        </summary>
        <ul class="mt-2 list-disc space-y-1 pl-4">
          <li>Tap a cell to select it. Tap it again to switch between across and down.</li>
          <li>Type to fill in answers. Arrow keys move, and Space switches direction.</li>
          <li>Tab or Enter goes to the next clue, and Shift+Tab to the previous one. Backspace erases, and Delete clears a cell.</li>
          <li>A red outline on a cell, or a red dot by a clue, means the scan may have misread it. Turn on the lens on the grid or the clue to compare with your photo.</li>
        </ul>
      </details>
    </div>

    <dialog
      ref="clearDialog"
      closedby="any"
      :aria-labelledby="clearTitleId"
      class="m-auto w-[calc(100%-2rem)] max-w-sm border border-room-700 bg-room-850 p-5 text-steel-200"
      @close="handleClearDialogClose"
    >
      <h2
        :id="clearTitleId"
        class="font-serif text-[1.125rem] leading-snug text-plate-100"
      >
        Clear all answers?
      </h2>
      <p class="mt-2 text-[0.75rem] leading-relaxed text-steel-300">
        This removes every letter you've entered in this puzzle. You can't undo it.
      </p>
      <form
        method="dialog"
        class="mt-5 flex justify-end gap-2"
      >
        <button
          value="cancel"
          autofocus
          class="pressable h-9 rounded-sm px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-steel-300 hover:bg-room-800"
        >
          Cancel
        </button>
        <button
          value="clear"
          class="pressable h-9 rounded-sm bg-reticle-600 px-3 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-plate-100 hover:bg-reticle-500"
        >
          Clear answers
        </button>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.cursor {
  outline: 2px solid var(--color-ink-900);
  outline-offset: -1px;
  box-shadow: 0 2px 8px rgb(11 19 24 / 0.35);
  will-change: transform;
  transition: transform 100ms var(--ease-plate);
}

@media (prefers-reduced-motion: reduce) {
  .cursor {
    transition: none;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .cell {
    transition: background-color 100ms var(--ease-plate);
  }
}

.board {
  container-type: inline-size;
  contain: layout style;
}

.cell {
  contain: layout style;
}

.solve-index {
  contain: layout style;
}

.cell-letter {
  font-size: calc(100cqi / var(--cols) * 0.62);
  padding-bottom: calc(100cqi / var(--cols) * 0.05);
}

.cell-number {
  /* Sized against the board, not the root font size: a cell is a fixed lattice unit, so a
     number that grows with the page would overflow it. */
  font-size: min(max(8px, calc(100cqi / var(--cols) * 0.26)), calc(100cqi / var(--cols) * 0.6));
}

.loupe {
  width: 8.5rem;
  height: 8.5rem;
  margin-left: -4.25rem;
  margin-top: -4.25rem;
  overflow: hidden;
  border-radius: 999px;
  background: var(--color-plate-50);
  box-shadow:
    0 0 0 2px var(--color-lamp-400),
    0 0 0 8px rgb(230 169 79 / 0.12),
    0 14px 30px -14px rgb(4 8 10 / 0.9);
}

/* Frames the cell inside the lens, at the lens's 2.4-cell width. */
.loupe::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(100% / 2.4);
  height: calc(100% / 2.4);
  translate: -50% -50%;
  border: 1px solid rgb(207 143 54 / 0.8);
  border-radius: 1px;
}
</style>
