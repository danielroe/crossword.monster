<script setup lang="ts">
import type { Grid } from '#shared/types/grid'

const props = defineProps<{
  grid: Grid
}>()

const rows = computed(() => props.grid.length)
const cols = computed(() => props.grid[0]?.length ?? 0)
const cells = computed(() => props.grid.flat())

// A square per cell costs 225 nodes for a 15x15 puzzle, and the history dialog draws one
// thumbnail per saved puzzle. One path per layer keeps that to a handful of nodes.
const blackPath = computed(() => cells.value
  .filter(cell => cell.isBlack)
  .map(cell => `M${cell.col} ${cell.row}h1v1h-1z`)
  .join(''))

const rulesPath = computed(() => {
  const rules: string[] = []
  for (let col = 1; col < cols.value; col++) rules.push(`M${col} 0v${rows.value}`)
  for (let row = 1; row < rows.value; row++) rules.push(`M0 ${row}h${cols.value}`)
  return rules.join('')
})

const letters = computed(() => cells.value.filter(cell => cell.value))
</script>

<template>
  <svg
    class="thumb block"
    :viewBox="`0 0 ${cols} ${rows}`"
    :style="{ aspectRatio: `${cols} / ${rows}` }"
    aria-hidden="true"
  >
    <rect
      :width="cols"
      :height="rows"
      class="fill-plate-50"
    />
    <path
      :d="rulesPath"
      class="stroke-plate-300"
      stroke-width="1"
      vector-effect="non-scaling-stroke"
    />
    <path
      :d="blackPath"
      class="fill-ink-900"
    />
    <text
      v-for="cell in letters"
      :key="`${cell.row}-${cell.col}`"
      :x="cell.col + 0.5"
      :y="cell.row + 0.9"
      :font-size="0.62"
      text-anchor="middle"
      class="fill-ink-900 font-sans font-medium"
    >{{ cell.value }}</text>
  </svg>
</template>

<style scoped>
.thumb {
  container-type: inline-size;
}
</style>
