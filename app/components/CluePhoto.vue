<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import type { ClueSource } from '#shared/types/grid'
import { cluePatchTransform, patchCanvasMatrix } from '~/utils/lens-transform'

const props = withDefaults(defineProps<{
  photo: HTMLImageElement
  clue: ClueSource
  label?: string
}>(), {
  label: 'Photographed clue',
})

const canvas = useTemplateRef('canvas')

const canvasStyle = computed(() => ({
  aspectRatio: `${props.clue.aspect}`,
  width: `min(100%, calc(7rem * ${props.clue.aspect}))`,
}))

function draw() {
  const element = canvas.value
  if (!element) return

  const width = element.clientWidth
  const height = element.clientHeight
  if (!width || !height) return

  const transform = cluePatchTransform({
    clue: props.clue,
    width,
    height,
    imageWidth: props.photo.naturalWidth,
    imageHeight: props.photo.naturalHeight,
  })
  if (!transform) return
  const matrix = patchCanvasMatrix(transform)
  if (!matrix) return

  const ratio = Math.min(window.devicePixelRatio || 1, 3)
  const targetWidth = Math.round(width * ratio)
  const targetHeight = Math.round(height * ratio)
  if (element.width !== targetWidth || element.height !== targetHeight) {
    element.width = targetWidth
    element.height = targetHeight
  }

  const context = element.getContext('2d')
  if (!context) return

  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, element.width, element.height)
  context.setTransform(...matrix.map(value => value * ratio) as [number, number, number, number, number, number])
  context.imageSmoothingQuality = 'high'
  context.drawImage(props.photo, 0, 0)
}

watch(() => [props.photo, props.clue], async () => {
  await nextTick()
  draw()
}, { immediate: true })

onMounted(draw)
useResizeObserver(canvas, draw)
</script>

<template>
  <div class="overflow-hidden rounded-xs border border-lamp-500/50 bg-plate-50 p-1">
    <canvas
      ref="canvas"
      class="mx-auto block max-h-28 max-w-full"
      :style="canvasStyle"
      role="img"
      :aria-label="label"
    />
  </div>
</template>
