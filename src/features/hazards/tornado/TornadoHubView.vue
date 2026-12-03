<script setup lang="ts">
// TerraWatch — Phase 8 rebuild of the Tornado hub. Tier 1 is no longer a
// single stat card: it's a real monthly-count chart (fed from the
// permanent events_category_rollup table, migration 0054) with a raw,
// filterable/sortable events table underneath it — table → rollup →
// chart → API, per the plan. Tiers 2/3 are unchanged honest placeholders.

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
  title: 'Tornado — Hazards',
  description: 'Real tornado climatology from NWS alerts, built with the same honesty-first pattern as the rest of TerraWatch.',
}))

const RAW_WINDOW_DAYS = 45 // matches events_prune()'s weather-kind retention (migration 0054)

async function loadTornadoEvents(): Promise<FeedEvent[]> {
  if (!canUseEventsDb()) return []
  return fetchAllEvents({ category: 'tornado', sinceHours: 24 * RAW_WINDOW_DAYS, maxRows: 500 })
}

async function loadRollup(): Promise<MeasurementPoint[]> {
  if (!canUseEventsDb()) return []
  const rows = await fetchCategoryRollupHistory('tornado', 12)
  return rows.map((r) => ({
    observedAt: r.month,
    value: r.totalCount,
    minValue: r.totalCount,
    maxValue: r.totalCount,
    unit: 'events',
  }))
}

const { data: events, loading, fetchedAt, refetch } = useLiveAnchorQuery(loadTornadoEvents)
const { data: rollup, loading: rollupLoading } = useLiveAnchorQuery(loadRollup)

const eventCount = computed(() => events.value?.length ?? 0)
const rollupSeries = computed(() => rollup.value ?? [])
// ingest-weather (the NWS alert ingester) is currently paused/broken —
// tracked and fixed separately from this redesign. Zero rows here is
// the honest, expected state until that lands; this banner says so
// instead of silently showing an empty chart/table.
const pipelinePaused = computed(() => !loading.value && eventCount.value === 0)

const rollupSql = `select month, total_count, danger_count, caution_count, safe_count
from public.events_category_rollup
where category = 'tornado'
order by month desc
limit 12;`

const rawSql = `select title, severity, occurred_at, region
from public.events
where kind = 'weather' and category = 'tornado'
  and occurred_at >= now() - interval '45 days'
order by occurred_at desc;`

const askContext = computed(() => ({
  windowDays: RAW_WINDOW_DAYS,
  tornadoEventCount: eventCount.value,
  monthlyRollup: rollupSeries.value.map((p) => ({ month: p.observedAt.toISOString().slice(0, 7), count: p.value })),
  ingestPipelineStatus: pipelinePaused.value ? 'paused — ingest-weather is currently broken, tracked separately' : 'live',
}))
</script>

<template>
  <div class="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
    <header>
      <p class="text-ink-muted text-xs tracking-widest uppercase">Hazards · Tornado</p>
      <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary mt-1">
        Tornado risk, built honestly in stages
      </h1>
      <p class="text-ink-muted text-sm sm:text-base mt-3 max-w-2xl leading-relaxed">
        Starting with one hazard and building it honestly: what's live
        below is real data — a monthly count, a chart, and the raw rows
        behind it — not a demo. What's coming next and what's on the
        roadmap are labeled for what they actually are today: not yet
        built, rather than faked.
      </p>
    </header>

    <!-- Live now — live climatology: chart + raw table -->
    <Card padded>
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-ink-muted text-xs tracking-widest uppercase">Live now</p>
          <h2 class="text-lg font-semibold text-ink-primary mt-1">Tornado climatology</h2>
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
        <span class="text-ink-muted text-sm">tornado watches/warnings ingested, trailing {{ RAW_WINDOW_DAYS }} days</span>
      </div>
      <p v-if="fetchedAt" class="text-ink-dim text-xs mt-1">
        Checked at {{ fetchedAt.toLocaleTimeString() }}
      </p>

      <div v-if="pipelinePaused" class="mt-4 rounded-lg border border-caution/30 bg-caution/[0.06] p-3">
        <p class="text-caution text-sm font-medium">Ingest pipeline paused</p>
        <p class="text-ink-muted text-xs mt-1 leading-relaxed">
          The NWS alert ingester (<code class="text-ink-primary">ingest-weather</code>)
          is currently broken and paused — that's tracked and fixed
          separately from this page. Zero is the honest count right now,
          not a placeholder; this banner will disappear once real alerts
          are flowing again.
        </p>
      </div>

      <!-- Monthly rollup chart -->
      <div class="mt-5">
        <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Monthly count, trailing 12 months</p>
        <TimeSeriesChart :series="rollupSeries" parameter-label="Tornado events" unit="events" :loading="rollupLoading" />
      </div>
      <SqlInterpretationPanel
        :query="rollupSql"
        source="public.events_category_rollup — a permanent monthly rollup refreshed daily from public.events, never pruned (see events_rollup_refresh())."
        caption="The literal query behind the chart above."
      />
      <MetricInfoPanel id="tornado.tier1-climatology" />

      <!-- Raw events table -->
      <div class="mt-6">
        <EventsDataTable
          :events="events ?? []"
          hazard-label="tornado"
          :window-days="RAW_WINDOW_DAYS"
          csv-filename-prefix="terrawatch-tornado-events"
        />
      </div>
      <SqlInterpretationPanel
        :query="rawSql"
        label="View the SQL behind this table"
        source="public.events — populated by the ingest-weather Edge Function (NWS Alerts API), category tagged by nwsCategory()."
        caption="The literal query behind the table above."
      />
    </Card>

    <!-- Coming next — SPC outlook, not yet live -->
    <Card padded class="opacity-80">
      <p class="text-ink-muted text-xs tracking-widest uppercase">Coming next</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">The Storm Prediction Center's own forecast</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        SPC publishes its own convective outlooks — the agency's actual
        forecast, not a count of past alerts. Ingesting that feed is a
        separate build (a new ingester), not yet started. This section
        will show the real outlook once that lands; nothing here is
        simulated in the meantime.
      </p>
    </Card>

    <!-- On the roadmap — future ML nowcasting -->
    <Card padded class="opacity-60">
      <p class="text-ink-muted text-xs tracking-widest uppercase">On the roadmap</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">True ML nowcasting</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        Genuine short-horizon tornado nowcasting from radar/model data is
        a 6-12+ month research effort, not a dashboard feature to bolt
        on. Parked here as a stated destination, not demoed.
      </p>
    </Card>

    <!-- Ask Terra — a separate, conversational way to ask about this page.
         Deliberately set apart from the SQL panels above: those are a
         static "here's the literal query" transparency feature with no
         connection to AskTerra; this is a different, chat-based one. -->
    <div>
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Ask about this page</p>
      <AskTerraEmbed
        subject="Tornado risk climatology"
        :context="askContext"
        :disabled="loading"
      />
    </div>
  </div>
</template>
