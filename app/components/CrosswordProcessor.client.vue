<script setup lang="ts">
import { useObjectUrl } from '@vueuse/core'
import type { Clue, Crossword } from '#shared/types/grid'

const props = defineProps<{
  image: Blob
}>()

const emit = defineEmits<{
  processed: [result: Crossword]
  error: [message: string]
}>()

const preview = useObjectUrl(() => props.image)
const isProcessing = ref(false)
const progressMessage = ref('')

async function processImage(image: Blob, signal: AbortSignal) {
  isProcessing.value = true
  progressMessage.value = 'Loading image…'

  try {
    const { scanCrossword } = await import('~/vision/client')
    const scan = await scanCrossword(image, (message) => {
      progressMessage.value = message
    }, signal)
    if (!scan) {
      throw new Error('Could not find a crossword grid in this image')
    }

    const grid = assignCellNumbers(scan.grid.cells.map((cells, row) => cells.map((cell, col) => ({ row, col, isBlack: cell.isBlack }))))
    const clues = scan.clues
      .filter(clue => clue.verdict !== 'no-slot')
      .map(({ number, direction, text }): Clue => ({ number, direction, text }))

    emit('processed', { grid, clues })
  }
  catch (error) {
    if (signal.aborted) return
    console.error('Error processing crossword:', error)
    emit('error', error instanceof Error ? error.message : 'Failed to process crossword image')
  }
  finally {
    if (!signal.aborted) {
      isProcessing.value = false
      progressMessage.value = ''
    }
  }
}

watch(() => props.image, (image, _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  processImage(image, controller.signal)
}, { immediate: true })
</script>

<template>
  <div class="flex flex-col items-center gap-4">
    <img
      v-if="preview"
      :src="preview"
      alt="Uploaded crossword"
      class="max-h-64 w-auto rounded-lg border border-orange-200 bg-white object-contain shadow-sm"
    >
    <div
      v-if="isProcessing"
      role="status"
      class="w-full rounded-lg bg-orange-100 p-4"
    >
      <div class="flex items-center gap-3">
        <!-- Icon from SVG Spinners by Utkarsh Verma - https://github.com/n3r4zzurr0/svg-spinners/blob/main/LICENSE -->
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="24"
          height="24"
          class="blocks shrink-0 text-orange-600"
          aria-hidden="true"
        >
          <rect
            width="10"
            height="10"
            x="1"
            y="1"
            fill="currentColor"
            rx="1"
          />
          <rect
            width="10"
            height="10"
            x="1"
            y="13"
            fill="currentColor"
            rx="1"
          />
        </svg>
        <p class="text-sm text-orange-800">
          {{ progressMessage }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.blocks rect {
  animation: blocks-a 1.6s ease-in-out infinite;
}

.blocks rect + rect {
  animation-name: blocks-b;
}

@media (prefers-reduced-motion: reduce) {
  .blocks rect {
    animation-duration: 6.4s;
  }
}

@keyframes blocks-a {
  0%, 87.5%, 100% { transform: translate(0, 0); }
  12.5%, 25% { transform: translate(12px, 0); }
  37.5%, 50% { transform: translate(12px, 12px); }
  62.5%, 75% { transform: translate(0, 12px); }
}

@keyframes blocks-b {
  0%, 12.5%, 100% { transform: translate(0, 0); }
  25%, 37.5% { transform: translate(0, -12px); }
  50%, 62.5% { transform: translate(12px, -12px); }
  75%, 87.5% { transform: translate(12px, 0); }
}
</style>
