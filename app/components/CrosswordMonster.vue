<script setup lang="ts">
import { useEventListener, usePreferredReducedMotion } from '@vueuse/core'
import mark from '~/assets/crossword-monster.svg'

const { size = 22, glint = false } = defineProps<{
  size?: number
  /** Adds a highlight to each eye that follows the pointer. */
  glint?: boolean
}>()

const eyes = { y: 12.2, x: [9, 15], radius: 2.2 }
const spark = 0.65
const reach = eyes.radius - spark - 0.35
const rest = { x: -0.7, y: -0.7 }

const root = useTemplateRef('root')
const motion = usePreferredReducedMotion()
const offset = ref(rest)

function look(event: PointerEvent | DragEvent) {
  if (!root.value || motion.value === 'reduce') return
  const box = root.value.getBoundingClientRect()
  const dx = event.clientX - (box.left + box.width / 2)
  const dy = event.clientY - (box.top + box.height * eyes.y / 24)
  const distance = Math.hypot(dx, dy)
  if (!distance) return
  const travel = reach * Math.min(distance / 160, 1)
  offset.value = { x: dx / distance * travel, y: dy / distance * travel }
}

if (glint) useEventListener(['pointermove', 'dragover'], look, { passive: true })

const percent = (units: number) => `${units / 24 * 100}%`
</script>

<template>
  <span
    v-if="glint"
    ref="root"
    class="relative inline-block shrink-0 select-none"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <img
      :src="mark"
      :width="size"
      :height="size"
      alt=""
      draggable="false"
      class="block"
    >
    <span
      v-for="x in eyes.x"
      :key="x"
      class="glint absolute rounded-full bg-plate-50"
      aria-hidden="true"
      :style="{
        left: percent(x - spark),
        top: percent(eyes.y - spark),
        width: percent(spark * 2),
        height: percent(spark * 2),
        transform: `translate(${offset.x / (spark * 2) * 100}%, ${offset.y / (spark * 2) * 100}%)`,
      }"
    />
  </span>
  <img
    v-else
    :src="mark"
    :width="size"
    :height="size"
    alt=""
    draggable="false"
    class="shrink-0 select-none"
  >
</template>

<style scoped>
.glint {
  transition: transform 140ms var(--ease-plate);
}

@media (prefers-reduced-motion: reduce) {
  .glint {
    transition: none;
  }
}
</style>
