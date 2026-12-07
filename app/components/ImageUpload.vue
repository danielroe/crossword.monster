<script setup lang="ts">
import { PhotoIcon } from '@heroicons/vue/24/outline'

const emit = defineEmits<{
  uploaded: [imageData: string]
}>()

const fileInput = useTemplateRef('file')
const isDraggingOver = ref(false)
const imagePreview = ref<string | null>(null)
const isLoading = ref(false)

function handleFileSelect(files: FileList | undefined) {
  if (!files || files.length === 0) return

  const file = files[0]
  if (!file?.type.startsWith('image/')) {
    alert('Please upload an image file')
    return
  }

  isLoading.value = true

  const reader = new FileReader()
  reader.onload = (e) => {
    if (typeof e.target?.result === 'string') {
      imagePreview.value = e.target.result
      emit('uploaded', e.target.result)
    }
    isLoading.value = false
  }
  reader.readAsDataURL(file)

  // Reset file inputs so the same file can be selected again if needed
  if (fileInput.value) fileInput.value.value = ''
}

function handleInputChange(event: Event) {
  handleFileSelect((event.target as HTMLInputElement | null)?.files ?? undefined)
}

function triggerFileInput() {
  fileInput.value?.click()
}

function handleDrop(e: DragEvent) {
  isDraggingOver.value = false
  const files = e.dataTransfer?.files
  handleFileSelect(files)
}

function handlePaste(e: ClipboardEvent) {
  const items = e.clipboardData?.items
  if (!items) return

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (item && item.type.indexOf('image') !== -1) {
      const blob = item.getAsFile()
      if (blob) {
        const files = new DataTransfer()
        files.items.add(blob)
        handleFileSelect(files.files)
        return
      }
    }
  }
}

onMounted(() => {
  document.addEventListener('paste', handlePaste)
})

onUnmounted(() => {
  document.removeEventListener('paste', handlePaste)
})
</script>

<template>
  <div
    class="relative w-full max-w-2xl mx-auto"
    @dragover.prevent="isDraggingOver = true"
    @dragleave="isDraggingOver = false"
    @drop.prevent="handleDrop"
  >
    <div
      v-if="!imagePreview"
      :class="[
        'border-2 border-dashed rounded-lg p-6 sm:p-12 text-center cursor-pointer transition-colors',
        isDraggingOver ? 'border-orange-500 bg-orange-50' : 'border-gray-300 hover:border-gray-400',
      ]"
      @click="triggerFileInput"
    >
      <input
        id="file-input"
        ref="file"
        type="file"
        accept="image/*"
        class="hidden"
        @change="handleInputChange"
      >

      <PhotoIcon class="mx-auto h-12 w-12 text-orange-400" />

      <div class="mt-4 flex flex-col text-sm text-gray-600">
        <label
          class="font-semibold"
          for="file-input"
        >
          Upload a crossword image
        </label>
        <p class="mt-1">
          Drag and drop, take a photo, or paste an image
        </p>
      </div>

      <button
        type="button"
        class="mt-4 inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-orange-500 hover:bg-orange-600 focus:outline-none focus:ring-2 ring-orange-500 focus:ring-offset-2"
      >
        Select image
      </button>

      <p class="mt-2 text-xs text-gray-500">
        PNG, JPG, GIF up to 10MB
      </p>
    </div>

    <div
      v-else
      class="relative"
    >
      <img
        :src="imagePreview"
        alt="Uploaded crossword"
        class="w-full rounded-lg shadow-lg"
      >

      <button
        type="button"
        class="absolute top-2 right-2 bg-white rounded-full p-2 hover:bg-orange-50 transition-colors focus:outline-none focus:ring-2 ring-orange-500"
        @click="imagePreview = null"
      >
        <span class="sr-only">Remove image</span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="h-5 w-5 text-gray-700"
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path
            fill-rule="evenodd"
            d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
            clip-rule="evenodd"
          />
        </svg>
      </button>

      <div
        v-if="isLoading"
        class="absolute inset-0 flex items-center justify-center bg-white bg-opacity-75 rounded-lg"
      >
        <div class="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-orange-500" />
      </div>
    </div>
  </div>
</template>
