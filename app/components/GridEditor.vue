<script setup lang="ts">
import type { Cell, Grid } from '#shared/types/grid'

const props = defineProps<{ grid: Grid }>()

const emit = defineEmits<{
  save: [grid: Grid]
  cancel: []
}>()

const headingId = useId()
const heading = useTemplateRef('heading')

const draft = ref(props.grid.map(row => row.map(({ number: _, ...cell }): Cell => ({ ...cell }))))
const numbered = computed(() => assignCellNumbers(draft.value))
const cells = computed(() => numbered.value.flat())
const rows = computed(() => draft.value.length)
const cols = computed(() => draft.value[0]?.length ?? 0)
const changed = computed(() => {
  let count = 0
  for (const row of draft.value) {
    for (const cell of row) {
      if (cell.isBlack !== props.grid[cell.row]?.[cell.col]?.isBlack) count++
    }
  }
  return count
})

function toggle(cell: Cell) {
  const original = props.grid[cell.row]![cell.col]!
  const target = draft.value[cell.row]![cell.col]!
  target.isBlack = !target.isBlack
  const restored = target.isBlack === original.isBlack
  target.uncertain = restored ? original.uncertain : false
  target.value = restored ? original.value : undefined
}

function save() {
  emit('save', assignCellNumbers(draft.value))
}

onMounted(() => heading.value?.focus())
</script>

<template>
  <section
    class="mx-auto max-w-[40rem]"
    :aria-labelledby="headingId"
  >
    <h2
      :id="headingId"
      ref="heading"
      tabindex="-1"
      class="font-serif text-[1.375rem] leading-tight text-plate-100"
    >
      Fix the grid
    </h2>
    <p class="mt-1.5 max-w-[60ch] text-[0.8125rem] leading-relaxed text-steel-300">
      Tap a cell to switch it between black and white, so the grid matches the printed one.
    </p>

    <PlatePanel class="mt-4">
      <div class="p-2.5 sm:p-3">
        <div
          class="board grid touch-manipulation select-none gap-px bg-plate-300 p-px"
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
            v-memo="[cell.isBlack, cell.number, cell.uncertain, cell.isBlack !== grid[cell.row]?.[cell.col]?.isBlack]"
            type="button"
            class="cell relative"
            :class="cell.isBlack ? 'bg-ink-900 hover:bg-ink-700' : 'bg-plate-50 hover:bg-plate-200'"
            :aria-label="`Row ${cell.row + 1}, column ${cell.col + 1}, ${cell.isBlack ? 'black' : 'white'}`"
            @click="toggle(cell)"
          >
            <span
              v-if="cell.number"
              class="cell-number tabular absolute left-0.5 top-0 font-semibold leading-none text-ink-700"
              aria-hidden="true"
            >{{ cell.number }}</span>
            <span
              v-if="cell.uncertain || cell.isBlack !== grid[cell.row]?.[cell.col]?.isBlack"
              class="pointer-events-none absolute inset-0 ring-2 ring-inset"
              :class="cell.uncertain ? 'ring-reticle-500' : 'ring-lamp-400'"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </PlatePanel>

    <p
      class="tabular mt-2 text-[0.5625rem] uppercase tracking-[0.16em] text-steel-300"
      aria-live="polite"
    >
      {{ changed === 1 ? '1 cell changed' : `${changed} cells changed` }}
    </p>

    <div class="mt-4 flex justify-end gap-2">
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

.cell-number {
  /* Sized against the board, not the root font size: a cell is a fixed lattice unit, so a
     number that grows with the page would overflow it. */
  font-size: min(max(8px, calc(100cqi / var(--cols) * 0.26)), calc(100cqi / var(--cols) * 0.6));
}
</style>
