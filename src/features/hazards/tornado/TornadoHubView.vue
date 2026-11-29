<script setup lang="ts">
// TerraWatch — Phase 4: the Tornado hub. First real build-out of the
// tornado-first strategy: one hazard, three honestly-labeled tiers
// (see docs on the three-tier prediction framework), built entirely on
// the shared honesty-UI primitives from Phase 3 rather than one-off
// components.
//
// Tier 1 (this page, live): climatological count from real NWS alerts
//   already ingested into public.events.
// Tier 2 (placeholder): the agency's own forecast (SPC outlooks) — not
//   ingested yet, a separate infra task. Shown as an honest "not yet
//   live" card, never faked.
// Tier 3 (placeholder): true ML nowcasting — future research, 6-12mo+.

import { computed } from 'vue'
import Card from '@/ui/Card.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import MetricInfoPanel from '@/ui/MetricInfoPanel.vue'
import AskTerraEmbed from '@/ui/AskTerraEmbed.vue'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import { fetchAllEvents, canUseEventsDb } from '@/services/events'
import { useMeta } from '@/composables/useMeta'
import type { FeedEvent } from '@/types/dataSource'

useMeta(() => ({
  title: 'Tornado — Hazards',
  description: 'Real tornado climatology from NWS alerts, built with the same honesty-first pattern as the rest of TerraWatch.',
}))

async function loadTornadoEvents(): Promise<FeedEvent[]> {
  if (!canUseEventsDb()) return []
  return fetchAllEvents({ category: 'tornado', sinceHours: 24 * 90, maxRows: 100 })
}

const { data: events, loading, fetchedAt, refetch } = useLiveAnchorQuery(loadTornadoEvents)

const eventCount = computed(() => events.value?.length ?? 0)
// ingest-weather (the NWS alert ingester) is currently paused/broken —
// tracked and fixed separately from this redesign. Zero rows here is
// the honest, expected state until that lands; this banner says so
// instead of silently showing an empty chart.
const pipelinePaused = computed(() => !loading.value && eventCount.value === 0)

const tier1Sql = `select title, category, severity, occurred_at
from public.events
where kind = 'weather' and category = 'tornado'
  and occurred_at >= now() - interval '90 days'
order by occurred_at desc
limit 100;`

const askContext = computed(() => ({
  windowDays: 90,
  tornadoEventCount: eventCount.value,
  ingestPipelineStatus: pipelinePaused.value ? 'paused — ingest-weather is currently broken, tracked separately' : 'live',
  recentEvents: (events.value ?? []).slice(0, 5).map((e) => ({
    title: e.title, severity: e.severity, when: e.timestamp.toISOString(),
  })),
}))
</script>

<template>
  <div class="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
    <header>
      <p class="text-ink-muted text-xs tracking-widest uppercase">Hazards · Tornado</p>
      <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary mt-1">
        Tornado risk, three tiers deep
      </h1>
      <p class="text-ink-muted text-sm sm:text-base mt-3 max-w-2xl leading-relaxed">
        Starting with one hazard and building it honestly: Tier 1 below is
        a real, live count — not a demo. Tiers 2 and 3 are shown as what
        they actually are today: not yet built, rather than faked.
      </p>
    </header>

    <!-- Tier 1 — live climatology -->
    <Card padded>
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-ink-muted text-xs tracking-widest uppercase">Tier 1 · Live</p>
          <h2 class="text-lg font-semibold text-ink-primary mt-1">Tornado climatology, last 90 days</h2>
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
        <span class="text-ink-muted text-sm">tornado watches/warnings ingested, trailing 90 days</span>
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

      <SqlInterpretationPanel
        :query="tier1Sql"
        source="public.events — populated by the ingest-weather Edge Function (NWS Alerts API), category tagged by nwsCategory()."
        caption="The literal query behind the count above."
      />
      <MetricInfoPanel id="tornado.tier1-climatology" />
    </Card>

    <!-- Tier 2 — SPC outlook, not yet live -->
    <Card padded class="opacity-80">
      <p class="text-ink-muted text-xs tracking-widest uppercase">Tier 2 · Not yet live</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">The Storm Prediction Center's own forecast</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        SPC publishes its own convective outlooks — the agency's actual
        forecast, not a count of past alerts. Ingesting that feed is a
        separate build (a new ingester), not yet started. This section
        will show the real outlook once that lands; nothing here is
        simulated in the meantime.
      </p>
    </Card>

    <!-- Tier 3 — future ML nowcasting -->
    <Card padded class="opacity-60">
      <p class="text-ink-muted text-xs tracking-widest uppercase">Tier 3 · Future research</p>
      <h2 class="text-lg font-semibold text-ink-primary mt-1">True ML nowcasting</h2>
      <p class="text-ink-muted text-sm mt-2 leading-relaxed">
        Genuine short-horizon tornado nowcasting from radar/model data is
        a 6-12+ month research effort, not a dashboard feature to bolt
        on. Parked here as a stated destination, not demoed.
      </p>
    </Card>

    <AskTerraEmbed
      subject="Tornado risk climatology"
      :context="askContext"
      :disabled="loading"
    />
  </div>
</template>
