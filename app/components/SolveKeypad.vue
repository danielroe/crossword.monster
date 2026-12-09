<script setup lang="ts">
import { ArrowsRightLeftIcon, ArrowsUpDownIcon, BackspaceIcon } from '@heroicons/vue/24/outline'

defineProps<{
  direction: 'across' | 'down'
}>()

const emit = defineEmits<{
  letter: [letter: string]
  erase: []
  toggle: []
}>()

const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
</script>

<template>
  <div
    class="keypad grid touch-manipulation select-none gap-x-1 gap-y-1.5"
    role="group"
    aria-label="Keyboard"
    @pointerdown.prevent
    @mousedown.prevent
  >
    <template
      v-for="(row, index) in rows"
      :key="row"
    >
      <button
        v-if="index === 2"
        type="button"
        class="key key-wide text-steel-200"
        :aria-label="`Switch direction, now ${direction}`"
        @click="emit('toggle')"
      >
        <ArrowsRightLeftIcon
          v-if="direction === 'across'"
          class="size-5"
        />
        <ArrowsUpDownIcon
          v-else
          class="size-5"
        />
      </button>
      <button
        v-for="(letter, position) in row"
        :key="letter"
        type="button"
        class="key text-plate-100"
        :class="{ 'key-indent': index === 1 && position === 0 }"
        @click="emit('letter', letter)"
      >
        {{ letter }}
      </button>
      <button
        v-if="index === 2"
        type="button"
        class="key key-wide text-steel-200"
        aria-label="Delete letter"
        @click="emit('erase')"
      >
        <BackspaceIcon class="size-5" />
      </button>
    </template>
  </div>
</template>

<style scoped>
.keypad {
  grid-template-columns: repeat(20, minmax(0, 1fr));
  -webkit-touch-callout: none;
}

.key {
  grid-column: span 2;
  display: flex;
  height: 2.5rem;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--color-room-700);
  border-radius: 0.25rem;
  background: var(--color-room-800);
  font-size: 0.9375rem;
  font-weight: 600;
}

@media (max-height: 40rem) {
  .key {
    height: 2.25rem;
  }
}

.key:active {
  background: var(--color-room-700);
}

.key-indent {
  grid-column: 2 / span 2;
}

.key-wide {
  grid-column: span 3;
}
</style>
