<script setup lang="ts">
import { computed, ref } from 'vue'
import type { FeedEvent } from '@/types/dataSource'

// Phase 8.1 — raw tabular view, originally tornado-only. Modeled directly
// on src/features/monitoring/MeasurementsTable.vue's shape (sortable,
// paginated, CSV export, sits under a chart on the same screen) but for
// FeedEvent[] instead of MeasurementPoint[]. Promoted here (Phase 10,
// when the Seismic hub needed the same table) from
// src/features/hazards/tornado/ — hazard-specific strings (empty-state
// copy, CSV filename, row-count caption) are now props instead of
// hardcoded, so any hazard hub can reuse this unchanged.

const props = defineProps<{
  events:            FeedEvent[]
  hazardLabel:       string   // e.g. 'tornado', 'earthquake' — used in the empty-state message
  windowDays:        number   // e.g. 45, 7 — used in the row-count caption
  csvFilenamePrefix: string   // e.g. 'terrawatch-tornado-events'
  totalCount?:       number | undefined  // true count for the window, when rows are capped
}>()

type SortKey = 'time' | 'severity'
const sortKey = ref<SortKey>('time')
const sortDesc = ref(true)
const visible = ref(50)
const severityFilter = ref<'all' | FeedEvent['severity']>('all')

const severityRank: Record<FeedEvent['severity'], number> = { danger: 0, caution: 1, safe: 2 }

const filtered = computed(() =>
  severityFilter.value === 'all'
    ? props.events
    : props.events.filter((e) => e.severity === severityFilter.value),
)

const sorted = computed(() => {
  const list = filtered.value.slice()
  list.sort((a, b) => {
    const dir = sortDesc.value ? -1 : 1
    if (sortKey.value === 'time') return dir * (a.timestamp.getTime() - b.timestamp.getTime())
    return dir * (severityRank[b.severity] - severityRank[a.severity])
  })
  return list
})
const displayed = computed(() => sorted.value.slice(0, visible.value))

function toggleSort(k: SortKey) {
  if (sortKey.value === k) sortDesc.value = !sortDesc.value
  else { sortKey.value = k; sortDesc.value = true }
}

function fmtTime(d: Date): string {
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

const severityClass: Record<FeedEvent['severity'], string> = {
  danger:  'text-danger',
  caution: 'text-caution',
  safe:    'text-safe',
}

function exportCsv() {
  const rows = sorted.value
  const header = ['time_utc', 'severity', 'title', 'region', 'source']
  const safe = (s: string) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  const lines = [header.join(',')]
  for (const r of rows) {
    lines.push([
      r.timestamp.toISOString(),
      r.severity,
      safe(r.title),
      safe(r.locationLabel ?? ''),
      safe((r.raw as { source?: string } | undefined)?.source ?? ''),
    ].join(','))
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${props.csvFilenamePrefix}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="bg-surface-1 border border-white/5 rounded-xl overflow-hidden">
    <!-- Header -->
    <div class="flex items-center justify-between px-4 py-3 border-b border-white/5 gap-3 flex-wrap">
      <div>
        <h3 class="text-sm font-semibold text-ink-primary">Raw events</h3>
        <p class="text-xs text-ink-muted mt-0.5">
          <template v-if="totalCount && totalCount > events.length">
            Showing the {{ sorted.length.toLocaleString() }} most severe/recent of {{ totalCount.toLocaleString() }}, last {{ windowDays }} days
          </template>
          <template v-else>{{ sorted.length.toLocaleString() }} rows, last {{ windowDays }} days</template>
        </p>
      </div>
      <div class="flex items-center gap-2">
        <select
          v-model="severityFilter"
          class="h-8 px-2 rounded-md border border-white/10 bg-surface-0 text-xs text-ink-primary"
        >
          <option value="all">All severities</option>
          <option value="danger">Danger</option>
          <option value="caution">Caution</option>
          <option value="safe">Safe</option>
        </select>
        <button
          class="flex items-center gap-1.5 h-8 px-3 rounded-md border border-white/10 text-xs
                 text-ink-muted hover:text-ink-primary hover:border-white/20 transition-colors"
          :disabled="!sorted.length"
          @click="exportCsv"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
               stroke-linecap="round" class="w-3.5 h-3.5">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>
          </svg>
          CSV
        </button>
      </div>
    </div>

    <p v-if="!sorted.length" class="text-ink-muted text-sm px-4 py-8 text-center">
      No {{ hazardLabel }} events in this window yet.
    </p>

    <!-- Desktop table -->
    <div v-else class="hidden sm:block overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-left text-xs text-ink-muted/70 uppercase tracking-wider">
          <tr class="border-b border-white/5">
            <th class="px-4 py-2 cursor-pointer hover:text-ink-primary whitespace-nowrap" @click="toggleSort('time')">
              Time UTC
              <span v-if="sortKey === 'time'" class="ml-1">{{ sortDesc ? '↓' : '↑' }}</span>
            </th>
            <th class="px-4 py-2 cursor-pointer hover:text-ink-primary" @click="toggleSort('severity')">
              Severity
              <span v-if="sortKey === 'severity'" class="ml-1">{{ sortDesc ? '↓' : '↑' }}</span>
            </th>
            <th class="px-4 py-2">Title</th>
            <th class="px-4 py-2">Region</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in displayed" :key="r.id" class="border-b border-white/5 last:border-b-0 hover:bg-white/[0.02]">
            <td class="px-4 py-2 num text-ink-primary text-xs whitespace-nowrap">{{ fmtTime(r.timestamp) }}</td>
            <td class="px-4 py-2 text-xs font-semibold uppercase tracking-wider" :class="severityClass[r.severity]">{{ r.severity }}</td>
            <td class="px-4 py-2 text-ink-primary text-sm">{{ r.title }}</td>
            <td class="px-4 py-2 text-ink-muted text-sm">{{ r.locationLabel ?? '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Mobile card list -->
    <ul v-if="sorted.length" class="sm:hidden divide-y divide-white/5">
      <li v-for="r in displayed" :key="r.id" class="px-4 py-3">
        <div class="flex items-center justify-between gap-3">
          <p class="num text-xs text-ink-muted">{{ fmtTime(r.timestamp) }}</p>
          <span class="text-[10px] font-semibold uppercase tracking-wider" :class="severityClass[r.severity]">{{ r.severity }}</span>
        </div>
        <p class="text-sm text-ink-primary mt-1">{{ r.title }}</p>
        <p class="text-xs text-ink-muted mt-0.5">{{ r.locationLabel ?? '—' }}</p>
      </li>
    </ul>

    <!-- Show more -->
    <div v-if="visible < sorted.length" class="px-4 py-3 border-t border-white/5">
      <button class="text-xs text-accent hover:underline" @click="visible += 50">
        Show more ({{ sorted.length - visible }} remaining)
      </button>
    </div>
  </div>
</template>
