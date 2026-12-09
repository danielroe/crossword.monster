<script setup lang="ts">
import { useObjectUrl } from '@vueuse/core'
import type { Clue, Crossword, ScanSource } from '#shared/types/grid'
import type { ScanProgress } from '~/vision/client'
import type { Point } from '~/vision/geometry'
import { buildClueSources } from '~/utils/lens-transform'
import { applyHomography, perspectiveTransform } from '~/vision/geometry'

const props = defineProps<{
  image: Blob
}>()

const emit = defineEmits<{
  processed: [result: Crossword]
  error: [message: string]
}>()

const preview = useObjectUrl(() => props.image)
const photoSize = shallowRef<{ width: number, height: number } | null>(null)
const isProcessing = ref(false)
const found = shallowRef<Extract<ScanProgress, { stage: 'detected' }> | null>(null)
const reading = shallowRef<Extract<ScanProgress, { stage: 'reading' }> | null>(null)
const pageUrl = useObjectUrl(() => reading.value?.page)

const status = computed(() => {
  if (reading.value) return 'Reading the clues'
  if (found.value) return `Found the ${found.value.grid.rows} × ${found.value.grid.cols} grid`
  return isProcessing.value ? 'Looking for the grid' : ''
})

const detail = computed(() => {
  if (!reading.value) return found.value ? 'Starting the text reader' : ''
  const { pass, variant, rectangles, index } = reading.value.region
  const block = rectangles.length > 1 ? `, block ${index + 1} of ${rectangles.length}` : ''
  return `Pass ${pass}${variant === 'flat' ? ' with shadows evened out' : ''}${block}`
})

const outline = computed(() => {
  if (!found.value) return null
  const { corners, rows, cols } = found.value.grid
  const homography = perspectiveTransform([[0, 0], [1, 0], [1, 1], [0, 1]], corners)
  if (!homography) return null
  const at = (u: number, v: number) => applyHomography(homography, [u, v]).map(n => n.toFixed(1)).join(' ')
  const path = (points: Point[]) => `M${points.map(([u, v]) => at(u, v)).join('L')}`
  const lines = [
    ...Array.from({ length: rows - 1 }, (_, k) => path([[0, (k + 1) / rows], [1, (k + 1) / rows]])),
    ...Array.from({ length: cols - 1 }, (_, k) => path([[(k + 1) / cols, 0], [(k + 1) / cols, 1]])),
  ]
  const { width, height } = found.value.image
  return {
    frame: `${path([[0, 0], [1, 0], [1, 1], [0, 1]])}Z`,
    shade: `M0 0H${width}V${height}H0Z${path([[0, 0], [0, 1], [1, 1], [1, 0]])}Z`,
    lattice: lines.join(''),
  }
})

const placedCells = computed(() => {
  const grid = reading.value?.grid
  const cells = found.value?.grid.cells
  if (!grid || !cells) return []
  const width = grid.width / (cells[0]?.length ?? 1)
  const height = grid.height / cells.length
  return cells.flatMap((row, r) => row.map((cell, c) => ({
    key: `${r}-${c}`,
    x: grid.left + c * width,
    y: grid.top + r * height,
    width,
    height,
    row: r,
    ...cell,
  })))
})

async function processImage(image: Blob, signal: AbortSignal) {
  isProcessing.value = true
  found.value = null
  reading.value = null

  try {
    const { gridSlots, isEnumerated, scanCrossword } = await import('~/vision/client')
    const scan = await scanCrossword(image, (progress) => {
      if (progress.stage === 'detected') found.value = progress
      else if (progress.stage === 'reading') reading.value = progress
    }, signal)
    if (!scan) {
      throw new Error('Couldn\'t find a crossword grid in that photo. Try again with the whole grid in frame and even light.')
    }

    const grid = assignCellNumbers(scan.grid.cells.map((cells, row) => cells.map((cell, col) => ({
      row,
      col,
      isBlack: cell.isBlack,
      uncertain: cell.repaired,
    }))))
    const enumerated = isEnumerated(scan.clues)
    const clues: Clue[] = []
    const unclaimed: Clue[] = []
    for (const { number, direction, text, verdict } of scan.clues) {
      if (verdict === 'no-slot') {
        unclaimed.push({ number, direction, text })
      }
      else {
        clues.push({
          number,
          direction,
          text,
          uncertain: verdict === 'length-mismatch' || (verdict === 'no-enumeration' && enumerated),
        })
      }
    }
    const clueSources = buildClueSources({
      clues: scan.clues,
      slots: gridSlots(scan.grid.cells),
      sourceFromTarget: scan.sourceFromTarget,
      imageWidth: scan.image.width,
      imageHeight: scan.image.height,
    })
    const source: ScanSource = {
      corners: scan.grid.corners.map(([x, y]) => [x / scan.image.width, y / scan.image.height]),
      rows: scan.grid.rows,
      cols: scan.grid.cols,
      ...(clueSources ? { clues: clueSources } : {}),
      ...(unclaimed.length ? { unclaimed } : {}),
    }

    emit('processed', { grid, clues, unclaimed, source })
  }
  catch (error) {
    if (signal.aborted) return
    console.error('Error processing crossword:', error)
    emit('error', error instanceof Error ? error.message : 'Couldn\'t read that photo.')
  }
  finally {
    if (!signal.aborted) isProcessing.value = false
  }
}

watch(preview, (url) => {
  photoSize.value = null
  if (!url) return
  const image = new Image()
  image.addEventListener('load', () => {
    photoSize.value = { width: image.naturalWidth, height: image.naturalHeight }
  })
  image.src = url
}, { immediate: true })

watch(() => props.image, (image, _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  processImage(image, controller.signal)
}, { immediate: true })
</script>

<template>
  <div>
    <PlatePanel class="plate-in">
      <div class="p-2.5">
        <div class="relative overflow-hidden bg-room-950">
          <Transition
            name="plate-swap"
            mode="out-in"
          >
            <div
              v-if="reading && pageUrl"
              key="page"
              class="relative"
            >
              <img
                :src="pageUrl"
                alt="Your photo, straightened"
                :width="reading.size.width"
                :height="reading.size.height"
                class="block h-auto max-h-[44vh] w-full object-contain"
              >
              <svg
                class="pointer-events-none absolute inset-0 size-full"
                :viewBox="`0 0 ${reading.size.width} ${reading.size.height}`"
                preserveAspectRatio="xMidYMid meet"
                aria-hidden="true"
              >
                <rect
                  v-for="cell in placedCells"
                  :key="cell.key"
                  class="fill-in"
                  :style="{ animationDelay: `${cell.row * 30}ms` }"
                  :x="cell.x"
                  :y="cell.y"
                  :width="cell.width"
                  :height="cell.height"
                  :fill="cell.isBlack ? 'var(--color-ink-900)' : 'var(--color-plate-50)'"
                  :stroke="cell.repaired ? 'var(--color-reticle-500)' : 'var(--color-plate-300)'"
                  :stroke-width="cell.repaired ? 2.5 : 1"
                  vector-effect="non-scaling-stroke"
                />
                <rect
                  v-for="(block, k) in reading.region.rectangles"
                  :key="`${reading.region.pass}-${k}`"
                  :x="block.left"
                  :y="block.top"
                  :width="block.width"
                  :height="block.height"
                  :class="k === reading.region.index ? 'block-active' : ''"
                  :fill="k === reading.region.index ? 'var(--color-lamp-400)' : k < reading.region.index ? 'var(--color-steel-300)' : 'none'"
                  :fill-opacity="k === reading.region.index ? 0.16 : 0.08"
                  :stroke="k === reading.region.index ? 'var(--color-lamp-400)' : 'var(--color-steel-300)'"
                  :stroke-opacity="k === reading.region.index ? 1 : 0.5"
                  stroke-width="1.5"
                  vector-effect="non-scaling-stroke"
                />
              </svg>
            </div>
            <div
              v-else
              key="photo"
              class="relative"
            >
              <img
                :src="preview"
                alt="Your photo"
                :width="photoSize?.width"
                :height="photoSize?.height"
                class="block h-auto max-h-[44vh] w-full object-contain"
              >
              <svg
                v-if="found && outline"
                class="pointer-events-none absolute inset-0 size-full"
                :viewBox="`0 0 ${found.image.width} ${found.image.height}`"
                preserveAspectRatio="xMidYMid meet"
                aria-hidden="true"
              >
                <path
                  class="shade"
                  :d="outline.shade"
                  fill="var(--color-room-950)"
                  fill-opacity="0.55"
                />
                <path
                  class="lattice"
                  :d="outline.lattice"
                  fill="none"
                  stroke="var(--color-lamp-300)"
                  stroke-opacity="0.55"
                  stroke-width="1"
                  vector-effect="non-scaling-stroke"
                />
                <path
                  class="frame"
                  :d="outline.frame"
                  pathLength="1"
                  fill="none"
                  stroke="var(--color-lamp-400)"
                  stroke-width="2"
                  vector-effect="non-scaling-stroke"
                />
              </svg>
              <span
                v-else
                aria-hidden="true"
                class="sweep pointer-events-none absolute inset-0"
              >
                <span class="block h-px w-full bg-lamp-300 shadow-[0_0_14px_3px_var(--color-lamp-400)]" />
              </span>
            </div>
          </Transition>
        </div>
      </div>
    </PlatePanel>

    <div
      v-if="isProcessing"
      class="mt-3 flex items-baseline gap-2.5 text-[0.625rem] uppercase tracking-[0.16em]"
    >
      <span
        class="size-1.5 shrink-0 translate-y-[-1px] self-center rounded-full bg-lamp-400"
        aria-hidden="true"
      />
      <span
        class="shrink-0 text-steel-200"
        aria-live="polite"
      >{{ status }}</span>
      <span
        v-if="detail"
        class="truncate text-steel-400"
      >{{ detail }}</span>
    </div>
  </div>
</template>

<style scoped>
.frame {
  stroke-dasharray: 1;
  animation: draw 520ms var(--ease-plate) both;
}

.lattice,
.shade {
  animation: appear 360ms var(--ease-plate) 240ms both;
}

.fill-in {
  animation: appear 220ms var(--ease-plate) both;
}

.block-active {
  animation: pulse 1.4s ease-in-out infinite;
}

.plate-swap-enter-active,
.plate-swap-leave-active {
  transition: opacity 180ms var(--ease-plate);
}

.plate-swap-enter-from,
.plate-swap-leave-to {
  opacity: 0;
}

@keyframes draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes appear {
  from {
    opacity: 0;
  }
}

@keyframes pulse {
  50% {
    opacity: 0.4;
  }
}

@media (prefers-reduced-motion: reduce) {
  .frame,
  .lattice,
  .shade,
  .fill-in,
  .block-active {
    animation: none;
  }

  .plate-swap-enter-active,
  .plate-swap-leave-active {
    transition: none;
  }
}
</style>
