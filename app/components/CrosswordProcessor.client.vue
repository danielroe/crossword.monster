<script setup lang="ts">
const props = defineProps<{
  imageData: string
}>()

const emit = defineEmits<{
  processed: [result: ProcessedCrossword]
  error: [message: string]
  processing: [status: boolean]
}>()

interface ProcessedCrossword {
  grid: Grid
  clues: Clue[]
  imageData: string
}

const isProcessing = ref(false)
const progressMessage = ref('')

async function processImage(imageData: string) {
  if (!imageData) return

  isProcessing.value = true
  emit('processing', true)

  try {
    progressMessage.value = 'Loading image...'
    const [{ scanCrossword }, image] = await Promise.all([
      import('~/vision/client'),
      fetch(imageData).then(r => r.blob()),
    ])
    const scan = await scanCrossword(image, (message) => {
      progressMessage.value = message
    })
    if (!scan) {
      throw new Error('Could not find a crossword grid in this image')
    }

    const grid = assignCellNumbers(scan.grid.cells.map((cells, row) => cells.map((cell, col) => ({ row, col, isBlack: cell.isBlack }))))
    const clues = scan.clues
      .filter(clue => clue.verdict !== 'no-slot')
      .map(({ number, direction, text }): Clue => ({ number, direction, text }))

    emit('processed', { grid, clues, imageData })
  }
  catch (error) {
    console.error('Error processing crossword:', error)
    emit('error', (error as Error).message || 'Failed to process crossword image')
  }
  finally {
    isProcessing.value = false
    emit('processing', false)
    progressMessage.value = ''
  }
}

defineExpose({
  processImage,
})

watch(() => props.imageData, (newImageData) => {
  if (newImageData) {
    processImage(newImageData)
  }
}, { immediate: true })
</script>

<template>
  <div
    v-if="isProcessing"
    class="mt-4 p-4 bg-orange-50 rounded-lg"
  >
    <div class="flex items-center">
      <div class="mr-3">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="24"
          height="24"
          class="text-orange-500"
        ><!-- Icon from SVG Spinners by Utkarsh Verma - https://github.com/n3r4zzurr0/svg-spinners/blob/main/LICENSE --><rect
          width="10"
          height="10"
          x="1"
          y="1"
          fill="currentColor"
          rx="1"
        ><animate
          id="svgSpinnersBlocksShuffle20"
          fill="freeze"
          attributeName="x"
          begin="0;svgSpinnersBlocksShuffle27.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle21"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle24.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle22"
          fill="freeze"
          attributeName="x"
          begin="svgSpinnersBlocksShuffle25.end"
          dur="0.2s"
          values="13;1"
        /><animate
          id="svgSpinnersBlocksShuffle23"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle26.end"
          dur="0.2s"
          values="13;1"
        /></rect><rect
          width="10"
          height="10"
          x="1"
          y="13"
          fill="currentColor"
          rx="1"
        ><animate
          id="svgSpinnersBlocksShuffle24"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle20.end"
          dur="0.2s"
          values="13;1"
        /><animate
          id="svgSpinnersBlocksShuffle25"
          fill="freeze"
          attributeName="x"
          begin="svgSpinnersBlocksShuffle21.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle26"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle22.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle27"
          fill="freeze"
          attributeName="x"
          begin="svgSpinnersBlocksShuffle23.end"
          dur="0.2s"
          values="13;1"
        /></rect></svg>
      </div>
      <p class="text-sm text-orange-700">
        {{ progressMessage }}
      </p>
    </div>
  </div>
</template>
