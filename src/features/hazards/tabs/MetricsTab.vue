<script setup lang="ts">
// Metrics — the analyst view: range controls driving the trend, severity
// mix, magnitude distribution and regional breakdown. Every chart keeps
// its literal SQL panel; the methodology explainer lives here.
import { ref, watchEffect } from 'vue'
import MetricInfoPanel from '@/ui/MetricInfoPanel.vue'
import HazardLivePanel from '../shared/HazardLivePanel.vue'
import { useHub } from '../hubContext'

const hub = useHub()
const h = hub.hazard

const DAY_OPTIONS = [7, 30] as const
const MONTH_OPTIONS = [12, 24] as const
const days = ref<number>(30)
const months = ref<number>(h.months)

watchEffect(() => {
  hub.setTabContext('metrics', {
    selectedDays: days.value,
    selectedMonths: months.value,
    charts: [
      `monthly counts, last ${months.value} months${h.slug === 'earthquake' ? ' (older months backfilled from the USGS catalog)' : ''}`,
      `daily counts and severity mix, last ${days.value} days`,
      h.showMagnitude ? `magnitude distribution, last ${Math.min(days.value, 30)} days` : null,
      `${h.regionLabel.toLowerCase()}, last ${Math.min(days.value, h.regionWindowDays)} days`,
    ].filter(Boolean),
  })
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div class="flex items-center gap-2">
        <span class="text-ink-muted text-xs uppercase tracking-widest">Days</span>
        <div class="inline-flex rounded-lg border border-white/10 overflow-hidden" role="group" aria-label="Day window">
          <button
            v-for="d in DAY_OPTIONS" :key="d" type="button"
            class="px-3 h-8 text-xs font-medium transition-colors"
            :class="days === d ? 'bg-accent/15 text-accent' : 'text-ink-muted hover:text-ink-primary'"
            :aria-pressed="days === d"
            @click="days = d"
          >{{ d }}d</button>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <span class="text-ink-muted text-xs uppercase tracking-widest">Months</span>
        <div class="inline-flex rounded-lg border border-white/10 overflow-hidden" role="group" aria-label="Month window">
          <button
            v-for="m in MONTH_OPTIONS" :key="m" type="button"
            class="px-3 h-8 text-xs font-medium transition-colors"
            :class="months === m ? 'bg-accent/15 text-accent' : 'text-ink-muted hover:text-ink-primary'"
            :aria-pressed="months === m"
            @click="months = m"
          >{{ m }}m</button>
        </div>
      </div>
    </div>

    <HazardLivePanel
      :key="`metrics-${hub.refreshToken.value}`"
      :hazard="h"
      :sections="['monthly', 'severity', 'daily', 'magnitude', 'regions']"
      :kpis="hub.kpis.value"
      :days="days"
      :months="months"
    />

    <MetricInfoPanel :id="h.explainerId" />
  </div>
</template>
