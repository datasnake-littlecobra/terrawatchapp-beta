<script setup lang="ts">
// TerraWatch — rehomed from the retired Weather Intelligence section
// (Phase 2) to the Insurance vertical, since no Tornado hub exists yet
// to host it. Originally Phase 9.18.0: Underwriting Moat use-case page.
//
// FEMA NRI alone vs FEMA NRI + live alert/buoy modifiers. The
// comparison runs against tables we already have (public.fema_nri
// + public.events + public.measurements). For 9.18.0 we expose
// the queries; Phase 9.18.x+ adds the side-by-side chart.

import InsuranceTabStrip from './components/InsuranceTabStrip.vue'
import MetricInfoPanel from '@/ui/MetricInfoPanel.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import Card from '@/ui/Card.vue'
import { useMeta } from '@/composables/useMeta'

useMeta(() => ({
  title:       'Underwriting Moat — Insurance Intelligence',
  description: 'Static FEMA NRI vs FEMA NRI + a live elevated-event modifier for the same state.',
}))

const baselineSql = `select
  county_fips,
  county_name,
  state,
  risk_score                          as fema_baseline_score,
  expected_annual_loss_total          as fema_eal_usd
from public.fema_nri
where county_fips = $1;`

const liveModifierSql = `select count(*) as active_alerts_24h
from public.events
where category in ('weather', 'seismic')
  and severity in ('caution', 'danger')
  and occurred_at >= now() - interval '24 hours'
  and region ilike '%' || $2 || '%';`
</script>

<template>
  <div>
    <InsuranceTabStrip />

    <div class="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <header>
        <p class="text-ink-muted text-xs tracking-widest uppercase">Use case 4 · Underwriting Moat</p>
        <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary mt-1">
          Static FEMA NRI vs FEMA NRI + live modifiers
        </h1>
        <p class="text-ink-muted text-sm sm:text-base mt-3 max-w-3xl leading-relaxed">
          FEMA's National Risk Index assigns Miami-Dade county a
          risk score that doesn't move during the year. The live
          modifier below counts real elevated weather/seismic alerts
          in the same state over the last 24 hours — a hurricane
          warning or active quake swarm raises the effective picture
          for the duration of the event. When conditions normalize,
          the count returns to zero.
        </p>
        <p class="text-ink-muted text-sm sm:text-base mt-2 max-w-3xl leading-relaxed">
          No backtested loss-ratio study exists yet for this modifier
          — that's a real next step, not a claim we're making today.
        </p>
      </header>

      <!-- Baseline query -->
      <Card padded>
        <h3 class="text-base font-semibold text-ink-primary mb-2">Baseline — what every vendor starts from</h3>
        <p class="text-ink-muted text-sm mb-3 leading-relaxed">
          FEMA NRI v3 county-level composite score. Updated annually.
          This is the same number First Street + Zesty AI + RMS all
          base their products on (with their own modifiers).
        </p>
        <SqlInterpretationPanel
          :query="baselineSql"
          :params="['12086']"
          source="public.fema_nri — FEMA NRI v3 county table. Loaded one-shot via seed-fema-nri workflow. ~3,200 rows."
          caption="$1 = '12086' = Miami-Dade county FIPS. Run it; you'll get the same baseline risk score every Florida insurer uses."
        />
      </Card>

      <!-- Live modifier query -->
      <Card padded>
        <h3 class="text-base font-semibold text-ink-primary mb-2">Live modifier — what we add</h3>
        <p class="text-ink-muted text-sm mb-3 leading-relaxed">
          Count active caution/danger-severity weather or seismic
          alerts in the matching state over the last 24 hours. This
          signal is already in our DB from the existing hourly
          ingesters.
        </p>
        <p class="text-ink-muted/70 text-xs mb-3 leading-relaxed">
          An earlier version of this query also counted NDBC buoy
          wave-height anomalies — that ingester is currently paused
          (see the Tornado hub's pipeline banner), so it's left out
          here rather than shown as a live signal that's actually
          always zero.
        </p>
        <SqlInterpretationPanel
          :query="liveModifierSql"
          :params="['12086', 'Florida']"
          source="public.events (ingest-* hourly cron)."
          caption="$1 = county fips (passed for context), $2 = state name. Run during a Florida hurricane warning and you'll see a non-zero count; run on a calm day and you'll see zero."
        />
      </Card>

      <Card padded>
        <MetricInfoPanel id="underwriting.use-case" standalone />
      </Card>
    </div>
  </div>
</template>
