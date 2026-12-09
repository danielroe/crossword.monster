<script setup lang="ts">
import { ArrowsRightLeftIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import type { Clue, ClueSource, Grid, ScanSource } from '#shared/types/grid'
import { isClueUncertain } from '~/utils/clue-check'
import type { Slot } from '~/vision/clues'
import { gridSlots } from '~/vision/clues'

interface UnclaimedEntry {
  id: number
  number: number
  direction: 'across' | 'down'
  text: string
  clueSource?: ClueSource
}

const props = defineProps<{
  grid: Grid
  clues: Clue[]
  unclaimed?: Clue[]
  photoUrl?: string | null
  source?: ScanSource | null
}>()

const emit = defineEmits<{
  save: [clues: Clue[], unclaimed: Clue[], clueSources?: Record<string, ClueSource>]
  cancel: []
}>()

const headingId = useId()
const heading = useTemplateRef('heading')
const slots = computed(() => gridSlots(props.grid))
const slotKey = (slot: Pick<Slot, 'number' | 'direction'>) => `${slot.number}-${slot.direction}`
const directionLabel = (direction: 'across' | 'down') => direction === 'across' ? 'Across' : 'Down'

const slotByKey = computed(() => new Map(slots.value.map(slot => [slotKey(slot), slot])))

const initialSources: Record<string, ClueSource> = props.source?.clues
  ? Object.fromEntries(Object.entries(props.source.clues).map(([key, value]) => [key, value]))
  : {}

const initialDraft: Record<string, string> = {}
const initialUncertain = new Map<string, boolean>()
const initialUnclaimed: UnclaimedEntry[] = []
const seenUnclaimed = new Set<string>()
let nextUnclaimedId = 1

for (const slot of slots.value) {
  initialDraft[slotKey(slot)] = ''
}

function pushInitialUnclaimed(clue: Clue) {
  const key = slotKey(clue)
  const dedupeKey = `${key}:${clue.text}`
  if (seenUnclaimed.has(dedupeKey)) return
  seenUnclaimed.add(dedupeKey)
  initialUnclaimed.push({
    id: nextUnclaimedId++,
    number: clue.number,
    direction: clue.direction,
    text: clue.text,
    clueSource: initialSources[key],
  })
}

for (const clue of props.clues) {
  const key = slotKey(clue)
  if (slotByKey.value.has(key) && !initialDraft[key]) {
    initialDraft[key] = clue.text
    if (clue.uncertain) initialUncertain.set(key, true)
  }
  else {
    pushInitialUnclaimed(clue)
  }
}

for (const clue of props.unclaimed ?? props.source?.unclaimed ?? []) {
  pushInitialUnclaimed(clue)
}

const draftText = ref<Record<string, string>>(initialDraft)
const editedKeys = ref(new Set<string>())
const clueSources = ref<Record<string, ClueSource | undefined>>(initialSources)
const unclaimedDraft = ref<UnclaimedEntry[]>(initialUnclaimed)
const filter = ref<'all' | 'attention'>('all')
const attentionKeys = ref(new Set<string>())
const movingKey = ref<string | null>(null)
const photo = shallowRef<HTMLImageElement | null>(null)

const initialOpenPhotos: Record<string, boolean> = {}
for (const slot of slots.value) {
  const key = slotKey(slot)
  const text = initialDraft[key]?.trim() ?? ''
  if (!text || isClueUncertain(text, slot.length, !!initialUncertain.get(key))) {
    initialOpenPhotos[key] = true
  }
}
const openPhotos = ref<Record<string, boolean>>(initialOpenPhotos)

watch(() => props.photoUrl, (url, _, onCleanup) => {
  photo.value = null
  if (!url) return
  let active = true
  onCleanup(() => {
    active = false
  })
  const image = new Image()
  image.addEventListener('load', () => {
    if (active) photo.value = image
  })
  image.src = url
}, { immediate: true })

function slotState(slot: Slot) {
  const key = slotKey(slot)
  const text = draftText.value[key]?.trim() ?? ''
  const missing = !text
  const uncertain = !!text && isClueUncertain(text, slot.length, !editedKeys.value.has(key) && !!initialUncertain.get(key))
  return { key, text, missing, uncertain, attention: missing || uncertain }
}

const stats = computed(() => {
  let matched = 0
  let missing = 0
  let uncertain = 0
  for (const slot of slots.value) {
    const state = slotState(slot)
    if (state.missing) missing++
    else {
      matched++
      if (state.uncertain) uncertain++
    }
  }
  return { matched, total: slots.value.length, missing, uncertain, attention: missing + uncertain }
})

const summaryText = computed(() => {
  const parts = [`${stats.value.matched} of ${stats.value.total} matched`]
  if (stats.value.missing) parts.push(`${stats.value.missing} missing`)
  if (stats.value.uncertain) parts.push(`${stats.value.uncertain} may be misread`)
  if (unclaimedDraft.value.length) parts.push(`${unclaimedDraft.value.length} unclaimed`)
  return parts.join(' · ')
})

const missingSlots = computed(() => slots.value.filter(slot => !(draftText.value[slotKey(slot)]?.trim())))
const filledSlots = computed(() => slots.value.filter(slot => !!(draftText.value[slotKey(slot)]?.trim())))

function setFilter(next: 'all' | 'attention') {
  if (next === 'attention') {
    attentionKeys.value = new Set(slots.value.filter(slot => slotState(slot).attention).map(slotKey))
  }
  filter.value = next
}

const sections = computed(() => (['across', 'down'] as const).map((direction) => {
  const list = slots.value.filter((slot) => {
    if (slot.direction !== direction) return false
    return filter.value === 'all' || attentionKeys.value.has(slotKey(slot)) || slotState(slot).attention
  })
  return { direction, title: directionLabel(direction), slots: list }
}))

const hasVisibleSlots = computed(() => sections.value.some(section => section.slots.length > 0))

function updateText(key: string, value: string) {
  draftText.value[key] = value
  editedKeys.value.add(key)
}

function togglePhoto(key: string) {
  openPhotos.value[key] = !openPhotos.value[key]
}

function assignUnclaimed(entryId: number, targetKey: string) {
  if (!targetKey) return
  const index = unclaimedDraft.value.findIndex(entry => entry.id === entryId)
  if (index === -1) return
  const [entry] = unclaimedDraft.value.splice(index, 1)
  if (!entry) return

  const previousText = draftText.value[targetKey]?.trim()
  const previousSource = clueSources.value[targetKey]
  const targetSlot = slotByKey.value.get(targetKey)

  draftText.value[targetKey] = entry.text
  editedKeys.value.add(targetKey)
  if (entry.clueSource) clueSources.value[targetKey] = entry.clueSource

  if (previousText && targetSlot) {
    unclaimedDraft.value.push({
      id: nextUnclaimedId++,
      number: targetSlot.number,
      direction: targetSlot.direction,
      text: previousText,
      clueSource: previousSource,
    })
  }
}

function discardUnclaimed(entryId: number) {
  unclaimedDraft.value = unclaimedDraft.value.filter(entry => entry.id !== entryId)
}

function moveSlot(fromKey: string, target: string) {
  movingKey.value = null
  if (!target || target === fromKey) return

  const fromText = draftText.value[fromKey]?.trim() ?? ''
  if (!fromText) return
  const fromSource = clueSources.value[fromKey]
  const fromSlot = slotByKey.value.get(fromKey)

  if (target === '__unclaimed__') {
    draftText.value[fromKey] = ''
    editedKeys.value.add(fromKey)
    if (fromSlot) {
      unclaimedDraft.value.push({
        id: nextUnclaimedId++,
        number: fromSlot.number,
        direction: fromSlot.direction,
        text: fromText,
        clueSource: fromSource,
      })
    }
    return
  }

  const targetText = draftText.value[target] ?? ''
  const targetSource = clueSources.value[target]

  draftText.value[target] = fromText
  draftText.value[fromKey] = targetText
  editedKeys.value.add(fromKey)
  editedKeys.value.add(target)

  clueSources.value[target] = fromSource
  clueSources.value[fromKey] = targetSource
}

function handleEnter(event: KeyboardEvent) {
  event.preventDefault()
  const inputs = [...document.querySelectorAll<HTMLTextAreaElement>('.clue-editor-input')]
  const index = inputs.indexOf(event.target as HTMLTextAreaElement)
  if (index >= 0) inputs[index + 1]?.focus()
}

function save() {
  const nextClues: Clue[] = []
  for (const slot of slots.value) {
    const key = slotKey(slot)
    const text = (draftText.value[key] ?? '').replace(/\s+/g, ' ').trim()
    if (!text) continue
    const uncertain = isClueUncertain(text, slot.length, !editedKeys.value.has(key) && !!initialUncertain.get(key))
    nextClues.push({
      number: slot.number,
      direction: slot.direction,
      text,
      ...(uncertain ? { uncertain: true } : {}),
    })
  }
  nextClues.sort((a, b) => a.direction.localeCompare(b.direction) || a.number - b.number)

  const nextUnclaimed: Clue[] = unclaimedDraft.value.map(({ number, direction, text }) => ({
    number,
    direction,
    text: text.replace(/\s+/g, ' ').trim(),
  })).filter(clue => clue.text)

  let nextSources: Record<string, ClueSource> | undefined
  if (props.source) {
    const claimedKeys = new Set(nextClues.map(slotKey))
    const merged: Record<string, ClueSource> = {}
    for (const [key, value] of Object.entries(clueSources.value)) {
      if (value) merged[key] = value
    }
    for (const entry of unclaimedDraft.value) {
      const key = slotKey(entry)
      if (entry.clueSource && !claimedKeys.has(key)) merged[key] = entry.clueSource
    }
    nextSources = Object.keys(merged).length ? merged : undefined
  }

  emit('save', nextClues, nextUnclaimed, nextSources)
}

onMounted(() => heading.value?.focus({ preventScroll: true }))
</script>

<template>
  <section
    class="mx-auto max-w-[60rem]"
    :aria-labelledby="headingId"
  >
    <div class="flex flex-wrap items-start justify-between gap-3 border-b border-room-700 pb-3">
      <div>
        <h2
          :id="headingId"
          ref="heading"
          tabindex="-1"
          class="font-serif text-[1.25rem] leading-tight text-plate-100 focus:outline-none"
        >
          Fix clues
        </h2>
        <p class="mt-1 text-[0.75rem] leading-relaxed text-steel-300">
          Edit misread text, fill in missing entries, or move clues to the right slot.
        </p>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <button
          type="button"
          class="pressable h-9 rounded-sm px-3 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-300 hover:bg-room-800 hover:text-steel-200"
          @click="emit('cancel')"
        >
          Cancel
        </button>
        <button
          type="button"
          class="pressable h-9 rounded-sm bg-lamp-400 px-3 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-ink-900 hover:bg-lamp-300"
          @click="save"
        >
          Done
        </button>
      </div>
    </div>

    <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p
        class="tabular text-[0.5625rem] uppercase tracking-[0.16em] text-steel-300"
        aria-live="polite"
      >
        {{ summaryText }}
      </p>

      <div
        v-if="stats.attention > 0 || filter === 'attention'"
        class="flex rounded-sm border border-room-700 bg-room-850 p-0.5 text-[0.5625rem] font-semibold uppercase tracking-[0.14em]"
      >
        <button
          type="button"
          class="rounded-xs px-2 py-1"
          :class="filter === 'all' ? 'bg-room-700 text-plate-100' : 'text-steel-400 hover:text-steel-200'"
          :aria-pressed="filter === 'all'"
          @click="setFilter('all')"
        >
          All
        </button>
        <button
          type="button"
          class="rounded-xs px-2 py-1"
          :class="filter === 'attention' ? 'bg-room-700 text-lamp-300' : 'text-steel-400 hover:text-steel-200'"
          :aria-pressed="filter === 'attention'"
          @click="setFilter('attention')"
        >
          Needs attention ({{ stats.attention }})
        </button>
      </div>
    </div>

    <section
      v-if="unclaimedDraft.length"
      class="mt-4 border border-lamp-500/40 bg-room-850 p-3.5"
      aria-label="Unclaimed clues"
    >
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-lamp-400">
          Unclaimed clues
        </h3>
        <span class="tabular text-[0.5625rem] uppercase tracking-[0.16em] text-steel-400">
          {{ unclaimedDraft.length }}
        </span>
      </div>
      <p class="mt-1 text-[0.75rem] leading-relaxed text-steel-300">
        These didn't match a slot on the grid. Assign one to its slot or discard it.
      </p>

      <ul class="mt-3 divide-y divide-room-800 border-t border-room-800">
        <li
          v-for="entry in unclaimedDraft"
          :key="entry.id"
          class="py-3 first:pt-2.5 last:pb-0"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <span class="tabular text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-lamp-400">
                {{ entry.number }} {{ directionLabel(entry.direction) }}
              </span>
              <p class="mt-0.5 font-serif text-[0.9375rem] leading-snug text-plate-100">
                {{ entry.text }}
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-1.5">
              <select
                class="h-8 rounded-sm border border-room-700 bg-room-900 px-2 text-[0.6875rem] text-steel-200 focus-visible:outline-2 focus-visible:outline-lamp-400"
                :aria-label="`Assign ${entry.number} ${directionLabel(entry.direction)} to slot`"
                value=""
                @change="assignUnclaimed(entry.id, ($event.target as HTMLSelectElement).value)"
              >
                <option value="">
                  Assign to slot…
                </option>
                <optgroup
                  v-if="missingSlots.length"
                  label="Missing clues"
                >
                  <option
                    v-for="slot in missingSlots"
                    :key="`m-${slotKey(slot)}`"
                    :value="slotKey(slot)"
                  >
                    {{ slot.number }} {{ directionLabel(slot.direction) }} ({{ slot.length }})
                  </option>
                </optgroup>
                <optgroup
                  v-if="filledSlots.length"
                  label="Replace existing"
                >
                  <option
                    v-for="slot in filledSlots"
                    :key="`f-${slotKey(slot)}`"
                    :value="slotKey(slot)"
                  >
                    {{ slot.number }} {{ directionLabel(slot.direction) }} ({{ slot.length }})
                  </option>
                </optgroup>
              </select>

              <button
                type="button"
                class="pressable flex size-8 items-center justify-center rounded-sm text-steel-400 hover:bg-room-800 hover:text-plate-100"
                :aria-label="`Discard ${entry.number} ${directionLabel(entry.direction)}`"
                @click="discardUnclaimed(entry.id)"
              >
                <XMarkIcon
                  class="size-4"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <CluePhoto
            v-if="photo && entry.clueSource"
            class="mt-2 max-w-md"
            :photo="photo"
            :clue="entry.clueSource"
            :label="`Photographed clue ${entry.number} ${directionLabel(entry.direction)}`"
          />
        </li>
      </ul>
    </section>

    <div
      v-if="filter === 'attention' && !hasVisibleSlots"
      class="mt-4 border border-room-700 bg-room-850 p-4 text-center"
    >
      <p class="text-[0.8125rem] text-steel-200">
        Every grid slot has a matching clue.
      </p>
      <button
        type="button"
        class="pressable mt-2 rounded-sm px-2.5 py-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-lamp-400 hover:bg-room-800"
        @click="setFilter('all')"
      >
        Show all clues
      </button>
    </div>

    <div
      v-else
      class="mt-4 grid gap-6 lg:grid-cols-2"
    >
      <section
        v-for="section in sections"
        :key="section.direction"
        class="border border-room-700 bg-room-850 p-3.5"
      >
        <h3 class="border-b border-room-700 pb-2 text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-steel-300">
          {{ section.title }}
        </h3>

        <p
          v-if="!section.slots.length"
          class="py-3 text-[0.75rem] text-steel-400"
        >
          No {{ section.direction }} clues need attention.
        </p>

        <ol
          v-else
          class="divide-y divide-room-800"
        >
          <li
            v-for="slot in section.slots"
            :key="slotKey(slot)"
            class="py-2.5 last:pb-0"
          >
            <div class="flex items-center gap-2">
              <label
                :for="`clue-edit-${slotKey(slot)}`"
                class="tabular text-[0.75rem] font-semibold text-lamp-400"
              >{{ slot.number }}</label>
              <span class="tabular text-[0.5625rem] uppercase tracking-[0.14em] text-steel-400">
                {{ slot.length }} {{ slot.length === 1 ? 'letter' : 'letters' }}
              </span>
              <span
                v-if="slotState(slot).missing"
                class="text-[0.5625rem] uppercase tracking-[0.14em] text-lamp-300"
              >
                missing
              </span>
              <span
                v-else-if="slotState(slot).uncertain"
                class="flex items-center gap-1 text-[0.5625rem] uppercase tracking-[0.14em] text-steel-300"
              >
                <span
                  class="size-1.5 rounded-full bg-reticle-500"
                  aria-hidden="true"
                />
                may be misread
              </span>

              <div class="ml-auto flex items-center gap-1">
                <button
                  v-if="photo && clueSources[slotKey(slot)]"
                  type="button"
                  class="pressable flex size-7 items-center justify-center rounded-sm hover:bg-room-800"
                  :class="openPhotos[slotKey(slot)] ? 'bg-room-800 text-lamp-300' : 'text-steel-400 hover:text-steel-200'"
                  :aria-label="`Compare ${slot.number} ${section.title} with photo`"
                  :aria-pressed="!!openPhotos[slotKey(slot)]"
                  @click="togglePhoto(slotKey(slot))"
                >
                  <MagnifyingGlassIcon
                    class="size-3.5"
                    aria-hidden="true"
                  />
                </button>
                <button
                  v-if="slotState(slot).text"
                  type="button"
                  class="pressable flex size-7 items-center justify-center rounded-sm hover:bg-room-800"
                  :class="movingKey === slotKey(slot) ? 'bg-room-800 text-lamp-300' : 'text-steel-400 hover:text-steel-200'"
                  :aria-label="`Move ${slot.number} ${section.title} to another slot`"
                  :aria-pressed="movingKey === slotKey(slot)"
                  @click="movingKey = movingKey === slotKey(slot) ? null : slotKey(slot)"
                >
                  <ArrowsRightLeftIcon
                    class="size-3.5"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>

            <div
              v-if="movingKey === slotKey(slot)"
              class="mt-1.5 flex items-center gap-2"
            >
              <select
                class="h-8 flex-1 rounded-sm border border-room-700 bg-room-900 px-2 text-[0.6875rem] text-steel-200 focus-visible:outline-2 focus-visible:outline-lamp-400"
                :aria-label="`Target slot for ${slot.number} ${section.title}`"
                value=""
                @change="moveSlot(slotKey(slot), ($event.target as HTMLSelectElement).value)"
              >
                <option value="">
                  Move or swap with…
                </option>
                <option value="__unclaimed__">
                  Move to unclaimed clues
                </option>
                <optgroup
                  v-if="missingSlots.length"
                  label="Missing clues"
                >
                  <option
                    v-for="target in missingSlots"
                    :key="`mv-m-${slotKey(target)}`"
                    :value="slotKey(target)"
                  >
                    {{ target.number }} {{ directionLabel(target.direction) }} ({{ target.length }})
                  </option>
                </optgroup>
                <optgroup label="Swap with slot">
                  <option
                    v-for="target in filledSlots.filter(t => slotKey(t) !== slotKey(slot))"
                    :key="`mv-f-${slotKey(target)}`"
                    :value="slotKey(target)"
                  >
                    {{ target.number }} {{ directionLabel(target.direction) }} ({{ target.length }})
                  </option>
                </optgroup>
              </select>
            </div>

            <textarea
              :id="`clue-edit-${slotKey(slot)}`"
              rows="2"
              :value="draftText[slotKey(slot)]"
              :placeholder="`Add clue (${slot.length} ${slot.length === 1 ? 'letter' : 'letters'})`"
              class="clue-editor-input mt-1.5 block w-full resize-y rounded-sm border bg-room-900 px-2.5 py-1.5 font-serif text-base leading-snug text-plate-100 placeholder:font-sans placeholder:text-[0.75rem] placeholder:text-steel-500 sm:text-[0.875rem]"
              :class="slotState(slot).uncertain ? 'border-reticle-500/70' : 'border-room-700'"
              @input="updateText(slotKey(slot), ($event.target as HTMLTextAreaElement).value)"
              @keydown.enter="handleEnter"
            />

            <CluePhoto
              v-if="photo && clueSources[slotKey(slot)] && openPhotos[slotKey(slot)]"
              class="mt-1.5"
              :photo="photo"
              :clue="clueSources[slotKey(slot)]!"
              :label="`Photographed clue ${slot.number} ${section.title}`"
            />
          </li>
        </ol>
      </section>
    </div>

    <div class="mt-4 flex justify-end gap-2">
      <button
        type="button"
        class="pressable h-9 rounded-sm px-3 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-steel-300 hover:bg-room-800 hover:text-steel-200"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button
        type="button"
        class="pressable h-9 rounded-sm bg-lamp-400 px-3 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-ink-900 hover:bg-lamp-300"
        @click="save"
      >
        Done
      </button>
    </div>
  </section>
</template>
