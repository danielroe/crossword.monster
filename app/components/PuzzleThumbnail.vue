<script setup lang="ts">
import type { Grid } from '#shared/types/grid'

const props = defineProps<{
  grid: Grid
}>()

const rows = computed(() => props.grid.length)
const cols = computed(() => props.grid[0]?.length ?? 0)
const cells = computed(() => props.grid.flat())
</script>

<template>
  <span
    class="thumb grid select-none gap-px bg-plate-300 p-px"
    :style="{
      'gridTemplateRows': `repeat(${rows}, 1fr)`,
      'gridTemplateColumns': `repeat(${cols}, 1fr)`,
      'aspectRatio': `${cols} / ${rows}`,
      '--cols': cols,
    }"
    aria-hidden="true"
  >
    <span
      v-for="cell in cells"
      :key="`${cell.row}-${cell.col}`"
      class="cell relative"
      :class="cell.isBlack ? 'bg-ink-900' : 'bg-plate-50'"
      :style="{ gridRow: cell.row + 1, gridColumn: cell.col + 1 }"
    >
      <span class="cell-letter absolute inset-0 flex items-end justify-center leading-none text-ink-900">{{ cell.value }}</span>
    </span>
  </span>
</template>

<style scoped>
.thumb {
  container-type: inline-size;
}

.cell-letter {
  font-size: calc(100cqi / var(--cols) * 0.62);
  padding-bottom: calc(100cqi / var(--cols) * 0.05);
}
</style>
