<script setup lang="ts">
// Bar chart for event counts (per day / per month). Category x-axis so a
// single month renders as one labelled bar rather than an hourly time axis,
// whole-number tooltips, no zoom. Bars can be split into a "danger" stack
// and marked `muted` (e.g. months backfilled from an external catalog).
import { computed } from 'vue'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import VChart from 'vue-echarts'

use([CanvasRenderer, BarChart, GridComponent, TooltipComponent])

export interface CountBar {
  label: string        // x-axis label, e.g. 'Dec 3' or 'Nov 2026'
  value: number        // total
  danger?: number      // subset of value shown in the danger color
  muted?: boolean      // render dimmer (e.g. backfilled, not live-counted)
  note?: string        // extra tooltip line
}

const props = withDefaults(defineProps<{
  bars: CountBar[]
  unit?: string
  loading?: boolean
  height?: string
  emptyText?: string
}>(), {
  unit: 'events',
  height: 'h-64',
  emptyText: 'No data in this window yet',
})

const hasDanger = computed(() => props.bars.some((b) => (b.danger ?? 0) > 0))

const option = computed(() => ({
  backgroundColor: 'transparent',
  grid: { left: 44, right: 12, top: 16, bottom: 36 },
  tooltip: {
    trigger: 'axis',
    axisPointer: { type: 'shadow' },
    backgroundColor: '#1A2540',
    borderColor: 'rgba(255,255,255,0.1)',
    textStyle: { color: '#E6EDF7' },
    formatter: (params: { dataIndex: number }[]) => {
      const b = props.bars[params[0]?.dataIndex ?? 0]
      if (!b) return ''
      const lines = [`${b.label}`, `<strong>${b.value.toLocaleString()} ${props.unit}</strong>`]
      if (b.danger) lines.push(`<span style="color:#FF6B6B">${b.danger.toLocaleString()} danger-severity</span>`)
      if (b.note) lines.push(`<span style="color:#8A97B1">${b.note}</span>`)
      return lines.join('<br/>')
    },
  },
  xAxis: {
    type: 'category',
    data: props.bars.map((b) => b.label),
    axisLabel: { color: '#8A97B1', fontSize: 11, hideOverlap: true },
    axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
    axisTick: { show: false },
  },
  yAxis: {
    type: 'value',
    minInterval: 1,
    axisLabel: { color: '#8A97B1', fontSize: 11 },
    splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
  },
  series: [
    {
      name: 'other',
      type: 'bar',
      stack: 'total',
      barMaxWidth: 28,
      data: props.bars.map((b) => ({
        value: b.value - (hasDanger.value ? (b.danger ?? 0) : 0),
        itemStyle: { color: b.muted ? 'rgba(63,169,245,0.35)' : '#3FA9F5', borderRadius: hasDanger.value ? 0 : [3, 3, 0, 0] },
      })),
    },
    ...(hasDanger.value ? [{
      name: 'danger',
      type: 'bar',
      stack: 'total',
      barMaxWidth: 28,
      data: props.bars.map((b) => ({
        value: b.danger ?? 0,
        itemStyle: { color: b.muted ? 'rgba(255,107,107,0.4)' : '#FF6B6B', borderRadius: [3, 3, 0, 0] },
      })),
    }] : []),
  ],
}))
</script>

<template>
  <div class="relative w-full bg-surface-1 rounded-xl border border-white/5 overflow-hidden" :class="height">
    <div v-if="loading" class="absolute inset-0 flex items-center justify-center text-ink-muted text-sm z-10 bg-surface-1/60">
      Loading…
    </div>
    <div v-else-if="!bars.length" class="absolute inset-0 flex items-center justify-center text-ink-muted text-sm px-6 text-center">
      {{ emptyText }}
    </div>
    <VChart v-if="bars.length" :option="option" autoresize class="w-full h-full" />
  </div>
</template>
