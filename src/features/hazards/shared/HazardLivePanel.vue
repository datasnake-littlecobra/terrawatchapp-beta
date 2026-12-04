<script setup lang="ts">
// Phase 12b — the "live numbers" block shared by every Hazard Hub: KPI
// tiles, a 30-day daily bar chart, a monthly trend, and (when relevant)
// magnitude distribution + top regions. All counts come from the
// count-once rollups (migration 0057), so they're exact rather than
// capped by a row limit. Each figure states its window and source.
import { computed, watch } from 'vue'
import CountBarChart, { type CountBar } from '@/ui/CountBarChart.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import {
  canUseEventsDb,
  fetchHazardKpis,
  fetchHazardDailyCounts,
  fetchCategoryRollupHistory,
  fetchMagnitudeHistogram,
  fetchTopRegions,
  type HazardKpis,
} from '@/services/events'

const props = withDefaults(defineProps<{
  kind: string
  category: string
  noun: string                 // plural, e.g. 'M2.5+ earthquakes' / 'flood alerts'
  months?: number
  showMagnitude?: boolean
  showActiveNow?: boolean      // for expiring kinds (NWS alerts)
  regionWindowDays?: number
  regionLabel?: string         // 'Top regions' / 'Most-alerted states'
}>(), {
  months: 12,
  showMagnitude: false,
  showActiveNow: false,
  regionWindowDays: 7,
  regionLabel: 'Top regions',
})

const empty = async <T,>(v: T) => v

const { data: kpis, loading: kpisLoading, error: kpisError, fetchedAt, refetch: refetchKpis } =
  useLiveAnchorQuery(() => canUseEventsDb() ? fetchHazardKpis(props.kind, props.category) : empty(null))
const { data: daily, loading: dailyLoading, error: dailyError, refetch: refetchDaily } =
  useLiveAnchorQuery(() => canUseEventsDb() ? fetchHazardDailyCounts(props.kind, props.category, 30) : empty(null))
const { data: monthly, loading: monthlyLoading, error: monthlyError } =
  useLiveAnchorQuery(() => canUseEventsDb() ? fetchCategoryRollupHistory(props.category, props.months, props.kind) : empty([]))

// A failed fetch must never read as "zero events".
const LOAD_FAILED = "Couldn't load this data right now — try Refresh."
const { data: histogram } =
  useLiveAnchorQuery(() => canUseEventsDb() && props.showMagnitude ? fetchMagnitudeHistogram(7) : empty([]))
const { data: regions } =
  useLiveAnchorQuery(() => canUseEventsDb() ? fetchTopRegions(props.kind, props.category, props.regionWindowDays, 8) : empty([]))

const emit = defineEmits<{ kpis: [HazardKpis] }>()
watch(kpis, (k) => { if (k) emit('kpis', k) })

defineExpose({ refresh: () => { void refetchKpis(); void refetchDaily() } })

const fmt = (n: number) => n.toLocaleString()
const shortDay = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const shortMonth = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' })

// Weather daily history only began accruing when migration 0057 landed;
// before firstCountedDay the series is "not counted", not "zero".
const firstCounted = computed(() => daily.value?.firstCountedDay ?? kpis.value?.firstCountedDay ?? null)

const dailyBars = computed<CountBar[]>(() => {
  const pts = daily.value?.points ?? []
  const first = firstCounted.value
  return pts
    .filter((p) => !first || p.day >= first)
    .map((p) => ({ label: shortDay(p.day), value: p.totalCount, danger: p.dangerCount }))
})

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

// "vs normal": this week against the trailing daily average × 7, only when
// at least 14 days of real counting exist — otherwise say so.
const vsNormal = computed(() => {
  const k = kpis.value
  if (!k || k.baselineDays < 14) return null
  const perDay = k.count30d / k.baselineDays
  if (perDay <= 0) return null
  const pct = Math.round(((k.count7d / 7) / perDay - 1) * 100)
  return { pct, perDay }
})

const dangerShare = computed(() => {
  const k = kpis.value
  if (!k || k.count7d === 0) return null
  return Math.round((k.danger7d / k.count7d) * 100)
})

const countingSince = computed(() => {
  const f = firstCounted.value
  if (!f) return null
  const days = Math.floor((Date.now() - f.getTime()) / 86_400_000)
  return days < 28 ? f.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null
})

const kpiSql = `select public.hazard_kpis('${props.kind}', '${props.category}');
-- counts come from public.events_daily_rollup: each event is counted
-- once, when first ingested (trigger events_rollup_on_insert)`

const dailySql = `select day, total_count, danger_count
from public.hazard_daily_counts('${props.kind}', '${props.category}', 30);`

const monthlySql = `select month, total_count, danger_count, source
from public.events_category_rollup
where kind = '${props.kind}' and category = '${props.category}'
order by month desc
limit ${props.months};`

const histogramSql = `select bin_start, bin_end, count
from public.hazard_magnitude_histogram(7);
-- 0.5-magnitude bins over raw public.events (kind='seismic', category='earthquake')`

const regionsSql = `select region, count, danger_count, max_magnitude
from public.hazard_top_regions('${props.kind}', '${props.category}', ${props.regionWindowDays}, 8);
-- region = text after the last comma of each location label`
</script>

<template>
  <div class="space-y-6">
    <!-- KPI tiles -->
    <div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div class="rounded-xl border border-white/5 bg-surface-0/60 p-3">
          <p class="text-[10px] uppercase tracking-wider text-ink-muted/80">Last 7 days</p>
          <p class="num text-2xl font-semibold text-ink-primary mt-1">{{ kpis ? fmt(kpis.count7d) : '—' }}</p>
          <p class="text-[11px] text-ink-muted mt-0.5">{{ noun }}</p>
        </div>
        <div class="rounded-xl border border-white/5 bg-surface-0/60 p-3">
          <template v-if="showActiveNow">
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
          <template v-if="showMagnitude">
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
        <span v-if="fetchedAt">Checked at {{ fetchedAt.toLocaleTimeString() }}</span>
        <span v-if="countingSince" class="text-caution/90">Counting since {{ countingSince }}; history before then isn't available.</span>
        <span v-if="kpisLoading">Refreshing…</span>
        <span v-if="kpisError" class="text-danger">{{ LOAD_FAILED }}</span>
      </p>
      <SqlInterpretationPanel :query="kpiSql" label="View the SQL behind these numbers" source="public.hazard_kpis() — migration 0057." />
    </div>

    <!-- Daily bars -->
    <div>
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Per day, last 30 days (UTC)</p>
      <CountBarChart
        :bars="dailyBars"
        :loading="dailyLoading"
        :empty-text="dailyError ? LOAD_FAILED : countingSince ? `Counting began ${countingSince} — bars will appear as events arrive.` : 'No events in the last 30 days.'"
      />
      <p class="text-ink-dim text-[11px] mt-1">Red = danger-severity share of each day.</p>
      <SqlInterpretationPanel :query="dailySql" source="public.events_daily_rollup via hazard_daily_counts()." />
    </div>

    <!-- Monthly trend -->
    <div>
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Per month, last {{ months }} months</p>
      <CountBarChart :bars="monthlyBars" :loading="monthlyLoading" :empty-text="monthlyError ? LOAD_FAILED : 'No months recorded yet.'" />
      <p v-if="hasBackfill" class="text-ink-dim text-[11px] mt-1">
        Faded bars are backfilled from the official USGS catalog (same M2.5+ threshold); solid bars were counted live by TerraWatch.
      </p>
      <SqlInterpretationPanel :query="monthlySql" source="public.events_category_rollup — permanent, never pruned; `source` marks live vs backfilled months." />
    </div>

    <!-- Magnitude distribution -->
    <div v-if="showMagnitude">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Magnitude distribution, last 7 days</p>
      <CountBarChart :bars="histogramBars" height="h-56" />
      <p class="text-ink-dim text-[11px] mt-1">
        Each step up in magnitude releases ~32× more energy and happens far less often — the falling right side is the Gutenberg–Richter law, visible in this week's real data.
      </p>
      <SqlInterpretationPanel :query="histogramSql" source="public.events, raw rows (30-day retention)." />
    </div>

    <!-- Top regions -->
    <div v-if="regions && regions.length">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">{{ regionLabel }}, last {{ regionWindowDays }} days</p>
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
