<script setup lang="ts">
import { TrashIcon } from '@heroicons/vue/24/outline'
import { useFocus } from '@vueuse/core'
import { toast } from 'vue-sonner'
import type { Cell, Clue, Grid } from '#shared/types/grid'

type Direction = 'across' | 'down'

const props = defineProps<{
  grid: Grid
  clues: Clue[]
}>()

const input = useTemplateRef('input')
const { focused } = useFocus(input)
const clearDialog = useTemplateRef('clearDialog')
const clueId = useId()
const progressId = useId()
const clearTitleId = useId()

const selectedCell = shallowRef<Cell | null>(null)
const direction = ref<Direction>('across')

const rows = computed(() => props.grid.length)
const cols = computed(() => props.grid[0]?.length ?? 0)
const cells = computed(() => props.grid.flat())
const whiteCells = computed(() => cells.value.filter(cell => !cell.isBlack))
const filledCount = computed(() => whiteCells.value.filter(cell => cell.value).length)
const completion = computed(() => whiteCells.value.length ? Math.round((filledCount.value / whiteCells.value.length) * 100) : 0)

const currentWord = computed(() => selectedCell.value
  ? getAllCellsInWord(props.grid, selectedCell.value.row, selectedCell.value.col, direction.value)
  : [])
const currentWordCells = computed(() => new Set(currentWord.value))
const currentWordNumber = computed(() => currentWord.value[0]?.number)
const currentClue = computed(() => props.clues.find(clue => clue.number === currentWordNumber.value && clue.direction === direction.value))
const directionLabel = computed(() => direction.value === 'across' ? 'Across' : 'Down')

const inputLabel = computed(() => {
  const cell = selectedCell.value
  if (!cell) return 'Crossword grid'
  const word = currentWordNumber.value ? `${currentWordNumber.value} ${directionLabel.value}, ` : ''
  return `${word}letter ${currentWord.value.indexOf(cell) + 1} of ${currentWord.value.length}, ${cell.value || 'blank'}`
})

function area(first: Cell, last: Cell) {
  return {
    left: `${(first.col / cols.value) * 100}%`,
    top: `${(first.row / rows.value) * 100}%`,
    width: `${((last.col - first.col + 1) / cols.value) * 100}%`,
    height: `${((last.row - first.row + 1) / rows.value) * 100}%`,
  }
}

const wordOutline = computed(() => {
  const first = currentWord.value[0]
  const last = currentWord.value.at(-1)
  return first && last ? area(first, last) : undefined
})

const inputArea = computed(() => {
  const cell = selectedCell.value ?? whiteCells.value[0]
  return cell ? area(cell, cell) : undefined
})

onMounted(() => {
  if (!hasSavedProgress(props.grid, props.clues)) return

  let restored = false
  loadGridProgress(props.grid, props.clues).forEach((row, rowIndex) => {
    row.forEach((saved, colIndex) => {
      const cell = props.grid[rowIndex]?.[colIndex]
      if (saved.value && cell) {
        cell.value = saved.value
        restored = true
      }
    })
  })

  if (restored) {
    toast.success('Puzzle progress loaded from your previous session')
  }
})

watch(() => props.grid, () => {
  if (props.grid.length === 0) return
  saveGridProgress(props.grid, props.clues)
}, { deep: true })

function otherDirection(value: Direction): Direction {
  return value === 'across' ? 'down' : 'across'
}

function select(cell: Cell | null | undefined, preferred = direction.value) {
  if (!cell || cell.isBlack) return
  selectedCell.value = cell
  const other = otherDirection(preferred)
  direction.value = !isCellInWordDirection(props.grid, cell, preferred) && isCellInWordDirection(props.grid, cell, other)
    ? other
    : preferred
}

function toggleDirection() {
  const other = otherDirection(direction.value)
  if (selectedCell.value && isCellInWordDirection(props.grid, selectedCell.value, other)) {
    direction.value = other
  }
}

function stepInWord(delta: 1 | -1) {
  if (!selectedCell.value) return
  return currentWord.value[currentWord.value.indexOf(selectedCell.value) + delta]
}

function handleCellClick(cell: Cell) {
  if (cell.isBlack) return
  if (focused.value && cell === selectedCell.value) toggleDirection()
  else select(cell)
  input.value?.focus()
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

function enterLetter(letter: string) {
  const cell = selectedCell.value
  if (!cell) return
  cell.value = letter.toUpperCase()
  select(stepInWord(1) ?? findNextWordInSameOrientation(props.grid, cell, direction.value))
}

function eraseLetter() {
  const cell = selectedCell.value
  if (!cell) return

  if (cell.value) {
    cell.value = ''
    select(stepInWord(-1))
    return
  }

  const previous = stepInWord(-1)
  if (previous) {
    previous.value = ''
    select(previous)
    return
  }

  const previousWord = findPreviousWordInSameOrientation(props.grid, cell, direction.value)
  if (previousWord) {
    select(getAllCellsInWord(props.grid, previousWord.row, previousWord.col, direction.value).at(-1))
  }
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
      cell.value = ''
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

  for (const cell of whiteCells.value) {
    cell.value = undefined
  }
  clearGridProgress(props.grid, props.clues)
  toast.success('Puzzle progress cleared')
}
</script>

<template>
  <div class="mx-auto max-w-md">
    <div
      :id="clueId"
      class="mb-4 min-h-28 rounded border-l-4 border-orange-600 bg-orange-50 p-4 shadow-sm"
      aria-live="polite"
      aria-atomic="true"
    >
      <template v-if="currentWordNumber">
        <p class="text-sm font-medium text-orange-800">
          {{ currentWordNumber }} {{ directionLabel }}
        </p>
        <p class="text-lg font-medium text-gray-900">
          {{ currentClue?.text ?? 'No clue was found for this answer' }}
        </p>
      </template>
      <p
        v-else
        class="italic text-gray-600"
      >
        Select a cell to see its clue
      </p>
    </div>

    <div
      class="relative touch-manipulation select-none border-2 border-gray-400 shadow-md"
      @mousedown.prevent
    >
      <div
        class="board grid"
        :style="{
          'gridTemplateRows': `repeat(${rows}, 1fr)`,
          'gridTemplateColumns': `repeat(${cols}, 1fr)`,
          'aspectRatio': `${cols} / ${rows}`,
          '--cols': cols,
        }"
        aria-hidden="true"
      >
        <div
          v-for="cell in cells"
          :key="`${cell.row}-${cell.col}`"
          class="relative"
          :style="{ gridRow: cell.row + 1, gridColumn: cell.col + 1 }"
          :class="cell.isBlack
            ? 'bg-gray-900'
            : [
              'border border-gray-300',
              selectedCell === cell ? 'bg-orange-200' : currentWordCells.has(cell) ? 'bg-orange-100' : 'bg-white',
              { 'z-20 scale-115': focused && selectedCell === cell },
            ]"
          @click="handleCellClick(cell)"
        >
          <span
            v-if="cell.number"
            class="cell-number absolute left-0.5 top-0 font-semibold leading-none text-gray-700"
          >{{ cell.number }}</span>
          <span class="cell-letter absolute inset-0 flex items-end justify-center font-bold leading-none text-gray-900">{{ cell.value }}</span>
          <span
            v-if="focused && selectedCell === cell"
            class="pointer-events-none absolute -inset-px border-3 border-orange-700"
          />
        </div>

        <div
          v-if="focused && wordOutline"
          class="pointer-events-none absolute z-10 ring-3 ring-orange-600"
          :style="wordOutline"
        />
      </div>

      <input
        ref="input"
        type="text"
        class="pointer-events-none absolute m-0 border-0 bg-transparent p-0 text-base text-transparent caret-transparent outline-hidden"
        :style="inputArea"
        :aria-label="inputLabel"
        :aria-describedby="clueId"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="characters"
        spellcheck="false"
        enterkeyhint="next"
        @focus="handleFocus"
        @keydown="handleKeydown"
        @input="handleInput"
      >
    </div>

    <div class="mt-4 flex items-center justify-between gap-4">
      <div class="flex items-center gap-3">
        <label
          :for="progressId"
          class="text-sm font-medium text-gray-700"
        >
          {{ completion }}% complete
        </label>
        <progress
          :id="progressId"
          :value="filledCount"
          :max="whiteCells.length || 1"
          class="h-2 w-24 appearance-none overflow-hidden rounded-full bg-gray-200 sm:w-32 [&::-moz-progress-bar]:bg-orange-600 [&::-webkit-progress-bar]:bg-gray-200 [&::-webkit-progress-value]:bg-orange-600"
        />
      </div>
      <button
        type="button"
        class="pressable flex items-center gap-1.5 rounded-md bg-orange-700 px-3 py-1.5 text-sm text-white hover:bg-orange-800"
        @click="openClearDialog"
      >
        <TrashIcon class="size-4" />
        Clear
      </button>
    </div>

    <details class="mt-6 text-sm text-gray-700">
      <summary class="font-medium text-gray-900">
        How to solve
      </summary>
      <ul class="mt-2 list-disc space-y-1 pl-5">
        <li>Tap or click a cell to select it. Select it again to switch between across and down.</li>
        <li>Type letters to fill in the answer.</li>
        <li>Use the arrow keys to move between cells, and Space to switch direction.</li>
        <li>Press Tab or Enter to jump to the next clue, and Shift+Tab to go back. From the last clue, Tab moves on to the rest of the page.</li>
        <li>Press Backspace to erase a letter, or Delete to clear the selected cell.</li>
      </ul>
    </details>

    <dialog
      ref="clearDialog"
      closedby="any"
      :aria-labelledby="clearTitleId"
      class="m-auto max-w-sm rounded-lg bg-white p-6 shadow-xl"
      @close="handleClearDialogClose"
    >
      <h2
        :id="clearTitleId"
        class="text-lg font-semibold text-gray-900"
      >
        Clear all answers?
      </h2>
      <p class="mt-2 text-sm text-gray-700">
        This removes every letter you have entered in this puzzle and cannot be undone.
      </p>
      <form
        method="dialog"
        class="mt-6 flex justify-end gap-2"
      >
        <button
          value="cancel"
          autofocus
          class="pressable rounded-md px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          value="clear"
          class="pressable rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800"
        >
          Clear answers
        </button>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.board {
  container-type: inline-size;
}

.cell-letter {
  font-size: calc(100cqi / var(--cols) * 0.65);
  padding-bottom: calc(100cqi / var(--cols) * 0.06);
}

.cell-number {
  font-size: max(0.625rem, calc(100cqi / var(--cols) * 0.28));
}
</style>
