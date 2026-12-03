<script setup lang="ts">
// TerraWatch — Phase 11: Flood hub, third hazard vertical. Same table →
// rollup → chart → SQL-transparency pattern as Tornado/Seismic, reusing
// the generic events_category_rollup infrastructure unchanged — no new
// migration needed. Even simpler than Seismic: this is the exact same
// ingest-weather function + nwsCategory() tagging Tornado already uses,
// just category='flood' instead of category='tornado'. Confirmed
// directly against the live DB before building: 28 real flood-category
// rows, with a real December rollup row already showing 30 events
// (22 danger-severity).

import { computed } from 'vue'
import Card from '@/ui/Card.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import MetricInfoPanel from '@/ui/MetricInfoPanel.vue'
import AskTerraEmbed from '@/ui/AskTerraEmbed.vue'
import TimeSeriesChart from '@/features/monitoring/TimeSeriesChart.vue'
import EventsDataTable from '../shared/EventsDataTable.vue'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import { fetchAllEvents, fetchCategoryRollupHistory, canUseEventsDb } from '@/services/events'
import { useMeta } from '@/composables/useMeta'
import type { FeedEvent } from '@/types/dataSource'
import type { MeasurementPoint } from '@/types/measurement'

useMeta(() => ({
  title: 'Flood — Hazards',
  description: 'Real flood climatology from NWS alerts, built with the same honesty-first pattern as the rest of TerraWatch.',
}))

const RAW_WINDOW_DAYS = 45 // same kind='weather' retention bucket as Tornado (migration 0054)

async function loadFloodEvents(): Promise<FeedEvent[]> {
  if (!canUseEventsDb()) return []
  return fetchAllEvents({ category: 'flood', sinceHours: 24 * RAW_WINDOW_DAYS, maxRows: 500 })
}

async function loadRollup(): Promise<MeasurementPoint[]> {
  if (!canUseEventsDb()) return []
  const rows = await fetchCategoryRollupHistory('flood', 12)
  return rows.map((r) => ({
    observedAt: r.month,
    value: r.totalCount,
    minValue: r.totalCount,
    maxValue: r.totalCount,
    unit: 'events',
  }))
}

const { data: events, loading, fetchedAt, refetch } = useLiveAnchorQuery(loadFloodEvents)
const { data: rollup, loading: rollupLoading } = useLiveAnchorQuery(loadRollup)

const eventCount = computed(() => events.value?.length ?? 0)
const rollupSeries = computed(() => rollup.value ?? [])

const rollupSql = `select month, total_count, danger_count, caution_count, safe_count
from public.events_category_rollup
where category = 'flood'
order by month desc
limit 12;`

const rawSql = `select title, severity, occurred_at, region
from public.events
where kind = 'weather' and category = 'flood'
  and occurred_at >= now() - interval '45 days'
order by occurred_at desc;`

const askContext = computed(() => ({
  windowDays: RAW_WINDOW_DAYS,
  floodEventCount: eventCount.value,
  monthlyRollup: rollupSeries.value.map((p) => ({ month: p.observedAt.toISOString().slice(0, 7), count: p.value })),
  category: 'flood',
}))
</script>

<template>
  <div class="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
    <header>
      <p class="text-ink-muted text-xs tracking-widest uppercase">Hazards · Flood</p>
      <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary mt-1">
        Flood risk, built honestly in stages
      </h1>
      <p class="text-ink-muted text-sm sm:text-base mt-3 max-w-2xl leading-relaxed">
        The third hazard built with the same pattern as Tornado and
        Seismic: what's live below is real data — a monthly count, a
        chart, and the raw rows behind it, from the same NWS alert feed
        that powers the Tornado hub. What's coming next and what's on
        the roadmap are labeled for what they actually are today: not
        yet built, rather than faked.
      </p>
    </header>

    <!-- Live now — live climatology: chart + raw table -->
    <Card padded>
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-ink-muted text-xs tracking-widest uppercase">Live now</p>
          <h2 class="text-lg font-semibold text-ink-primary mt-1">Flood climatology</h2>
        </div>
        <button
          type="button"
          class="text-ink-muted text-xs hover:text-ink-primary transition-colors shrink-0"
          @click="refetch"
        >
          Refresh
        </button>
      </div>

      <div class="mt-4 flex items-baseline gap-3">
        <span class="text-4xl font-bold text-ink-primary num">{{ loading && !fetchedAt ? '—' : eventCount }}</span>
        <span class="text-ink-muted text-sm">flood watches/warnings ingested, trailing {{ RAW_WINDOW_DAYS }} days</span>
      </div>
      <p v-if="fetchedAt" class="text-ink-dim text-xs mt-1">
        Checked at {{ fetchedAt.toLocaleTimeString() }}
      </p>

      <!-- Monthly rollup chart -->
      <div class="mt-5">
        <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Monthly count, trailing 12 months</p>
        <TimeSeriesChart :series="rollupSeries" parameter-label="Flood events" unit="events" :loading="rollupLoading" />
      </div>
      <SqlInterpretationPanel
        :query="rollupSql"
        source="public.events_category_rollup — a permanent monthly rollup refreshed daily from public.events, never pruned (see events_rollup_refresh())."
        caption="The literal query behind the chart above."
      />
      <MetricInfoPanel id="flood.climatology" />

      <!-- Raw events table -->
      <div class="mt-6">
        <EventsDataTable
          :events="events ?? []"
          hazard-label="flood"
          :window-days="RAW_WINDOW_DAYS"
          csv-filename-prefix="terrawatch-flood-events"
        />
      </div>
      <SqlInterpretationPanel
        :query="rawSql"
        label="View the SQL behind this table"
        source="public.events — populated by the ingest-weather Edge Function (NWS Alerts API), category tagged by nwsCategory()."
        caption="The literal query behind the table above."
      />
    </Card>

    <!-- Coming next — NOAA AHPS river-gauge forecasts, not yet ingested -->
    <Card padded class="opacity-80">
      <p class="text-ink-muted text-xs tracking-widest uppercase">Coming next</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">NOAA river-gauge stage forecasts</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        NOAA's Advanced Hydrologic Prediction Service (AHPS) publishes
        actual water-level forecasts at specific river gauges — a
        genuinely different signal from a count of past alerts: a real
        forecast of how high the water will get and when. Ingesting
        that feed is a separate build (a new ingester), not yet
        started. Nothing here is simulated in the meantime.
      </p>
    </Card>

    <!-- On the roadmap — live alerts + FEMA flood-zone map -->
    <Card padded class="opacity-60">
      <p class="text-ink-muted text-xs tracking-widest uppercase">On the roadmap</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">Live alerts on a real flood-zone map</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        FEMA's National Flood Hazard Layer (the actual mapped flood
        zones) is already extracted and working in this codebase, just
        not wired into any live page yet. Combining it with the live
        alert feed above — "is my address in an active flood warning
        AND a mapped flood zone?" — is real, scoped work, not a
        dashboard feature to bolt on. Parked here as a stated
        destination, not demoed.
      </p>
    </Card>

    <!-- Ask Terra — a separate, conversational way to ask about this page.
         Deliberately set apart from the SQL panels above: those are a
         static "here's the literal query" transparency feature with no
         connection to AskTerra; this is a different, chat-based one. -->
    <div>
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Ask about this page</p>
      <AskTerraEmbed
        subject="Flood risk climatology"
        :context="askContext"
        :disabled="loading"
      />
    </div>
  </div>
</template>
