<script setup lang="ts">
import { TrashIcon } from '@heroicons/vue/24/outline'
import { toast } from 'vue-sonner'
import type { Cell, Clue, Grid } from '#shared/types/grid'

const props = defineProps<{
  grid: Grid
  clues: Clue[]
  completionPercentage: number
}>()

const emit = defineEmits<{
  cellSelected: [cell: Cell]
  cellValueChanged: [cell: Cell, value: string]
}>()

const selectedCell = ref<Cell | null>(null)
const selectedDirection = ref<'across' | 'down'>('across')
// const showHelp = ref(false)

// Hidden input element for mobile keyboard
const hiddenInput = useTemplateRef('hiddenInput')

// Compute current clue text based on selection
const currentClue = computed(() => {
  if (!selectedCell.value) return null

  const direction = selectedDirection.value
  const number = selectedCell.value.number

  if (!number) {
    // Find the number of the word this cell belongs to
    const startCell = findWordStart(props.grid, selectedCell.value.row, selectedCell.value.col, direction)
    if (!startCell?.number) return null

    // Find clue with matching number and direction
    return props.clues.find(c => c.number === startCell.number && c.direction === direction) || null
  }

  // Find clue with matching number and direction
  const clue = props.clues.find(c => c.number === number && c.direction === direction)

  if (clue) return clue

  // If not found, try the other direction
  const otherDirection = direction === 'across' ? 'down' : 'across'
  return props.clues.find(c => c.number === number && c.direction === otherDirection) || null
})

// Compute cells that belong to the current word
const currentWordCells = computed(() => {
  if (!selectedCell.value) return []

  return getAllCellsInWord(
    props.grid,
    selectedCell.value.row,
    selectedCell.value.col,
    selectedDirection.value,
  )
})

// Compute dimensions for the word outline container with a smaller gap
const currentWordOutlineDimensions = computed(() => {
  if (currentWordCells.value.length === 0) return null

  if (!props.grid[0] || !currentWordCells.value[0]) return null

  const gapSize = 0

  const firstCell = currentWordCells.value[0]
  const lastCell = currentWordCells.value[currentWordCells.value.length - 1]!

  const left = (firstCell.col / props.grid[0].length) * 100 - (gapSize / 2)
  const top = (firstCell.row / props.grid.length) * 100 - (gapSize / 2)

  // For across words
  if (selectedDirection.value === 'across') {
    const width = ((lastCell.col - firstCell.col + 1) / props.grid[0]!.length) * 100 + gapSize
    const height = (1 / props.grid.length) * 100 + gapSize

    return { left, top, width, height }
  }

  // For down words
  else {
    const width = (1 / props.grid[0]!.length) * 100 + gapSize
    const height = ((lastCell.row - firstCell.row + 1) / props.grid.length) * 100 + gapSize

    return { left, top, width, height }
  }
})

// Initialize the grid on client-side only to load saved progress
onMounted(() => {
  if (!hasSavedProgress(props.grid)) {
    return
  }
  // Apply the saved values to the grid
  const loadedGrid = loadGridProgress(props.grid)

  let set = false

  // Update the values in the original grid
  loadedGrid.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      if (cell.value && props.grid[rowIndex]?.[colIndex]) {
        set = true
        props.grid[rowIndex]![colIndex]!.value = cell.value
      }
    })
  })

  if (set) {
    toast.success('Puzzle progress loaded from your previous session')
  }
})

watch(() => props.grid, () => {
  if (props.grid.length === 0) return

  saveGridProgress(props.grid)
}, { deep: true })

function selectCell(cell: Cell) {
  if (cell.isBlack) return

  if (selectedCell.value === cell) {
    // Toggle direction if clicking on the same cell
    selectedDirection.value = selectedDirection.value === 'across' ? 'down' : 'across'
  }
  else {
    selectedCell.value = cell

    // Check if we need to switch orientation based on cell placement
    const isInAcrossWord = isCellInWordDirection(props.grid, cell, 'across')
    const isInDownWord = isCellInWordDirection(props.grid, cell, 'down')

    // If the cell is only valid in one orientation, enforce that orientation
    if (!isInAcrossWord && isInDownWord) {
      selectedDirection.value = 'down'
    }
    else if (isInAcrossWord && !isInDownWord) {
      selectedDirection.value = 'across'
    }
    // If the cell is valid in both orientations, keep the current orientation
  }

  emit('cellSelected', cell)

  // Focus the hidden input to trigger virtual keyboard on mobile
  if (hiddenInput.value) {
    hiddenInput.value.focus()
  }
}

function handleKeyDown(event: KeyboardEvent) {
  if (!selectedCell.value) return

  const { row, col } = selectedCell.value

  // Ignore keystrokes with modifier keys (except Shift for uppercase letters)
  if ((event.ctrlKey || event.metaKey || event.altKey)) {
    return
  }

  // Handle tab to move between clue numbers (not individual cells)
  if (event.key === 'Tab') {
    event.preventDefault()

    // Find next or previous clue based on shift key
    const nextCell = event.shiftKey
      ? findPreviousWordInSameOrientation(
          props.grid,
          { row, col },
          selectedDirection.value,
        )
      : findNextWordInSameOrientation(
          props.grid,
          { row, col },
          selectedDirection.value,
        )

    if (nextCell) {
      selectedCell.value = nextCell
      emit('cellSelected', nextCell)
    }
    return
  }

  // Handle arrow keys for navigation with black cell skipping
  if (event.key === 'ArrowUp') {
    let newRow = row - 1
    // Skip black cells
    while (newRow >= 0 && props.grid[newRow]?.[col]?.isBlack) {
      newRow--
    }
    moveSelection(newRow, col)
    event.preventDefault()
  }
  else if (event.key === 'ArrowDown') {
    let newRow = row + 1
    // Skip black cells
    while (newRow < props.grid.length && props.grid[newRow]?.[col]?.isBlack) {
      newRow++
    }
    moveSelection(newRow, col)
    event.preventDefault()
  }
  else if (event.key === 'ArrowLeft') {
    let newCol = col - 1
    // Skip black cells
    while (newCol >= 0 && props.grid[row]?.[newCol]?.isBlack) {
      newCol--
    }
    moveSelection(row, newCol)
    event.preventDefault()
  }
  else if (event.key === 'ArrowRight') {
    let newCol = col + 1
    // Skip black cells
    while (props.grid[0] && newCol < props.grid[0].length && props.grid[row]?.[newCol]?.isBlack) {
      newCol++
    }
    moveSelection(row, newCol)
    event.preventDefault()
  }

  // Handle space to toggle direction
  if (event.key === ' ' || event.key === 'Spacebar') {
    selectedDirection.value = selectedDirection.value === 'across' ? 'down' : 'across'
    event.preventDefault()
    return
  }

  // Handle backspace - clear current cell and move backwards
  if (event.key === 'Backspace' || event.key === 'Delete') {
    if (selectedCell.value) {
      // Check if this is the first cell of the word and it's empty
      const wordCells = currentWordCells.value
      const isFirstCellOfWord = wordCells.length > 0 && wordCells[0] === selectedCell.value

      if (isFirstCellOfWord && !selectedCell.value.value) {
        // Move to the last cell of the previous word
        const prevWordFirstCell = findPreviousWordInSameOrientation(
          props.grid,
          { row, col },
          selectedDirection.value,
        )

        if (prevWordFirstCell) {
          updateCellValue(selectedCell.value, '')

          // Get the last cell of the previous word
          const prevWordCells = getAllCellsInWord(
            props.grid,
            prevWordFirstCell.row,
            prevWordFirstCell.col,
            selectedDirection.value,
          )

          const lastCellOfPrevWord = prevWordCells[prevWordCells.length - 1]

          if (lastCellOfPrevWord) {
            selectedCell.value = lastCellOfPrevWord
            emit('cellSelected', lastCellOfPrevWord)
          }
        }
      }
      else {
        updateCellValue(selectedCell.value, '')

        // Move to previous cell if we're in across mode
        if (selectedDirection.value === 'across') {
          moveSelection(row, col - 1)
        }
        else {
          moveSelection(row - 1, col)
        }
      }
    }
    event.preventDefault()
    return
  }

  // Handle letter keys (A-Z, a-z)
  if (event.key.length === 1 && /^[a-zA-Z]$/.test(event.key)) {
    const upperCaseLetter = event.key.toUpperCase()

    if (selectedCell.value) {
      updateCellValue(selectedCell.value, upperCaseLetter)

      // Check if this was the last cell in the word
      const wordCells = currentWordCells.value
      const isLastCellOfWord = wordCells.length > 0
        && wordCells[wordCells.length - 1] === selectedCell.value

      if (isLastCellOfWord) {
        // Move to the first cell of the next word in the same orientation
        const nextWordFirstCell = findNextWordInSameOrientation(
          props.grid,
          { row, col },
          selectedDirection.value,
        )

        if (nextWordFirstCell) {
          selectedCell.value = nextWordFirstCell
          emit('cellSelected', nextWordFirstCell)
        }
      }
      else {
        // Automatically advance to the next cell in the current word
        if (selectedDirection.value === 'across') {
          moveSelection(row, col + 1)
        }
        else {
          moveSelection(row + 1, col)
        }
      }
    }

    event.preventDefault()
  }
}

function handleHiddenInputChange() {
  if (!hiddenInput.value || !selectedCell.value) return

  const inputValue = hiddenInput.value.value
  if (inputValue && inputValue.length > 0) {
    // Get last character typed
    const lastChar = inputValue.charAt(inputValue.length - 1).toUpperCase()

    if (/^[A-Z]$/.test(lastChar)) {
      updateCellValue(selectedCell.value, lastChar)

      // Check if this was the last cell in the word
      const wordCells = currentWordCells.value
      const isLastCellOfWord = wordCells.length > 0
        && wordCells[wordCells.length - 1] === selectedCell.value

      if (isLastCellOfWord) {
        // Move to the first cell of the next word in the same orientation
        const nextWordFirstCell = findNextWordInSameOrientation(
          props.grid,
          { row: selectedCell.value.row, col: selectedCell.value.col },
          selectedDirection.value,
        )

        if (nextWordFirstCell) {
          selectedCell.value = nextWordFirstCell
          emit('cellSelected', nextWordFirstCell)
        }
      }
      else {
        // Auto advance to next cell
        const { row, col } = selectedCell.value
        if (selectedDirection.value === 'across') {
          moveSelection(row, col + 1)
        }
        else {
          moveSelection(row + 1, col)
        }
      }
    }

    // Clear the input for the next key press
    hiddenInput.value.value = ''
  }
}

// Update the cell value and emit event
function updateCellValue(cell: Cell, value: string) {
  // Update local cell value
  cell.value = value

  // Emit event to notify parent
  emit('cellValueChanged', cell, value)
}

function moveSelection(row: number, col: number) {
  const { grid } = props

  // Check if position is valid
  if (
    row >= 0
    && row < grid.length
    && col >= 0
    && grid[0]
    && col < grid[0].length
    && !grid[row]?.[col]?.isBlack
  ) {
    const newSelectedCell = grid[row]![col]!
    selectedCell.value = newSelectedCell
    emit('cellSelected', newSelectedCell)

    // Check if we need to switch orientation
    const isInAcrossWord = isCellInWordDirection(grid, newSelectedCell, 'across')
    const isInDownWord = isCellInWordDirection(grid, newSelectedCell, 'down')

    // If the cell is only valid in one orientation, switch to that orientation
    if (!isInAcrossWord && isInDownWord && selectedDirection.value === 'across') {
      selectedDirection.value = 'down'
    }
    else if (isInAcrossWord && !isInDownWord && selectedDirection.value === 'down') {
      selectedDirection.value = 'across'
    }
    // If the cell is valid in both orientations, keep the current orientation

    // Keep hidden input focused
    if (hiddenInput.value) {
      hiddenInput.value.focus()
    }
  }
}

// Clear all entered values from the grid
function handleClearGrid() {
  if (confirm('Are you sure you want to clear all your progress?')) {
    // Reset all cell values
    props.grid.forEach((row) => {
      row.forEach((cell) => {
        if (!cell.isBlack) {
          cell.value = undefined
        }
      })
    })

    // Clear from localStorage
    clearGridProgress(props.grid)

    toast.success('Puzzle progress cleared')
  }
}
</script>

<template>
  <div
    class="select-none"
    role="application"
    aria-label="Crossword puzzle"
    @keydown="handleKeyDown"
  >
    <div class="max-w-md mx-auto">
      <div
        v-if="clues.length > 0"
        class="bg-orange-50 p-4 mb-4 min-h-[80px] border-l-4 border-orange-500 shadow-sm rounded"
        aria-live="polite"
        role="region"
        aria-atomic="true"
      >
        <template v-if="currentClue">
          <div class="text-sm font-medium text-orange-800">
            {{ currentClue.number }} {{ selectedDirection === 'across' ? 'Across' : 'Down' }}
          </div>
          <div class="text-gray-900 text-lg font-medium">
            {{ currentClue.text }}
          </div>
        </template>
        <div
          v-else
          class="text-orange-500 italic"
        >
          Select a cell to view clues
        </div>
      </div>

      <input
        ref="hiddenInput"
        type="text"
        class="sr-only"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        aria-hidden="true"
        @input="handleHiddenInputChange"
      >

      <div
        class="grid max-w-full mx-auto border-2 border-gray-400 shadow-md relative"
        :style="{
          gridTemplateRows: `repeat(${grid.length}, 1fr)`,
          gridTemplateColumns: `repeat(${grid[0]!.length}, 1fr)`,
          aspectRatio: '1',
        }"
        role="grid"
        aria-label="Crossword puzzle grid"
      >
        <!-- Word outline container - absolute positioned over the entire current word -->
        <div
          v-if="currentWordOutlineDimensions"
          class="absolute pointer-events-none z-10 bg-transparent"
          :style="{
            left: `${currentWordOutlineDimensions.left}%`,
            top: `${currentWordOutlineDimensions.top}%`,
            width: `${currentWordOutlineDimensions.width}%`,
            height: `${currentWordOutlineDimensions.height}%`,
            boxShadow: '0 0 0 4px rgba(249, 115, 22, 1)',
          }"
          role="presentation"
          aria-hidden="true"
        />

        <div
          v-for="cell in grid.flat()"
          :key="`cell-${cell.row}-${cell.col}`"
          class="relative aspect-square cursor-pointer select-none transition-all duration-150 ease-out"
          :style="{
            gridRow: cell.row + 1,
            gridColumn: cell.col + 1,
          }"
          :class="{
            'bg-gray-900': cell.isBlack && selectedCell !== cell,
            'bg-white': !cell.isBlack && selectedCell !== cell,
            'bg-orange-200 border-orange-500 rounded-none z-10 scale-140 absolute': selectedCell === cell,
            'bg-orange-100': !cell.isBlack && currentWordCells.includes(cell),
            'border-gray-300 border': !cell.isBlack,
            'focus:outline-none focus:ring-2 focus:ring-orange-500 focus:z-10': true,
          }"
          role="textbox"
          :aria-selected="selectedCell === cell"
          :aria-readonly="cell.isBlack"
          :aria-label="`Cell at row ${cell.row + 1}, column ${cell.col + 1}${cell.number ? ', number ' + cell.number : ''}${cell.value ? ', letter ' + cell.value : ''}${currentWordCells.includes(cell) ? ', in current word' : ''}`"
          @click="selectCell(cell)"
        >
          <div
            v-if="cell.number"
            class="absolute top-0 left-0.5 text-[8px] leading-3 font-semibold text-gray-600"
          >
            {{ cell.number }}
          </div>

          <div
            class="flex items-center justify-center font-bold text-lg md:text-xl leading-none inset-0 absolute"
          >
            {{ cell.value }}
          </div>

          <div
            v-if="selectedCell === cell"
            class="absolute -inset-[1px] pointer-events-none border-3 border-orange-500"
            role="presentation"
            aria-hidden="true"
          />
        </div>
      </div>

      <div class="mt-4 flex justify-between items-center">
        <div class="flex items-center gap-3">
          <span class="text-sm font-medium text-gray-700">
            {{ $props.completionPercentage }}% complete
          </span>
          <div class="w-32 bg-gray-200 rounded-full h-2">
            <div
              class="bg-orange-500 h-2 rounded-full"
              :style="{ width: `${$props.completionPercentage}%` }"
            />
          </div>
        </div>
        <div class="flex flex-row gap-2">
          <button
            class="text-white bg-orange-500 hover:bg-orange-700 px-3 py-1.5 rounded-md text-sm flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-orange-500"
            @click="handleClearGrid"
          >
            <TrashIcon class="h-4 w-4" />
            <span class="sr-only">Clear puzzle progress</span>
          </button>

          <!-- <button
            class="text-white bg-orange-500 hover:bg-orange-700 px-3 py-1.5 rounded-md text-sm flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-orange-500"
            :aria-expanded="showHelp"
            @click="showHelp = !showHelp"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fill-rule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-3a1 1 0 00-.867.5 1 1 0 11-1.731-1A3 3 0 0113 8a3.001 3.001 0 01-2 2.83V11a1 1 0 11-2 0v-1a1 1 0 011-1 1 0 100-2zm0 8a1 1 0 100-2 1 1 0 000 2z"
                clip-rule="evenodd"
              />
            </svg>
            <span class="sr-only">Show crossword puzzle help</span>
          </button> -->
        </div>
      </div>

      <!-- <div
        v-if="showHelp"
        class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        @click.self="showHelp = false"
      >
        <div
          class="bg-white rounded-lg max-w-full w-full p-6 shadow-xl"
          role="document"
        >
          <div class="flex justify-between items-start">
            <h3
              id="help-title"
              class="text-lg font-medium text-orange-700"
            >
              How to Solve
            </h3>
            <button
              class="text-gray-400 hover:text-gray-500 focus:outline-none focus:ring-2 focus:ring-orange-500 rounded"
              aria-label="Close help"
              @click="showHelp = false"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="h-5 w-5"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fill-rule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>
          </div>
          <div class="mt-3 text-sm text-gray-700">
            <ul class="list-disc pl-5 space-y-2">
              <li>Click a cell to select it</li>
              <li>Click again to switch between across and down</li>
              <li>Type letters to fill in the cells</li>
              <li>Use arrow keys to navigate between cells</li>
              <li>Press Space to toggle direction</li>
              <li>Press Tab to move between clues</li>
              <li>Press Backspace to delete letters</li>
            </ul>
          </div>
          <div class="mt-4">
            <button
              class="w-full px-4 py-2 bg-orange-500 text-white rounded focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 hover:bg-orange-600"
              @click="showHelp = false"
            >
              Got it!
            </button>
          </div>
        </div>
      </div> -->
    </div>
  </div>
</template>
