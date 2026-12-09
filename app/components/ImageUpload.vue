<script setup lang="ts">
import { PhotoIcon } from '@heroicons/vue/24/outline'
import { useDropZone, useEventListener, useFileDialog } from '@vueuse/core'
import { toast } from 'vue-sonner'

const emit = defineEmits<{
  uploaded: [image: Blob]
}>()

const dropZone = useTemplateRef('dropZone')
const hintId = useId()

const { open, onChange } = useFileDialog({ accept: 'image/*', multiple: false, reset: true })
onChange(files => selectImage(files?.[0]))

const { isOverDropZone } = useDropZone(dropZone, {
  multiple: false,
  preventDefaultForUnhandled: true,
  onDrop: files => selectImage(files?.[0]),
})

useEventListener('paste', (event: ClipboardEvent) => {
  const image = Array.from(event.clipboardData?.files ?? []).find(file => file.type.startsWith('image/'))
  if (!image) return
  event.preventDefault()
  selectImage(image)
})

function selectImage(file: File | null | undefined) {
  if (!file) return
  if (!file.type.startsWith('image/')) {
    toast.error('That file isn\'t an image. Choose a photo or a screenshot of a crossword.')
    return
  }
  emit('uploaded', file)
}
</script>

<template>
  <PlatePanel class="plate-in">
    <div
      ref="dropZone"
      class="relative flex flex-col items-center gap-3 px-5 py-9 text-center transition-colors duration-200 sm:px-8 sm:py-11"
      :class="isOverDropZone ? 'bg-lamp-100' : 'bg-transparent'"
    >
      <CrosswordMonster
        :size="58"
        glint
      />
      <p class="mt-1 max-w-[40ch] text-[0.8125rem] leading-relaxed text-ink-700">
        Your photo is read on this device and never uploaded.
      </p>
      <button
        type="button"
        class="pressable mt-1 inline-flex h-11 items-center justify-center gap-2 rounded-sm bg-ink-900 px-5 text-[0.8125rem] font-semibold text-plate-100 hover:bg-ink-800 after:absolute after:inset-0 after:content-['']"
        :aria-describedby="hintId"
        @click="open()"
      >
        <PhotoIcon class="size-4" />
        Choose a photo
      </button>
      <p
        :id="hintId"
        class="text-[0.625rem] uppercase tracking-[0.16em] text-ink-700"
      >
        or drop or paste an image here
      </p>
    </div>
  </PlatePanel>
</template>
