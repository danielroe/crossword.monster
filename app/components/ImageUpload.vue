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
    toast.error('That file is not an image. Choose a photo or screenshot of a crossword.')
    return
  }
  emit('uploaded', file)
}
</script>

<template>
  <div
    ref="dropZone"
    class="relative mx-auto w-full max-w-2xl rounded-lg border-2 border-dashed p-6 text-center transition-colors sm:p-12"
    :class="isOverDropZone ? 'border-orange-600 bg-orange-100' : 'border-gray-300 hover:border-gray-400'"
  >
    <PhotoIcon class="mx-auto size-12 text-orange-600" />

    <p class="mt-4 text-sm font-semibold text-gray-700">
      Upload a crossword image
    </p>
    <p
      :id="hintId"
      class="mt-1 text-sm text-gray-600"
    >
      Drag and drop, take a photo, or paste an image
    </p>

    <button
      type="button"
      class="mt-4 inline-flex items-center rounded-md bg-orange-700 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-orange-800 after:absolute after:inset-0 after:rounded-lg after:content-['']"
      :aria-describedby="hintId"
      @click="open()"
    >
      Select image
    </button>

    <p class="mt-2 text-xs text-gray-600">
      PNG, JPG, WebP or any other image format
    </p>
  </div>
</template>
