<script setup lang="ts">
import { DocumentDuplicateIcon, ArrowPathIcon, ShareIcon } from '@heroicons/vue/24/outline'
import { useClipboard } from '@vueuse/core'
import { toast, Toaster } from 'vue-sonner'
import type { Crossword } from '#shared/types/grid'

const route = useRoute()

const uploadedImage = shallowRef<Blob | null>(null)
const crossword = ref<Crossword | null>(null)
const processingError = ref<string | null>(null)
const shareLink = ref('')

const step = computed(() => crossword.value ? 'solve' : uploadedImage.value ? 'process' : 'upload')
const crosswordKey = computed(() => crossword.value ? encodeCrosswordData(crossword.value.grid, crossword.value.clues) : '')

const heading = useTemplateRef('heading')
const shareDialog = useTemplateRef('shareDialog')
const shareTitleId = useId()
const shareHintId = useId()

const { copy } = useClipboard({ legacy: true })

useSeoMeta({
  title: () => ({
    upload: 'crossword.monster | Scan, Solve, Share',
    process: 'Processing image | crossword.monster',
    solve: 'Solve the puzzle | crossword.monster',
  })[step.value],
  description: 'Scan, solve, and share crossword puzzles with friends',
  ogTitle: 'crossword.monster | Scan, Solve, Share',
  ogDescription: 'Scan, solve, and share crossword puzzles with friends',
  ogImage: 'https://crossword.monster/og.png',
  ogImageWidth: 1200,
  ogImageHeight: 600,
  ogImageAlt: 'crossword.monster: Scan, Solve, Share',
})

async function focusHeading() {
  await nextTick()
  heading.value?.focus()
}

function handleImageUpload(image: Blob) {
  uploadedImage.value = image
  crossword.value = null
  processingError.value = null
  focusHeading()
}

function handleProcessed(result: Crossword) {
  crossword.value = result
  processingError.value = null
  updateUrlWithShareData(result.grid, result.clues)
  focusHeading()
}

function handleProcessingError(error: string) {
  processingError.value = error
}

function clearState() {
  uploadedImage.value = null
  crossword.value = null
  processingError.value = null
}

function resetApp() {
  const hadContent = step.value !== 'upload'
  clearState()
  if (route.hash) navigateTo({ hash: '' })
  if (hadContent) focusHeading()
}

function loadFromHash(hash: string) {
  const shared = getShareDataFromUrl(hash)
  if (!shared) return
  uploadedImage.value = null
  processingError.value = null
  crossword.value = shared
}

watch(() => route.hash, (hash) => {
  if (!hash) {
    if (crossword.value) clearState()
    return
  }
  if (hash !== `#${crosswordKey.value}`) loadFromHash(hash)
})

onMounted(() => loadFromHash(route.hash))

async function shareCrossword() {
  if (!crossword.value) return

  updateUrlWithShareData(crossword.value.grid, crossword.value.clues)
  shareLink.value = window.location.href

  const data: ShareData = {
    title: 'Crossword puzzle',
    text: 'Check out this crossword I\'m solving on crossword.monster!',
    url: shareLink.value,
  }
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data)
      return
    }
    catch (error) {
      if ((error as Error).name === 'AbortError') return
      console.error('Error sharing:', error)
    }
  }

  await nextTick()
  shareDialog.value?.showModal()
}

async function copyShareLink() {
  try {
    await copy(shareLink.value)
    toast.success('Share link copied to clipboard')
  }
  catch (error) {
    console.error('Error copying share link:', error)
    toast.error('Could not copy the link. Select it and copy it manually.')
  }
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-orange-50">
    <header class="bg-orange-700 text-white shadow">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6 lg:px-8">
        <NuxtLink
          class="flex items-center gap-2 rounded-md focus-visible:outline-white"
          to="/"
          @click="resetApp"
        >
          <span class="flex size-8 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-orange-300">
            <!-- Icon from Noto Emoji by Google Inc - https://github.com/googlefonts/noto-emoji/blob/main/svg/LICENSE -->
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="currentColor"
              class="mt-4 size-8 text-orange-900"
              viewBox="0 0 128 128"
              aria-hidden="true"
            >
              <path d="M30.47 104.24h13.39v13.39H30.47zm53.57 0h13.39v13.39H84.04z" /><path d="M30.48 10.51h13.39V23.9H30.48zm53.56 0h13.39V23.9H84.04z" /><path d="M97.46 64.08V37.3H84.04V23.9H70.65v13.4H57.26V23.9H43.87v13.4H30.48v26.78H17.09v13.39h13.39v13.4h13.39v13.38h13.39V90.87h13.39v13.38h13.39V90.87h13.42v-13.4h13.37V64.08zm-40.21 0H43.86V50.69h13.39zm26.78 0H70.64V50.69h13.39z" /><path d="M110.82 37.29h13.4v26.8h-13.4z" /><path d="M3.7 37.28h13.4v26.8H3.7z" />
            </svg>
          </span>
          <span class="text-lg font-semibold md:text-xl">crossword.monster</span>
        </NuxtLink>

        <div
          v-if="crossword"
          class="flex items-center gap-2"
        >
          <button
            type="button"
            class="pressable flex items-center gap-1.5 rounded-md bg-orange-800 px-3 py-1.5 text-sm text-white hover:bg-orange-900 focus-visible:outline-white"
            @click="shareCrossword"
          >
            <ShareIcon class="size-4" />
            <span class="sr-only sm:not-sr-only">Share</span>
          </button>
          <button
            type="button"
            class="pressable flex items-center gap-1.5 rounded-md bg-orange-800 px-3 py-1.5 text-sm text-white hover:bg-orange-900 focus-visible:outline-white"
            @click="resetApp"
          >
            <ArrowPathIcon class="size-4" />
            <span class="sr-only sm:not-sr-only">New puzzle</span>
          </button>
        </div>

        <p
          v-else
          class="hidden text-sm text-orange-50 md:block"
        >
          scan. solve. share.
        </p>
      </div>
    </header>

    <main class="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <section
        v-if="step === 'upload'"
        class="pt-8"
      >
        <div class="mb-8 text-center">
          <h1
            ref="heading"
            tabindex="-1"
            class="text-xl font-semibold text-balance text-gray-900 focus:outline-none"
          >
            Scan a crossword puzzle
          </h1>
          <p class="mt-2 text-pretty text-gray-600">
            Upload or take a photo of a crossword puzzle to get started
          </p>
        </div>

        <ImageUpload @uploaded="handleImageUpload" />

        <div class="mt-8 text-center text-sm text-pretty text-gray-600">
          <p>Works with newspaper puzzles, printouts, and screen captures</p>
          <p class="mt-2">
            For best results, make sure the crossword grid is clearly visible and well lit
          </p>
        </div>
      </section>

      <section
        v-else-if="step === 'process' && uploadedImage"
        class="mx-auto max-w-2xl"
      >
        <div class="mb-6 flex items-center justify-between">
          <h1
            ref="heading"
            tabindex="-1"
            class="text-xl font-semibold text-gray-900 focus:outline-none"
          >
            Processing image
          </h1>
          <button
            type="button"
            class="pressable rounded-md px-2 py-1 text-sm text-orange-800 hover:bg-orange-100"
            @click="resetApp"
          >
            Cancel
          </button>
        </div>

        <CrosswordProcessor
          :image="uploadedImage"
          @processed="handleProcessed"
          @error="handleProcessingError"
        />

        <div
          v-if="processingError"
          role="alert"
          class="mt-4 rounded-lg bg-red-50 p-4"
        >
          <p class="text-sm text-red-700">
            {{ processingError }}
          </p>
          <button
            type="button"
            class="pressable mt-2 rounded-md px-2 py-1 text-sm font-medium text-red-700 hover:bg-red-100"
            @click="resetApp"
          >
            Try again
          </button>
        </div>
      </section>

      <section
        v-else-if="crossword"
        class="pt-4"
      >
        <h1
          ref="heading"
          tabindex="-1"
          class="sr-only"
        >
          Solve the puzzle
        </h1>

        <CrosswordGrid
          :key="crosswordKey"
          :grid="crossword.grid"
          :clues="crossword.clues"
        />

        <dialog
          ref="shareDialog"
          closedby="any"
          :aria-labelledby="shareTitleId"
          class="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-white p-6 shadow-xl"
        >
          <h2
            :id="shareTitleId"
            class="text-lg font-semibold text-gray-900"
          >
            Share this puzzle
          </h2>
          <p
            :id="shareHintId"
            class="mt-1 text-sm text-gray-700"
          >
            Anyone with this link can open the puzzle. Your answers stay on this device.
          </p>
          <label
            for="share-link"
            class="mt-4 block text-sm font-medium text-gray-900"
          >
            Link
          </label>
          <div class="mt-1 flex">
            <input
              id="share-link"
              type="text"
              readonly
              autofocus
              :value="shareLink"
              :aria-describedby="shareHintId"
              class="min-w-0 flex-1 rounded-l-md border border-gray-400 px-2 py-1.5 text-base text-gray-900 sm:text-sm"
              @focus="($event.target as HTMLInputElement).select()"
            >
            <button
              type="button"
              class="pressable flex items-center gap-1 rounded-r-md bg-orange-700 px-3 py-1.5 text-sm text-white hover:bg-orange-800"
              @click="copyShareLink"
            >
              <DocumentDuplicateIcon class="size-4" />
              Copy
            </button>
          </div>
          <form
            method="dialog"
            class="mt-6 flex justify-end"
          >
            <button class="pressable rounded-md px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100">
              Done
            </button>
          </form>
        </dialog>
      </section>
    </main>

    <footer class="mt-auto border-t border-orange-200 bg-orange-100 py-4">
      <p class="mx-auto max-w-7xl px-4 text-center text-xs text-orange-800 sm:px-6 lg:px-8">
        crossword.monster
        &middot;
        the friendly puzzle scanner
        &middot;
        made with <span
          role="img"
          aria-label="love"
        >❤️</span> by <a
          class="underline underline-offset-2 hover:no-underline"
          href="https://roe.dev"
        >daniel roe</a>
        &middot;
        <a
          class="underline underline-offset-2 hover:no-underline"
          href="https://github.com/danielroe/crossword.monster"
        >source</a>
      </p>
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
</template>
