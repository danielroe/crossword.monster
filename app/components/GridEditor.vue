<script setup lang="ts">
import { MagnifyingGlassIcon, MinusIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import type { Cell, Grid, ScanSource } from '#shared/types/grid'
import type { GridResize } from '~/utils/lens-transform'
import { adjustScanSource, boardLensTriangles } from '~/utils/lens-transform'

const MIN_SIZE = 2
const MAX_SIZE = 35

const props = defineProps<{
  grid: Grid
  photoUrl?: string | null
  source?: ScanSource | null
}>()

const emit = defineEmits<{
  save: [grid: Grid, resize: GridResize]
  cancel: []
}>()

const headingId = useId()
const heading = useTemplateRef('heading')
const keypad = useMediaQuery('(pointer: coarse)')

const originalRows = props.grid.length
const originalCols = props.grid[0]?.length ?? 0

const draft = ref(props.grid.map(row => row.map(({ number: _, ...cell }): Cell => ({ ...cell }))))
const rowOffset = ref(0)
const colOffset = ref(0)
const lensOn = ref(true)
const photo = shallowRef<HTMLImageElement | null>(null)
const boardLensCanvas = useTemplateRef('boardLensCanvas')

const numbered = computed(() => assignCellNumbers(draft.value))
const cells = computed(() => numbered.value.flat())
const rows = computed(() => draft.value.length)
const cols = computed(() => draft.value[0]?.length ?? 0)

function originalCell(row: number, col: number) {
  return props.grid[row - rowOffset.value]?.[col - colOffset.value]
}

function isCellChanged(cell: Cell) {
  const original = originalCell(cell.row, cell.col)
  return cell.isBlack !== (original?.isBlack ?? false)
    || (cell.value || undefined) !== (original?.value || undefined)
}

const changed = computed(() => {
  let count = 0
  for (const row of draft.value) {
    for (const cell of row) {
      if (isCellChanged(cell)) count++
    }
  }
  return count
})

const resized = computed(() => (
  rows.value !== originalRows
  || cols.value !== originalCols
  || rowOffset.value !== 0
  || colOffset.value !== 0
))

const statusText = computed(() => {
  const cellsLabel = changed.value === 1 ? '1 cell changed' : `${changed.value} cells changed`
  return resized.value ? `${rows.value} × ${cols.value} · ${cellsLabel}` : cellsLabel
})

function reindex() {
  draft.value.forEach((row, r) => {
    row.forEach((cell, c) => {
      cell.row = r
      cell.col = c
    })
  })
}

function addRow(edge: 'top' | 'bottom') {
  if (rows.value >= MAX_SIZE) return
  const row: Cell[] = Array.from({ length: cols.value }, (_, col) => ({
    row: edge === 'top' ? 0 : rows.value,
    col,
    isBlack: false,
  }))
  if (edge === 'top') {
    draft.value.unshift(row)
    rowOffset.value++
    reindex()
  }
  else {
    draft.value.push(row)
  }
}

function removeRow(edge: 'top' | 'bottom') {
  if (rows.value <= MIN_SIZE) return
  if (edge === 'top') {
    draft.value.shift()
    rowOffset.value--
    reindex()
  }
  else {
    draft.value.pop()
  }
}

function addCol(edge: 'left' | 'right') {
  if (cols.value >= MAX_SIZE) return
  if (edge === 'left') {
    draft.value.forEach((row, r) => row.unshift({ row: r, col: 0, isBlack: false }))
    colOffset.value++
    reindex()
  }
  else {
    const col = cols.value
    draft.value.forEach((row, r) => row.push({ row: r, col, isBlack: false }))
  }
}

function removeCol(edge: 'left' | 'right') {
  if (cols.value <= MIN_SIZE) return
  if (edge === 'left') {
    draft.value.forEach(row => row.shift())
    colOffset.value--
    reindex()
  }
  else {
    draft.value.forEach(row => row.pop())
  }
}

function toggle(cell: Cell) {
  const original = originalCell(cell.row, cell.col)
  const target = draft.value[cell.row]![cell.col]!
  target.isBlack = !target.isBlack
  const restored = !!original && target.isBlack === original.isBlack
  target.uncertain = restored ? original.uncertain : false
  target.value = restored ? original.value : undefined
}

const resize = computed<GridResize>(() => ({
  top: rowOffset.value,
  bottom: rows.value - originalRows - rowOffset.value,
  left: colOffset.value,
  right: cols.value - originalCols - colOffset.value,
}))

const activeSource = computed(() => (
  props.source ? adjustScanSource(props.source, resize.value) : null
))

const lensAvailable = computed(() => (activeSource.value?.corners.length ?? 0) >= 4 && !!photo.value)
const showLens = computed(() => lensOn.value && lensAvailable.value)

function drawBoardLens() {
  const canvas = boardLensCanvas.value
  const image = photo.value
  const source = activeSource.value
  if (!canvas || !image || !source) return

  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return

  const triangles = boardLensTriangles({
    source,
    width,
    height,
    imageWidth: image.naturalWidth,
    imageHeight: image.naturalHeight,
  })
  if (!triangles.length) return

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
  context.imageSmoothingQuality = 'high'

  for (const { clip: [p0, p1, p2], matrix } of triangles) {
    context.save()
    context.beginPath()
    context.moveTo(p0[0] * ratio, p0[1] * ratio)
    context.lineTo(p1[0] * ratio, p1[1] * ratio)
    context.lineTo(p2[0] * ratio, p2[1] * ratio)
    context.closePath()
    context.clip()
    context.setTransform(...matrix.map(value => value * ratio) as [number, number, number, number, number, number])
    context.drawImage(image, 0, 0)
    context.restore()
  }
}

watch(() => props.photoUrl, (url, _, onCleanup) => {
  photo.value = null
  if (!url) return
  let active = true
  onCleanup(() => {
    active = false
  })
  const image = new Image()
  image.addEventListener('load', () => {
    if (active) photo.value = image
  })
  image.src = url
}, { immediate: true })

watch([showLens, activeSource, photo], async () => {
  if (!showLens.value) return
  await nextTick()
  drawBoardLens()
})

useResizeObserver(boardLensCanvas, () => {
  if (showLens.value) drawBoardLens()
})

function toggleLens() {
  if (!lensAvailable.value) return
  lensOn.value = !lensOn.value
}

function cellTone(cell: Cell) {
  if (showLens.value) {
    return cell.isBlack
      ? 'lens-black bg-ink-900/55 hover:bg-ink-900/40'
      : 'bg-transparent hover:bg-lamp-300/25'
  }
  return cell.isBlack ? 'bg-ink-900 hover:bg-ink-700' : 'bg-plate-50 hover:bg-plate-200'
}

function save() {
  emit('save', assignCellNumbers(draft.value), resize.value)
}

const edges = computed(() => [
  {
    label: 'Top',
    removeLabel: 'Remove top row',
    addLabel: 'Add top row',
    canRemove: rows.value > MIN_SIZE,
    canAdd: rows.value < MAX_SIZE,
    remove: () => removeRow('top'),
    add: () => addRow('top'),
  },
  {
    label: 'Bottom',
    removeLabel: 'Remove bottom row',
    addLabel: 'Add bottom row',
    canRemove: rows.value > MIN_SIZE,
    canAdd: rows.value < MAX_SIZE,
    remove: () => removeRow('bottom'),
    add: () => addRow('bottom'),
  },
  {
    label: 'Left',
    removeLabel: 'Remove left column',
    addLabel: 'Add left column',
    canRemove: cols.value > MIN_SIZE,
    canAdd: cols.value < MAX_SIZE,
    remove: () => removeCol('left'),
    add: () => addCol('left'),
  },
  {
    label: 'Right',
    removeLabel: 'Remove right column',
    addLabel: 'Add right column',
    canRemove: cols.value > MIN_SIZE,
    canAdd: cols.value < MAX_SIZE,
    remove: () => removeCol('right'),
    add: () => addCol('right'),
  },
])

onMounted(() => heading.value?.focus({ preventScroll: true }))
</script>

<template>
  <section
    class="solve-layout"
    :aria-labelledby="headingId"
  >
    <div
      class="solve-stage"
      :class="{ 'has-keypad': keypad }"
    >
      <div class="solve-plate">
        <div
          class="plate-fit"
          :style="{ '--aspect': cols / rows }"
        >
          <PlatePanel>
            <div class="p-(--plate-pad)">
              <div class="relative">
                <canvas
                  v-if="showLens"
                  ref="boardLensCanvas"
                  class="pointer-events-none absolute inset-px size-[calc(100%-2px)]"
                  aria-hidden="true"
                />
                <div
                  class="board relative grid touch-manipulation select-none gap-px p-px"
                  :class="showLens ? 'bg-transparent' : 'bg-plate-300'"
                  :style="{
                    'gridTemplateRows': `repeat(${rows}, 1fr)`,
                    'gridTemplateColumns': `repeat(${cols}, 1fr)`,
                    'aspectRatio': `${cols} / ${rows}`,
                    '--cols': cols,
                  }"
                >
                  <button
                    v-for="cell in cells"
                    :key="`${cell.row}-${cell.col}`"
                    v-memo="[cell.isBlack, cell.number, cell.uncertain, isCellChanged(cell), showLens]"
                    type="button"
                    class="cell relative"
                    :class="[cellTone(cell), showLens && 'ring-1 ring-inset ring-lamp-500/30']"
                    :aria-label="`Row ${cell.row + 1}, column ${cell.col + 1}, ${cell.isBlack ? 'black' : 'white'}`"
                    @click="toggle(cell)"
                  >
                    <span
                      v-if="cell.number && !showLens"
                      class="cell-number tabular absolute left-0.5 top-0 font-semibold leading-none text-ink-700"
                      aria-hidden="true"
                    >{{ cell.number }}</span>
                    <span
                      v-if="cell.uncertain || isCellChanged(cell)"
                      class="pointer-events-none absolute inset-0 ring-2 ring-inset"
                      :class="cell.uncertain ? 'ring-reticle-500' : 'ring-lamp-400'"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </div>
          </PlatePanel>
        </div>

        <div
          v-if="source && photoUrl"
          class="mt-1 flex items-center justify-between gap-3"
        >
          <button
            type="button"
            role="switch"
            class="pressable -ml-2 flex items-center gap-2 rounded-sm px-2 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] hover:bg-room-800 disabled:opacity-45"
            :class="showLens ? 'text-lamp-300' : 'text-steel-200'"
            :aria-checked="showLens"
            :disabled="!lensAvailable"
            @click="toggleLens"
          >
            <span
              class="relative h-4 w-[30px] rounded-full ring-1 ring-inset"
              :class="showLens ? 'bg-lamp-400 ring-lamp-400' : 'bg-room-700 ring-steel-600'"
              aria-hidden="true"
            >
              <span
                class="absolute left-0.5 top-0.5 size-3 rounded-full motion-safe:transition-transform motion-safe:duration-150"
                :class="showLens ? 'translate-x-3.5 bg-ink-900' : 'bg-steel-300'"
              />
            </span>
            <MagnifyingGlassIcon
              class="size-4"
              aria-hidden="true"
            />
            Lens
          </button>
        </div>
      </div>

      <div class="solve-clue shrink-0 border border-room-700 bg-room-850 p-3.5">
        <h2
          :id="headingId"
          ref="heading"
          tabindex="-1"
          class="font-serif text-[1.125rem] leading-tight text-plate-100 focus:outline-none"
        >
          Fix the grid
        </h2>
        <p class="mt-1 text-[0.75rem] leading-relaxed text-steel-300">
          Tap a cell to switch it between black and white, or adjust any edge.
        </p>

        <div class="mt-3 border-t border-room-700 pt-3">
          <div class="flex items-baseline justify-between">
            <span class="text-[0.5625rem] uppercase tracking-[0.16em] text-steel-400">Size</span>
            <span class="tabular text-[0.75rem] font-semibold text-plate-100">{{ rows }} × {{ cols }}</span>
          </div>

          <div class="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
            <div
              v-for="edge in edges"
              :key="edge.label"
              class="flex items-center justify-between gap-2"
            >
              <span class="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-300">{{ edge.label }}</span>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  class="pressable flex size-7 items-center justify-center rounded-sm border border-room-700 bg-room-800 text-steel-200 hover:bg-room-700 disabled:opacity-35"
                  :aria-label="edge.removeLabel"
                  :disabled="!edge.canRemove"
                  @click="edge.remove"
                >
                  <MinusIcon
                    class="size-3.5"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  class="pressable flex size-7 items-center justify-center rounded-sm border border-room-700 bg-room-800 text-steel-200 hover:bg-room-700 disabled:opacity-35"
                  :aria-label="edge.addLabel"
                  :disabled="!edge.canAdd"
                  @click="edge.add"
                >
                  <PlusIcon
                    class="size-3.5"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </div>
        </div>

        <p
          class="tabular mt-3 border-t border-room-700 pt-2.5 text-[0.5625rem] uppercase tracking-[0.16em] text-steel-300"
          aria-live="polite"
        >
          {{ statusText }}
        </p>

        <div class="mt-3 flex justify-end gap-2">
          <button
            type="button"
            class="pressable h-9 rounded-sm px-3 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-300 hover:bg-room-800 hover:text-steel-200"
            @click="emit('cancel')"
          >
            Cancel
          </button>
          <button
            type="button"
            class="pressable h-9 rounded-sm bg-lamp-400 px-3 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-ink-900 hover:bg-lamp-300"
            @click="save"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.board {
  container-type: inline-size;
  contain: layout style;
}

.cell {
  contain: layout style;
}

.lens-black {
  background-image: repeating-linear-gradient(
    -45deg,
    transparent 0 5px,
    rgb(230 169 79 / 0.34) 5px 6px
  );
}

.cell-number {
  /* Sized against the board, not the root font size: a cell is a fixed lattice unit, so a
     number that grows with the page would overflow it. */
  font-size: min(max(8px, calc(100cqi / var(--cols) * 0.26)), calc(100cqi / var(--cols) * 0.6));
}
</style>
