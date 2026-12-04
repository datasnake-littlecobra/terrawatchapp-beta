<script setup lang="ts">
// Phase 12b/12c — the live-numbers building block shared by every Hazard
// Hub tab. Which blocks render is chosen by `sections` (Overview shows
// tiles + daily; Metrics shows trend/magnitude/regions/severity). KPIs are
// fetched once by HazardHubLayout and passed in. All counts come from the
// count-once rollups (migration 0057) — exact, never row-capped — and each
// figure states its window and source.
import { computed } from 'vue'
import CountBarChart, { type CountBar } from '@/ui/CountBarChart.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import {
  canUseEventsDb,
  fetchHazardDailyCounts,
  fetchCategoryRollupHistory,
  fetchMagnitudeHistogram,
  fetchTopRegions,
  type HazardKpis,
} from '@/services/events'
import type { HazardConfig } from '../config'

export type PanelSection = 'kpis' | 'daily' | 'monthly' | 'magnitude' | 'regions' | 'severity'

const props = withDefaults(defineProps<{
  hazard: HazardConfig
  sections: PanelSection[]
  kpis: HazardKpis | null
  kpisError?: boolean
  kpisFetchedAt?: Date | null
  days?: number                // daily chart / histogram / regions window
  months?: number
}>(), {
  kpisError: false,
  kpisFetchedAt: null,
  days: 30,
})

const show = (s: PanelSection) => props.sections.includes(s)
const empty = async <T,>(v: T) => v
const monthsN = computed(() => props.months ?? props.hazard.months)
const regionDays = computed(() => Math.min(props.days, props.hazard.regionWindowDays))
const histDays = computed(() => Math.min(props.days, 30))

const { data: daily, loading: dailyLoading, error: dailyError } = useLiveAnchorQuery(
  () => canUseEventsDb() && (show('daily') || show('severity'))
    ? fetchHazardDailyCounts(props.hazard.kind, props.hazard.category, props.days) : empty(null),
  { watchSource: () => [props.days, props.hazard.slug] },
)
const { data: monthly, loading: monthlyLoading, error: monthlyError } = useLiveAnchorQuery(
  () => canUseEventsDb() && show('monthly')
    ? fetchCategoryRollupHistory(props.hazard.category, monthsN.value, props.hazard.kind) : empty([]),
  { watchSource: () => [monthsN.value, props.hazard.slug] },
)
const { data: histogram } = useLiveAnchorQuery(
  () => canUseEventsDb() && show('magnitude') && props.hazard.showMagnitude
    ? fetchMagnitudeHistogram(histDays.value) : empty([]),
  { watchSource: () => [histDays.value, props.hazard.slug] },
)
const { data: regions } = useLiveAnchorQuery(
  () => canUseEventsDb() && show('regions')
    ? fetchTopRegions(props.hazard.kind, props.hazard.category, regionDays.value, 8) : empty([]),
  { watchSource: () => [regionDays.value, props.hazard.slug] },
)

// A failed fetch must never read as "zero events".
const LOAD_FAILED = "Couldn't load this data right now — try Refresh."

const fmt = (n: number) => n.toLocaleString()
const shortDay = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const shortMonth = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' })

// Weather daily history only began accruing when migration 0057 landed;
// before firstCountedDay the series is "not counted", not "zero".
const firstCounted = computed(() => daily.value?.firstCountedDay ?? props.kpis?.firstCountedDay ?? null)

const countedPoints = computed(() => {
  const first = firstCounted.value
  return (daily.value?.points ?? []).filter((p) => !first || p.day >= first)
})

const dailyBars = computed<CountBar[]>(() =>
  countedPoints.value.map((p) => ({ label: shortDay(p.day), value: p.totalCount, danger: p.dangerCount })),
)

const monthlyBars = computed<CountBar[]>(() =>
  (monthly.value ?? []).map((m) => ({
    label: shortMonth(m.month),
    value: m.totalCount,
    danger: m.dangerCount,
    muted: m.source !== 'live',
    note: m.source === 'usgs-catalog' ? 'Backfilled from the official USGS catalog' : 'Counted live as events arrived',
  })),
)
const hasBackfill = computed(() => (monthly.value ?? []).some((m) => m.source !== 'live'))

const histogramBars = computed<CountBar[]>(() =>
  (histogram.value ?? []).map((b) => ({
    label: b.binStart >= 7.5 ? 'M7.5+' : `M${b.binStart.toFixed(1)}`,
    value: b.count,
  })),
)

const severityMix = computed(() => {
  const pts = countedPoints.value
  const total = pts.reduce((s, p) => s + p.totalCount, 0)
  const danger = pts.reduce((s, p) => s + p.dangerCount, 0)
  return { total, danger, other: total - danger, pct: total ? Math.round((danger / total) * 100) : 0 }
})

// "vs normal": this week against the trailing daily average × 7, only when
// at least 14 days of real counting exist — otherwise say so.
const vsNormal = computed(() => {
  const k = props.kpis
  if (!k || k.baselineDays < 14) return null
  const perDay = k.count30d / k.baselineDays
  if (perDay <= 0) return null
  return { pct: Math.round(((k.count7d / 7) / perDay - 1) * 100), perDay }
})

const dangerShare = computed(() => {
  const k = props.kpis
  if (!k || k.count7d === 0) return null
  return Math.round((k.danger7d / k.count7d) * 100)
})

const countingSince = computed(() => {
  const f = firstCounted.value
  if (!f) return null
  const days = Math.floor((Date.now() - f.getTime()) / 86_400_000)
  return days < 28 ? f.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null
})

const k = props.hazard.kind
const c = props.hazard.category
const kpiSql = `select public.hazard_kpis('${k}', '${c}');
-- counts come from public.events_daily_rollup: each event is counted
-- once, when first ingested (trigger events_rollup_on_insert)`
const dailySql = computed(() => `select day, total_count, danger_count
from public.hazard_daily_counts('${k}', '${c}', ${props.days});`)
const monthlySql = computed(() => `select month, total_count, danger_count, source
from public.events_category_rollup
where kind = '${k}' and category = '${c}'
order by month desc
limit ${monthsN.value};`)
const histogramSql = computed(() => `select bin_start, bin_end, count
from public.hazard_magnitude_histogram(${histDays.value});
-- 0.5-magnitude bins over raw public.events (kind='seismic', category='earthquake')`)
const regionsSql = computed(() => `select region, count, danger_count, max_magnitude
from public.hazard_top_regions('${k}', '${c}', ${regionDays.value}, 8);
-- region = text after the last comma of each location label`)
</script>

<template>
  <div class="space-y-6">
    <!-- KPI tiles -->
    <div v-if="show('kpis')">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div class="rounded-xl border border-white/5 bg-surface-0/60 p-3">
          <p class="text-[10px] uppercase tracking-wider text-ink-muted/80">Last 7 days</p>
          <p class="num text-2xl font-semibold text-ink-primary mt-1">{{ kpis ? fmt(kpis.count7d) : '—' }}</p>
          <p class="text-[11px] text-ink-muted mt-0.5">{{ hazard.noun }}</p>
        </div>
        <div class="rounded-xl border border-white/5 bg-surface-0/60 p-3">
          <template v-if="hazard.showActiveNow">
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/80">Active right now</p>
            <p class="num text-2xl font-semibold text-ink-primary mt-1">{{ kpis ? fmt(kpis.activeNow) : '—' }}</p>
            <p class="text-[11px] text-ink-muted mt-0.5">not yet expired</p>
          </template>
          <template v-else>
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/80">Today (UTC)</p>
            <p class="num text-2xl font-semibold text-ink-primary mt-1">{{ kpis ? fmt(kpis.todayCount) : '—' }}</p>
            <p class="text-[11px] text-ink-muted mt-0.5">so far</p>
          </template>
        </div>
        <div class="rounded-xl border border-white/5 bg-surface-0/60 p-3">
          <template v-if="hazard.showMagnitude">
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/80">Largest, 7 days</p>
            <p class="num text-2xl font-semibold mt-1" :class="(kpis?.largest7d?.magnitude ?? 0) >= 5 ? 'text-danger' : 'text-ink-primary'">
              {{ kpis?.largest7d ? `M${kpis.largest7d.magnitude.toFixed(1)}` : '—' }}
            </p>
            <p class="text-[11px] text-ink-muted mt-0.5 truncate" :title="kpis?.largest7d?.place ?? ''">
              {{ kpis?.largest7d?.place ?? '' }}
            </p>
          </template>
          <template v-else>
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/80">Danger-severity</p>
            <p class="num text-2xl font-semibold text-danger mt-1">{{ dangerShare === null ? '—' : `${dangerShare}%` }}</p>
            <p class="text-[11px] text-ink-muted mt-0.5">of last 7 days</p>
          </template>
        </div>
        <div class="rounded-xl border border-white/5 bg-surface-0/60 p-3">
          <p class="text-[10px] uppercase tracking-wider text-ink-muted/80">Vs. normal</p>
          <template v-if="vsNormal">
            <p class="num text-2xl font-semibold mt-1" :class="vsNormal.pct > 15 ? 'text-caution' : 'text-ink-primary'">
              {{ vsNormal.pct > 0 ? '+' : '' }}{{ vsNormal.pct }}%
            </p>
            <p class="text-[11px] text-ink-muted mt-0.5">vs {{ kpis!.baselineDays }}-day avg ({{ vsNormal.perDay.toFixed(0) }}/day)</p>
          </template>
          <template v-else>
            <p class="text-sm font-medium text-ink-muted mt-2">Not enough history yet</p>
            <p class="text-[11px] text-ink-muted mt-0.5">needs 14+ days of counting</p>
          </template>
        </div>
      </div>
      <p class="text-ink-dim text-xs mt-2 flex flex-wrap gap-x-3 gap-y-1 items-center">
        <span v-if="kpisFetchedAt">Checked at {{ kpisFetchedAt.toLocaleTimeString() }}</span>
        <span v-if="countingSince" class="text-caution/90">Counting since {{ countingSince }}; history before then isn't available.</span>
        <span v-if="kpisError" class="text-danger">{{ LOAD_FAILED }}</span>
      </p>
      <SqlInterpretationPanel :query="kpiSql" label="View the SQL behind these numbers" source="public.hazard_kpis() — migration 0057." />
    </div>

    <!-- Daily bars -->
    <div v-if="show('daily')">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Per day, last {{ days }} days (UTC)</p>
      <CountBarChart
        :bars="dailyBars"
        :loading="dailyLoading"
        :empty-text="dailyError ? LOAD_FAILED : countingSince ? `Counting began ${countingSince} — bars will appear as events arrive.` : `No events in the last ${days} days.`"
      />
      <p class="text-ink-dim text-[11px] mt-1">Red = danger-severity share of each day.</p>
      <SqlInterpretationPanel :query="dailySql" source="public.events_daily_rollup via hazard_daily_counts()." />
    </div>

    <!-- Severity mix -->
    <div v-if="show('severity') && severityMix.total">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Severity mix, last {{ days }} days</p>
      <div class="h-3 rounded-full overflow-hidden flex bg-white/5" role="img"
           :aria-label="`${severityMix.pct}% danger-severity of ${severityMix.total} events`">
        <div class="bg-danger" :style="{ width: `${severityMix.pct}%` }" />
        <div class="bg-accent/60 flex-1" />
      </div>
      <p class="text-ink-muted text-xs mt-1.5">
        <span class="text-danger num">{{ fmt(severityMix.danger) }}</span> danger-severity ·
        <span class="num">{{ fmt(severityMix.other) }}</span> caution/safe ·
        {{ severityMix.pct }}% danger
      </p>
    </div>

    <!-- Monthly trend -->
    <div v-if="show('monthly')">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Per month, last {{ monthsN }} months</p>
      <CountBarChart :bars="monthlyBars" :loading="monthlyLoading" :empty-text="monthlyError ? LOAD_FAILED : 'No months recorded yet.'" />
      <p v-if="hasBackfill" class="text-ink-dim text-[11px] mt-1">
        Faded bars are backfilled from the official USGS catalog (same M2.5+ threshold); solid bars were counted live by TerraWatch.
      </p>
      <SqlInterpretationPanel :query="monthlySql" source="public.events_category_rollup — permanent, never pruned; `source` marks live vs backfilled months." />
    </div>

    <!-- Magnitude distribution -->
    <div v-if="show('magnitude') && hazard.showMagnitude">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Magnitude distribution, last {{ histDays }} days</p>
      <CountBarChart :bars="histogramBars" height="h-56" />
      <p class="text-ink-dim text-[11px] mt-1">
        Each step up in magnitude releases ~32× more energy and happens far less often — the falling right side is the Gutenberg–Richter law, visible in real data.
      </p>
      <SqlInterpretationPanel :query="histogramSql" source="public.events, raw rows (30-day retention)." />
    </div>

    <!-- Top regions -->
    <div v-if="show('regions') && regions && regions.length">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">{{ hazard.regionLabel }}, last {{ regionDays }} days</p>
      <ul class="divide-y divide-white/5 rounded-xl border border-white/5 bg-surface-0/40 text-sm">
        <li v-for="r in regions" :key="r.region" class="flex items-center justify-between gap-3 px-3 py-2">
          <span class="text-ink-primary truncate">{{ r.region }}</span>
          <span class="flex items-center gap-3 shrink-0 text-xs">
            <span v-if="r.maxMagnitude !== null" class="num text-ink-muted">max M{{ r.maxMagnitude.toFixed(1) }}</span>
            <span v-if="r.dangerCount" class="num text-danger">{{ r.dangerCount }} danger</span>
            <span class="num text-ink-primary font-medium w-10 text-right">{{ fmt(r.count) }}</span>
          </span>
        </li>
      </ul>
      <SqlInterpretationPanel :query="regionsSql" source="public.events, raw rows. Expired alerts are pruned, so for alerts this reflects currently-stored rows." />
    </div>
  </div>
</template>
