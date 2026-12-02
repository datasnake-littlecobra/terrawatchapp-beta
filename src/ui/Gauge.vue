<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  value: number
  band: 'safe' | 'caution' | 'danger'
  // Diameter in px. Default (220) matches the original full-size hero;
  // SafetyHero's compact card passes a much smaller size and omits the label.
  size?: number
  showLabel?: boolean
}>(), { size: 220, showLabel: true })

const clamped = computed(() => Math.max(0, Math.min(100, Math.round(props.value))))
const dash = computed(() => (clamped.value / 100) * 282.7) // 2πr, r=45
const color = computed(
  () =>
    ({ safe: '#3DDC97', caution: '#F5B74A', danger: '#FF6B6B' })[props.band],
)
const numberSize = computed(() => `${Math.round(props.size * 0.32)}px`)
</script>

<template>
  <div
    class="relative inline-flex items-center justify-center shrink-0"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  >
    <svg :width="size" :height="size" viewBox="0 0 100 100" class="-rotate-90">
      <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="6" />
      <circle
        cx="50"
        cy="50"
        r="45"
        fill="none"
        :stroke="color"
        stroke-width="6"
        stroke-linecap="round"
        :stroke-dasharray="`${dash} 282.7`"
        style="transition: stroke-dasharray 700ms cubic-bezier(0.2, 0.8, 0.2, 1)"
      />
    </svg>
    <div class="absolute inset-0 flex flex-col items-center justify-center">
      <span class="num font-bold leading-none" :style="{ color, fontSize: numberSize }">{{ clamped }}</span>
      <span v-if="showLabel" class="text-ink-muted text-xs tracking-widest uppercase mt-1">safety</span>
    </div>
  </div>
</template>
