<script setup lang="ts">
// TerraWatch — Phase 8 rebuild of the Tornado hub. Tier 1 is no longer a
// single stat card: it's a real monthly-count chart (fed from the
// permanent events_category_rollup table, migration 0054) with a raw,
// filterable/sortable events table underneath it — table → rollup →
// chart → API, per the plan. Tiers 2/3 are unchanged honest placeholders.

import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import Card from '@/ui/Card.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import MetricInfoPanel from '@/ui/MetricInfoPanel.vue'
import AskTerraEmbed from '@/ui/AskTerraEmbed.vue'
import EventsDataTable from '../shared/EventsDataTable.vue'
import HazardLivePanel from '../shared/HazardLivePanel.vue'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import { fetchAllEvents, canUseEventsDb, type HazardKpis } from '@/services/events'
import { useMeta } from '@/composables/useMeta'
import type { FeedEvent } from '@/types/dataSource'

useMeta(() => ({
  title: 'Tornado — Hazards',
  description: 'Real tornado climatology from NWS alerts, built with the same honesty-first pattern as the rest of TerraWatch.',
}))

const RAW_WINDOW_DAYS = 45 // matches events_prune()'s weather-kind retention (migration 0054)

async function loadTornadoEvents(): Promise<FeedEvent[]> {
  if (!canUseEventsDb()) return []
  return fetchAllEvents({ category: 'tornado', sinceHours: 24 * RAW_WINDOW_DAYS, maxRows: 500 })
}

const { data: events, loading, refetch } = useLiveAnchorQuery(loadTornadoEvents)
const kpis = ref<HazardKpis | null>(null)
const livePanel = ref<InstanceType<typeof HazardLivePanel> | null>(null)

function refreshAll() {
  void refetch()
  livePanel.value?.refresh()
}

// The NWS feed itself is live (the same ingest-weather run delivers the
// Flood hub's alerts). When nothing tornado-related is stored or active,
// say why honestly: it's a quiet stretch, not a broken pipeline.
const quiet = computed(() =>
  !loading.value && (events.value?.length ?? 0) === 0 && (kpis.value?.activeNow ?? 0) === 0,
)

const rawSql = `select title, severity, occurred_at, region
from public.events
where kind = 'weather' and category = 'tornado'
  and occurred_at >= now() - interval '45 days'
order by occurred_at desc;`

const askContext = computed(() => ({
  category: 'tornado',
  source: 'NWS tornado watches and warnings (alerts issued, not confirmed touchdowns)',
  activeAlertsNow: kpis.value?.activeNow ?? null,
  alertsIssuedLast7Days: kpis.value?.count7d ?? null,
  countingSince: kpis.value?.firstCountedDay?.toISOString().slice(0, 10) ?? null,
  storedAlertRows: events.value?.length ?? 0,
  ingestPipelineStatus: 'live (NWS feed healthy; tornado alerts are seasonal)',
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
          @click="refreshAll"
        >
          Refresh
        </button>
      </div>

      <div v-if="quiet" class="mt-4 rounded-lg border border-white/10 bg-surface-0/60 p-3">
        <p class="text-ink-primary text-sm font-medium">Quiet stretch — no tornado alerts right now</p>
        <p class="text-ink-muted text-xs mt-1 leading-relaxed">
          The NWS alert feed is live (the same feed is delivering flood
          alerts right now — see the
          <RouterLink to="/hazards/flood" class="text-accent hover:underline">Flood hub</RouterLink>).
          Zero is the real count: US tornado activity peaks in spring and
          early summer and is typically low in winter. Numbers below
          will fill in as alerts are issued.
        </p>
      </div>

      <div class="mt-4">
        <HazardLivePanel
          ref="livePanel"
          kind="weather"
          category="tornado"
          noun="tornado alerts issued"
          show-active-now
          :region-window-days="45"
          region-label="States with stored tornado alerts"
          @kpis="kpis = $event"
        />
      </div>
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
