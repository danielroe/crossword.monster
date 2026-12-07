<script setup lang="ts">
import { DocumentDuplicateIcon, ArrowPathIcon, ShareIcon } from '@heroicons/vue/24/outline'
import { toast, Toaster } from 'vue-sonner'
import type { Clue, Grid } from '#shared/types/grid'

interface ProcessedCrossword {
  grid: Grid
  clues: Clue[]
  imageData: string
}

useSeoMeta({
  title: 'crossword.monster | Scan, Solve, Share',
  description: 'Scan, solve, and share crossword puzzles with friends',
  ogImage: 'https://crossword.monster/og.png',
})

const uploadedImageData = ref<string | null>(null)
const processedCrossword = ref<ProcessedCrossword | null>(null)
const processingError = ref<string | null>(null)
const isProcessing = ref(false)
const showShareOptions = ref(false)

// Track puzzle completion
const totalCells = computed<number>(() => {
  return processedCrossword.value?.grid.flat().filter(cell => !cell.isBlack).length || 0
})
const filledCells = computed<number>(() => {
  return processedCrossword.value?.grid.flat().filter(cell => !cell.isBlack && cell.value).length || 0
})

// Computed percentage completion
const completionPercentage = computed(() => {
  if (!totalCells.value) return 0
  return Math.round((filledCells.value / totalCells.value) * 100)
})

function handleImageUpload(imageData: string) {
  uploadedImageData.value = imageData
  processedCrossword.value = null
  processingError.value = null
}

function handleProcessed(result: ProcessedCrossword) {
  processedCrossword.value = result
  processingError.value = null

  // Update URL with the crossword data (without solutions)
  updateUrlWithShareData(result.grid, result.clues)
}

function handleProcessingError(error: string) {
  processingError.value = error
}

function handleProcessingStatus(status: boolean) {
  isProcessing.value = status
}

function resetApp() {
  uploadedImageData.value = null
  processedCrossword.value = null
  processingError.value = null
  // Clear the URL hash when resetting
  if (typeof window !== 'undefined') {
    window.location.hash = ''
  }
}

// Share the current crossword
function shareCrossword() {
  if (!processedCrossword.value) return

  // Update URL with encoded data
  updateUrlWithShareData(
    processedCrossword.value.grid,
    processedCrossword.value.clues,
  )

  // Try to use the Share API if available
  if (navigator.share) {
    try {
      navigator.share({
        title: 'Crossword Puzzle',
        text: 'Check out this crossword I\'m solving on crossword.monster!',
        url: window.location.href,
      })
      return
    }
    catch (err) {
      console.error('Error sharing:', err)
    }
  }
  showShareOptions.value = true
}

const shareLink = computed(() => import.meta.server ? '' : window.location.href)

function copyShareLink() {
  navigator.clipboard.writeText(window.location.href)
    .then(() => {
      toast.success('Share link copied to clipboard!')
    })
    .catch((err) => {
      console.error('Error copying share link:', err)
      toast.error('Failed to copy link')
    })
}

// Update URL with the latest state when grid changes
watch(() => processedCrossword.value?.grid, (grid) => {
  if (grid) {
    try {
      // Update URL with the latest grid structure (not solutions)
      updateUrlWithShareData(grid, processedCrossword.value!.clues)
    }
    catch (e) {
      console.error('Error updating URL:', e)
    }
  }
}, { deep: true })

// Load crossword from URL hash on component mount
onMounted(() => {
  try {
    // Try to load from URL hash
    const sharedData = getShareDataFromUrl()

    if (sharedData) {
      processedCrossword.value = {
        imageData: '',
        ...sharedData,
      }
    }
  }
  catch (e) {
    console.error('Error loading crossword from URL:', e)
  }
})
</script>

<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900">
    <div class="min-h-screen bg-orange-50 flex flex-col">
      <header class="bg-orange-500 text-white shadow">
        <div
          class="max-w-7xl mx-auto py-4 px-4 sm:px-6 lg:px-8 flex justify-between items-center"
        >
          <NuxtLink
            class="flex items-center"
            href="/"
          >
            <div class="w-8 h-8 rounded-full bg-orange-300 flex items-center justify-center mr-2 overflow-hidden border-2 border-white">
              <!-- Icon from Noto Emoji by Google Inc - https://github.com/googlefonts/noto-emoji/blob/main/svg/LICENSE -->
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="currentColor"
                class="text-orange-900 mt-4 w-8 h-8"
                viewBox="0 0 128 128"
              >
                <path d="M30.47 104.24h13.39v13.39H30.47zm53.57 0h13.39v13.39H84.04z" /><path d="M30.48 10.51h13.39V23.9H30.48zm53.56 0h13.39V23.9H84.04z" /><path d="M97.46 64.08V37.3H84.04V23.9H70.65v13.4H57.26V23.9H43.87v13.4H30.48v26.78H17.09v13.39h13.39v13.4h13.39v13.38h13.39V90.87h13.39v13.38h13.39V90.87h13.42v-13.4h13.37V64.08zm-40.21 0H43.86V50.69h13.39zm26.78 0H70.64V50.69h13.39z" /><path d="M110.82 37.29h13.4v26.8h-13.4z" /><path d="M3.7 37.28h13.4v26.8H3.7z" />
              </svg>
            </div>
            <h1 class="text-lg md:text-xl font-semibold">
              crossword.monster
            </h1>
          </NuxtLink>

          <!-- Header buttons when a crossword is loaded -->
          <div
            v-if="processedCrossword"
            class="flex items-center gap-2"
          >
            <button
              class="text-white bg-orange-600 hover:bg-orange-700 px-3 py-1.5 rounded-md text-sm flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-orange-500"
              @click="shareCrossword"
            >
              <ShareIcon class="h-4 w-4" />
              <span class="hidden sm:inline">Share</span>
            </button>
            <button
              class="text-white bg-orange-600 hover:bg-orange-700 px-3 py-1.5 rounded-md text-sm flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-orange-500"
              @click="resetApp"
            >
              <ArrowPathIcon class="h-4 w-4" />
              <span class="hidden sm:inline">New Puzzle</span>
            </button>
          </div>

          <p
            v-else
            class="hidden md:block text-sm text-orange-100"
          >
            scan. solve. share.
          </p>
        </div>
      </header>

      <main class="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 w-full">
        <!-- Step 1: Image Upload -->
        <section
          v-if="!uploadedImageData && !processedCrossword"
          class="pt-8"
        >
          <div class="text-center mb-8">
            <h2 class="text-xl font-semibold text-gray-900">
              Scan a Crossword Puzzle
            </h2>
            <p class="mt-2 text-gray-600">
              Upload or take a photo of a crossword puzzle to get started
            </p>
          </div>

          <ImageUpload @uploaded="handleImageUpload" />

          <div class="mt-8 text-center text-sm text-gray-500">
            <p>Works with newspaper puzzles, printouts, and screen captures</p>
            <p class="mt-2">
              For best results, ensure the crossword grid is clearly visible and well-lit
            </p>
          </div>
        </section>

        <!-- Step 2: Processing -->
        <section v-if="uploadedImageData && !processedCrossword">
          <div class="flex justify-between items-center mb-6">
            <h2 class="text-xl font-semibold text-gray-900">
              Processing Image
            </h2>
            <button
              class="text-sm text-orange-600 hover:text-orange-800 focus:outline-none focus:ring-2 ring-orange-500 rounded-md px-2 py-1"
              @click="resetApp"
            >
              Cancel
            </button>
          </div>

          <CrosswordProcessor
            :image-data="uploadedImageData"
            @processed="handleProcessed"
            @error="handleProcessingError"
            @processing="handleProcessingStatus"
          />

          <div
            v-if="processingError"
            class="mt-4 p-4 bg-red-50 rounded-lg"
          >
            <p class="text-sm text-red-700">
              {{ processingError }}
            </p>
            <button
              class="mt-2 text-sm font-medium text-red-600 hover:text-red-500 focus:outline-none focus:ring-2 focus:ring-red-500 rounded-md px-2 py-1"
              @click="resetApp"
            >
              Try Again
            </button>
          </div>
        </section>

        <!-- Step 3: Display Processed Crossword -->
        <section
          v-if="processedCrossword"
          class="pt-4"
        >
          <div
            v-if="showShareOptions"
            class="mb-4 p-4 bg-orange-100 rounded-lg relative border border-orange-200 shadow-sm"
          >
            <button
              class="absolute right-2 top-2 text-gray-500 hover:text-gray-700 focus:outline-none focus:ring-2 ring-orange-500 rounded-full p-1"
              aria-label="Close share options"
              @click="showShareOptions = false"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="h-5 w-5"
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
            <p class="text-orange-800 font-medium mb-2">
              Share this puzzle:
            </p>
            <div class="flex items-center">
              <input
                id="share-link"
                data-allow-mismatch
                type="text"
                readonly
                :value="shareLink"
                class="flex-1 p-1 border border-gray-300 rounded-l-md"
              >
              <button
                class="bg-orange-500 text-white p-1.5 px-3 rounded-r-md hover:bg-orange-600 focus:outline-none focus:ring-2 ring-orange-500 focus:ring-offset-2 flex items-center gap-1"
                @click="copyShareLink"
              >
                <DocumentDuplicateIcon class="h-4 w-4" />
                <span>Copy</span>
              </button>
            </div>
            <label
              class="mt-2 text-sm text-orange-700"
              for="share-link"
            >
              Anyone with this link can open the puzzle
            </label>
          </div>

          <CrosswordGrid
            :grid="processedCrossword.grid"
            :clues="processedCrossword.clues"
            :completion-percentage="completionPercentage"
          />
        </section>
      </main>

      <footer class="bg-orange-100 py-4 border-t border-orange-200 mt-auto">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <p class="text-center text-xs text-orange-700">
            crossword.monster
            &middot;
            the friendly puzzle scanner
            &middot;
            made with ❤️ by <a
              class="hover:underline"
              href="https://roe.dev"
            >
              daniel roe
            </a>
            &middot;
            <a
              class="hover:underline"
              href="https://github.com/danielroe/crossword.monster"
            >
              source
            </a>
          </p>
        </div>
      </footer>

      <Toaster
        theme="light"
        position="bottom-right"
        :toast-options="{
          style: {
            background: 'rgb(255 247 237)',
            border: '1px solid rgb(251 146 60)',
          },
        }"
      />
    </div>
  </div>
</template>

<style>
html, body {
  margin: 0;
  padding: 0;
  height: 100%;
  font-family: system-ui, sans-serif;
}
</style>
