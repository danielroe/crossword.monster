<script setup lang="ts">
withDefaults(defineProps<{ tone?: 'bright' | 'dark' }>(), { tone: 'bright' })
</script>

<template>
  <div
    class="relative"
    :class="tone === 'bright'
      ? 'bg-plate-100 shadow-[0_0_0_1px_var(--color-room-700),0_0_64px_-20px_rgba(214,231,238,0.6)]'
      : 'bg-room-850 shadow-[inset_0_0_0_1px_var(--color-room-700)]'"
  >
    <span
      aria-hidden="true"
      class="pointer-events-none absolute left-1.5 top-1.5 size-2 border-l border-t border-lamp-500/60"
    />
    <span
      aria-hidden="true"
      class="pointer-events-none absolute right-1.5 top-1.5 size-2 border-r border-t border-lamp-500/60"
    />
    <span
      aria-hidden="true"
      class="pointer-events-none absolute bottom-1.5 left-1.5 size-2 border-b border-l border-lamp-500/60"
    />
    <span
      aria-hidden="true"
      class="pointer-events-none absolute bottom-1.5 right-1.5 size-2 border-b border-r border-lamp-500/60"
    />
    <slot />
  </div>
</template>
