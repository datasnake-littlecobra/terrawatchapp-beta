<script setup lang="ts">
// TerraWatch — Phase 10 (renamed Phase 10.1, "Seismic" overclaimed scope
// vs. the real category='earthquake' tracked here): Earthquake hub,
// second hazard vertical. Same
// table → rollup → chart → SQL-transparency pattern as the Tornado
// hub, reusing the generic events_category_rollup infrastructure
// (migration 0054) unchanged — no new migration needed, since that
// infra was built category-agnostic from day one and is already
// populating real monthly rollups for category='earthquake'.
//
// Scope: category='earthquake' specifically (97%+ of kind='seismic'
// volume) — volcano/tsunami rows exist too but are too low-volume
// (tens of rows total) to chart meaningfully yet. Raw window is 7
// days, not Tornado's 45 — matches USGS's own feed name
// (2.5_week.geojson) and keeps a ~60/day worldwide feed a reasonable
// table size, well inside the 30-day raw retention events_prune()
// already gives kind='seismic'.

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
  title: 'Earthquake — Hazards',
  description: 'Real earthquake climatology from the USGS catalog, built with the same honesty-first pattern as the rest of TerraWatch.',
}))

const RAW_WINDOW_DAYS = 7 // matches USGS's own 2.5_week.geojson feed window

async function loadEarthquakeEvents(): Promise<FeedEvent[]> {
  if (!canUseEventsDb()) return []
  return fetchAllEvents({ category: 'earthquake', sinceHours: 24 * RAW_WINDOW_DAYS, maxRows: 500 })
}

async function loadRollup(): Promise<MeasurementPoint[]> {
  if (!canUseEventsDb()) return []
  const rows = await fetchCategoryRollupHistory('earthquake', 12)
  return rows.map((r) => ({
    observedAt: r.month,
    value: r.totalCount,
    minValue: r.totalCount,
    maxValue: r.totalCount,
    unit: 'events',
  }))
}

const { data: events, loading, fetchedAt, refetch } = useLiveAnchorQuery(loadEarthquakeEvents)
const { data: rollup, loading: rollupLoading } = useLiveAnchorQuery(loadRollup)

const eventCount = computed(() => events.value?.length ?? 0)
const rollupSeries = computed(() => rollup.value ?? [])

const rollupSql = `select month, total_count, danger_count, caution_count, safe_count
from public.events_category_rollup
where category = 'earthquake'
order by month desc
limit 12;`

const rawSql = `select title, severity, occurred_at, region
from public.events
where kind = 'seismic' and category = 'earthquake'
  and occurred_at >= now() - interval '7 days'
order by occurred_at desc;`

const askContext = computed(() => ({
  windowDays: RAW_WINDOW_DAYS,
  earthquakeEventCount: eventCount.value,
  monthlyRollup: rollupSeries.value.map((p) => ({ month: p.observedAt.toISOString().slice(0, 7), count: p.value })),
  category: 'earthquake',
}))
</script>

<template>
  <div class="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
    <header>
      <p class="text-ink-muted text-xs tracking-widest uppercase">Hazards · Earthquake</p>
      <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary mt-1">
        Earthquake risk, built honestly in stages
      </h1>
      <p class="text-ink-muted text-sm sm:text-base mt-3 max-w-2xl leading-relaxed">
        The second hazard built with the same pattern as Tornado: what's
        live below is real data — a monthly count, a chart, and the raw
        rows behind it, from the USGS catalog we already ingest hourly.
        What's coming next and what's on the roadmap are labeled for
        what they actually are today: not yet built, rather than faked.
      </p>
    </header>

    <!-- Live now — live climatology: chart + raw table -->
    <Card padded>
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-ink-muted text-xs tracking-widest uppercase">Live now</p>
          <h2 class="text-lg font-semibold text-ink-primary mt-1">Earthquake climatology</h2>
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
        <span class="text-ink-muted text-sm">M2.5+ earthquakes worldwide, trailing {{ RAW_WINDOW_DAYS }} days</span>
      </div>
      <p v-if="fetchedAt" class="text-ink-dim text-xs mt-1">
        Checked at {{ fetchedAt.toLocaleTimeString() }}
      </p>

      <!-- Monthly rollup chart -->
      <div class="mt-5">
        <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Monthly count, trailing 12 months</p>
        <TimeSeriesChart :series="rollupSeries" parameter-label="Earthquake events" unit="events" :loading="rollupLoading" />
      </div>
      <SqlInterpretationPanel
        :query="rollupSql"
        source="public.events_category_rollup — a permanent monthly rollup refreshed daily from public.events, never pruned (see events_rollup_refresh())."
        caption="The literal query behind the chart above."
      />
      <MetricInfoPanel id="earthquake.climatology" />

      <!-- Raw events table -->
      <div class="mt-6">
        <EventsDataTable
          :events="events ?? []"
          hazard-label="earthquake"
          :window-days="RAW_WINDOW_DAYS"
          csv-filename-prefix="terrawatch-earthquake-events"
        />
      </div>
      <SqlInterpretationPanel
        :query="rawSql"
        label="View the SQL behind this table"
        source="public.events — populated by the ingest-seismic Edge Function (USGS M2.5+ feed, hourly cron)."
        caption="The literal query behind the table above."
      />
    </Card>

    <!-- Coming next — USGS PAGER impact estimates, not yet ingested -->
    <Card padded class="opacity-80">
      <p class="text-ink-muted text-xs tracking-widest uppercase">Coming next</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">USGS PAGER impact estimates</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        For significant quakes, USGS publishes PAGER — a population and
        economic-loss impact estimate within ~30 minutes of the event.
        That's a genuinely different signal from a raw catalog count:
        the agency's own estimate of how bad this one actually is.
        Ingesting that feed is a separate build (a new ingester), not
        yet started. Nothing here is simulated in the meantime.
      </p>
    </Card>

    <!-- On the roadmap — early warning + foreshock-clustering research -->
    <Card padded class="opacity-60">
      <p class="text-ink-muted text-xs tracking-widest uppercase">On the roadmap</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">Early warning + foreshock clustering</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        Two longer-horizon research directions, both genuinely hard:
        sub-second earthquake early warning (ShakeAlert-style), and
        foreshock-clustering as a precursor signal — a frequency
        anomaly against a region's baseline rate that's been observed
        to precede larger events. Both are real research efforts, not
        a dashboard feature to bolt on. Parked here as a stated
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
        subject="Earthquake risk climatology"
        :context="askContext"
        :disabled="loading"
      />
    </div>
  </div>
</template>
