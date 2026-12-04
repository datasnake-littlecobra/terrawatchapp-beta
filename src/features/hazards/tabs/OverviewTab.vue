<script setup lang="ts">
// Overview — the 5-second read: headline numbers, where things are
// happening, the last 30 days, and what's honestly not built yet.
import { computed, watch, watchEffect } from 'vue'
import Card from '@/ui/Card.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import HazardMap, { type MapPoint } from '@/features/shared/map/HazardMap.vue'
import HazardLivePanel from '../shared/HazardLivePanel.vue'
import { useHub } from '../hubContext'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import { canUseEventsDb, fetchHazardEventsPage } from '@/services/events'

const hub = useHub()
const h = hub.hazard
const MAP_DAYS = h.showActiveNow ? h.rawWindowDays : 7

const { data: mapRows, error: mapError, refetch: refetchMap } = useLiveAnchorQuery(
  () => canUseEventsDb()
    ? fetchHazardEventsPage({
        kind: h.kind, category: h.category, days: MAP_DAYS,
        sort: h.showMagnitude ? 'magnitude' : 'time', limit: 200, offset: 0,
      })
    : Promise.resolve({ rows: [], total: 0 }),
)
watch(hub.refreshToken, () => { void refetchMap() })

const points = computed<MapPoint[]>(() =>
  (mapRows.value?.rows ?? [])
    .filter((r) => r.lat != null && r.lon != null)
    .map((r) => ({ id: r.id, lat: r.lat!, lon: r.lon!, severity: r.severity, label: `${r.title} — ${r.locationLabel ?? ''}` })),
)
const mapTotal = computed(() => mapRows.value?.total ?? 0)

const quiet = computed(() => {
  const k = hub.kpis.value
  return Boolean(h.quietNote && k && k.activeNow === 0 && k.count7d === 0 && mapTotal.value === 0)
})

// One plain-English line built only from the numbers on screen.
const whatChanged = computed(() => {
  const k = hub.kpis.value
  if (!k) return null
  const parts: string[] = [`${k.count7d.toLocaleString()} ${h.noun} in the last 7 days`]
  if (k.baselineDays >= 14) {
    const perDay = k.count30d / k.baselineDays
    const pct = perDay > 0 ? Math.round(((k.count7d / 7) / perDay - 1) * 100) : 0
    parts.push(pct === 0 ? 'right at the recent average' : `${Math.abs(pct)}% ${pct > 0 ? 'above' : 'below'} the ${k.baselineDays}-day average`)
  }
  if (h.showActiveNow) parts.push(`${k.activeNow.toLocaleString()} active right now`)
  if (h.showMagnitude && k.largest7d) parts.push(`largest M${k.largest7d.magnitude.toFixed(1)}${k.largest7d.place ? ` (${k.largest7d.place})` : ''}`)
  return parts.join(' · ')
})

watchEffect(() => {
  hub.setTabContext('overview', {
    summary: whatChanged.value,
    mapShows: `${points.value.length} of ${mapTotal.value} ${h.showMagnitude ? 'largest' : 'most recent'} events with coordinates, last ${MAP_DAYS} days`,
  })
})

const mapSql = `select title, severity, magnitude, location_label, lat, lon
from public.hazard_events_page('${h.kind}', '${h.category}', ${MAP_DAYS},
  p_sort => '${h.showMagnitude ? 'magnitude' : 'time'}', p_limit => 200);`
</script>

<template>
  <div class="space-y-6">
    <p v-if="whatChanged" class="text-ink-primary text-sm sm:text-base leading-relaxed">{{ whatChanged }}</p>

    <div v-if="quiet" class="rounded-lg border border-white/10 bg-surface-0/60 p-3">
      <p class="text-ink-primary text-sm font-medium">Quiet stretch — nothing active right now</p>
      <p class="text-ink-muted text-xs mt-1 leading-relaxed">{{ h.quietNote }}</p>
    </div>

    <HazardLivePanel
      :hazard="h"
      :sections="['kpis']"
      :kpis="hub.kpis.value"
      :kpis-error="hub.kpisError.value"
      :kpis-fetched-at="hub.kpisFetchedAt.value"
    />

    <div>
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">
        Where — {{ h.showMagnitude ? 'largest' : 'latest' }} events, last {{ MAP_DAYS }} days
      </p>
      <div class="relative h-72 sm:h-96 rounded-xl overflow-hidden border border-white/5">
        <HazardMap :points="points" fit-to-points />
        <p v-if="mapError" class="absolute inset-x-0 bottom-2 mx-auto w-fit text-xs px-3 py-1 rounded-full bg-surface-1/90 text-danger">
          Couldn't load map data — try Refresh.
        </p>
        <p v-else-if="mapRows && !points.length" class="absolute inset-x-0 bottom-2 mx-auto w-fit text-xs px-3 py-1 rounded-full bg-surface-1/90 text-ink-muted">
          No located events in this window.
        </p>
      </div>
      <p v-if="mapTotal > points.length" class="text-ink-dim text-[11px] mt-1">
        Showing {{ points.length }} of {{ mapTotal.toLocaleString() }} — see the Data tab for every row.
      </p>
      <SqlInterpretationPanel :query="mapSql" label="View the SQL behind this map" :source="h.sourceLine" />
    </div>

    <HazardLivePanel
      :hazard="h"
      :sections="['daily']"
      :kpis="hub.kpis.value"
      :days="30"
      :key="`daily-${hub.refreshToken.value}`"
    />

    <div class="grid sm:grid-cols-2 gap-3">
      <Card padded class="opacity-90">
        <p class="text-ink-muted text-xs tracking-widest uppercase">Coming next</p>
        <h2 class="text-base font-semibold text-ink-primary mt-1">{{ h.roadmap.next.title }}</h2>
        <p class="text-ink-muted text-sm mt-2 leading-relaxed">{{ h.roadmap.next.body }}</p>
      </Card>
      <Card padded class="opacity-75">
        <p class="text-ink-muted text-xs tracking-widest uppercase">On the roadmap</p>
        <h2 class="text-base font-semibold text-ink-primary mt-1">{{ h.roadmap.later.title }}</h2>
        <p class="text-ink-muted text-sm mt-2 leading-relaxed">{{ h.roadmap.later.body }}</p>
      </Card>
    </div>
  </div>
</template>
