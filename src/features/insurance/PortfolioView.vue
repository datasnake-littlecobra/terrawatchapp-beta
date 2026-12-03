<script setup lang="ts">
// TerraWatch / DataSnake — Module 5: Portfolio Risk Aggregation.
//
// Distribution of risk across the portfolio, exposure-vs-risk scatter
// to surface mispriced policies, peril × region concentration heatmap,
// accumulation zones — the 80/20 view: what fraction of policies drive
// what fraction of CAT. Phase 9 rebuild: reads a signed-in tenant's real
// uploaded policy book (public.policies, joined to real FEMA NRI risk
// scores) instead of PORTFOLIO_POLICIES mock. Shows an honest empty
// state before any book is uploaded — never falls back to mock numbers.

import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, ScatterChart, HeatmapChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, VisualMapComponent } from 'echarts/components'
import VChart from 'vue-echarts'
import Card from '@/ui/Card.vue'
import InsuranceTabStrip from './components/InsuranceTabStrip.vue'
import MetricInfoPanel from '@/ui/MetricInfoPanel.vue'
import { useMeta } from '@/composables/useMeta'
import { fmtUsd, type Peril } from '@/data/insurance-mock'
import { fetchMyTenants, type Tenant } from '@/services/tenants'
import { fetchTenantPoliciesWithRisk, type PolicyWithRisk } from '@/services/policies'

use([CanvasRenderer, BarChart, ScatterChart, HeatmapChart, GridComponent, TooltipComponent, LegendComponent, VisualMapComponent])

useMeta(() => ({
  title:       'Portfolio Risk — Insurance Intelligence',
  description: 'Distribution, exposure scatter, peril concentration, and accumulation zones across your uploaded insurance portfolio.',
}))

// ---------- Tenant + policy loading ------------------------------------

const tenants          = ref<Tenant[]>([])
const selectedTenantId = ref<string | null>(null)
const policies         = ref<PolicyWithRisk[]>([])
const loading          = ref(true)
const loadError        = ref<string | null>(null)

const selectedTenant = computed(() => tenants.value.find((t) => t.id === selectedTenantId.value) ?? null)

async function loadPolicies(tenantId: string) {
  loading.value = true
  loadError.value = null
  try {
    policies.value = await fetchTenantPoliciesWithRisk(tenantId)
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Failed to load policies.'
    policies.value = []
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  try {
    tenants.value = await fetchMyTenants()
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Failed to load your tenants.'
    loading.value = false
    return
  }
  if (tenants.value.length) {
    selectedTenantId.value = tenants.value[0]!.id
    await loadPolicies(selectedTenantId.value)
  } else {
    loading.value = false
  }
})

watch(selectedTenantId, (id) => { if (id) void loadPolicies(id) })

// ---------- Risk-joined / classified rows ------------------------------
// Only policies whose county_fips matched a real FEMA NRI row carry a
// risk_score — rows without a match are counted in total exposure but
// excluded from every risk-based chart below rather than guessed at.

const PERIL_LIST: Peril[] = ['flood', 'seismic', 'wind', 'wildfire', 'surge']

// Industry-typical rate-on-line heuristic (same convention already
// shown on /insurance/verdict and /insurance/underwriting): fair
// premium ≈ exposure × 1.2% × (risk_score / 50). This is a calibrated
// estimate for flagging likely mispricing, not a certified rate filing
// — the Pricing accuracy / Underpricing panels below say so explicitly.
const LOAD_FACTOR = 1.5
function fairPremium(exposureUsd: number, riskScore: number): number {
  return exposureUsd * 0.012 * (riskScore / 50)
}

interface EconRow {
  id: string; region: string; exposureUsd: number; riskScore: number; premiumUsd: number
  fair: number; classified: 'underpriced' | 'overpriced' | 'priced_correctly'
}

const riskRows = computed(() => policies.value.filter((p): p is PolicyWithRisk & { riskScore: number } => p.riskScore != null))

const econRows = computed<EconRow[]>(() =>
  riskRows.value
    .filter((p) => p.premiumUsd != null)
    .map((p) => {
      const fair = fairPremium(p.exposureUsd, p.riskScore)
      const premiumUsd = p.premiumUsd!
      const classified: EconRow['classified'] =
        premiumUsd < fair * 0.9 ? 'underpriced' : premiumUsd > fair * 1.1 ? 'overpriced' : 'priced_correctly'
      return { id: p.policyIdExternal, region: p.region, exposureUsd: p.exposureUsd, riskScore: p.riskScore, premiumUsd, fair, classified }
    }),
)

// ---------- KPI cards ---------------------------------------------------

const totalExposure = computed(() => policies.value.reduce((s, p) => s + p.exposureUsd, 0))

const highRiskFrac = computed(() => {
  const rows = riskRows.value
  const high = rows.filter((p) => p.riskScore >= 70)
  const totalExp = rows.reduce((s, p) => s + p.exposureUsd, 0) || 1
  return {
    pctOfPolicies: rows.length ? high.length / rows.length : 0,
    exposure:      high.reduce((s, p) => s + p.exposureUsd, 0),
    pctOfExposure: high.reduce((s, p) => s + p.exposureUsd, 0) / totalExp,
  }
})

const mispriced = computed(() => {
  const rows = econRows.value
  const under = rows.filter((p) => p.classified === 'underpriced')
  const over  = rows.filter((p) => p.classified === 'overpriced')
  return {
    underPct: rows.length ? under.length / rows.length : 0,
    overPct:  rows.length ? over.length / rows.length : 0,
  }
})

const totalUnderpricingGap = computed(() =>
  econRows.value
    .filter((p) => p.classified === 'underpriced')
    .reduce((s, p) => s + Math.max(0, p.fair - p.premiumUsd), 0),
)

// ---------- Distribution bar chart --------------------------------------

const distOption = computed(() => {
  const buckets = ['<30', '30-40', '40-50', '50-60', '60-70', '70-80', '80+']
  const counts = [0, 0, 0, 0, 0, 0, 0]
  const expSums = [0, 0, 0, 0, 0, 0, 0]
  for (const p of riskRows.value) {
    const i = Math.min(6, Math.max(0, Math.floor((p.riskScore - 20) / 10)))
    counts[i]!++
    expSums[i]! += p.exposureUsd
  }
  return {
    backgroundColor: 'transparent',
    grid: { left: 56, right: 60, top: 16, bottom: 36 },
    legend: { textStyle: { color: '#8A97B1' }, top: 0, show: false },
    tooltip: {
      trigger: 'axis',
      formatter: (p: Array<{ axisValueLabel: string }>) => {
        const idx = buckets.indexOf(p[0]?.axisValueLabel ?? '')
        return `<b>${buckets[idx]}</b> risk<br/>Policies: ${counts[idx]}<br/>Exposure: ${fmtUsd(expSums[idx] ?? 0)}`
      },
    },
    xAxis: {
      type: 'category', data: buckets, name: 'Risk score',
      nameLocation: 'middle', nameGap: 30,
      nameTextStyle: { color: '#8A97B1', fontSize: 10 },
      axisLabel: { color: '#8A97B1' },
      axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
    },
    yAxis: [
      { type: 'value', name: '# Policies', position: 'left', nameTextStyle: { color: '#8A97B1', fontSize: 10 }, axisLabel: { color: '#8A97B1' }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } } },
      { type: 'value', name: 'Exposure', position: 'right', nameTextStyle: { color: '#8A97B1', fontSize: 10 }, axisLabel: { color: '#8A97B1', formatter: (v: number) => fmtUsd(v) }, splitLine: { show: false } },
    ],
    series: [
      { name: 'Policies', type: 'bar', data: counts.map((v, i) => ({ value: v, itemStyle: { color: i < 2 ? '#3DDC97' : i < 5 ? '#F5B74A' : '#FF6B6B' } })), barWidth: 22 },
      { name: 'Exposure', type: 'line', yAxisIndex: 1, data: expSums, symbol: 'circle', symbolSize: 7, lineStyle: { color: '#3FA9F5', width: 2 }, itemStyle: { color: '#3FA9F5' } },
    ],
  }
})

// ---------- Exposure-vs-risk scatter ------------------------------------

const scatterOption = computed(() => {
  const points = econRows.value.map((p) => ({
    value: [p.riskScore, p.exposureUsd, p.id, p.region, p.classified],
    itemStyle: { color: p.classified === 'underpriced' ? '#FF6B6B' : p.classified === 'overpriced' ? '#3DDC97' : '#3FA9F5', opacity: 0.7 },
  }))
  return {
    backgroundColor: 'transparent',
    grid: { left: 70, right: 16, top: 32, bottom: 50 },
    tooltip: {
      formatter: (p: { data: { value: [number, number, string, string, string] } }) => {
        const [score, exp, id, region, cls] = p.data.value
        return `<b>${id}</b><br/>${region}<br/>Risk: <b>${score}</b><br/>Exposure: <b>${fmtUsd(exp)}</b><br/>${cls.replace('_', ' ')}`
      },
    },
    legend: { textStyle: { color: '#8A97B1' }, top: 0, data: ['Underpriced', 'Priced correctly', 'Overpriced'] },
    xAxis: { type: 'value', name: 'Risk score', min: 0, max: 100, nameLocation: 'middle', nameGap: 30, nameTextStyle: { color: '#8A97B1', fontSize: 10 }, axisLabel: { color: '#8A97B1' }, axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } } },
    yAxis: { type: 'value', name: 'Exposure', nameLocation: 'middle', nameGap: 50, nameTextStyle: { color: '#8A97B1', fontSize: 10 }, axisLabel: { color: '#8A97B1', formatter: (v: number) => fmtUsd(v) }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } } },
    series: [
      { name: 'Underpriced',      type: 'scatter', data: points.filter((p) => p.value[4] === 'underpriced'),      symbolSize: 11 },
      { name: 'Priced correctly', type: 'scatter', data: points.filter((p) => p.value[4] === 'priced_correctly'), symbolSize: 9 },
      { name: 'Overpriced',       type: 'scatter', data: points.filter((p) => p.value[4] === 'overpriced'),       symbolSize: 9 },
    ],
  }
})

// ---------- Peril × region heatmap --------------------------------------

const heatmapOption = computed(() => {
  const regions = Array.from(new Set(riskRows.value.map((p) => p.region))).sort()
  const data: Array<[number, number, number]> = []
  for (let r = 0; r < regions.length; r++) {
    for (let pi = 0; pi < PERIL_LIST.length; pi++) {
      const region = regions[r]; const peril = PERIL_LIST[pi]
      if (!region || !peril) continue
      const exp = riskRows.value
        .filter((p) => p.region === region && p.perils.includes(peril))
        .reduce((s, p) => s + p.exposureUsd, 0)
      data.push([pi, r, exp])
    }
  }
  const max = Math.max(...data.map((d) => d[2]), 1)
  return {
    backgroundColor: 'transparent',
    grid: { left: 130, right: 16, top: 30, bottom: 30, containLabel: false },
    tooltip: { position: 'top', formatter: (p: { data: [number, number, number] }) => `<b>${regions[p.data[1]]}</b><br/>${PERIL_LIST[p.data[0]]}: ${fmtUsd(p.data[2])}` },
    visualMap: { min: 0, max, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#0B1220', '#3FA9F5', '#FF6B6B'] }, textStyle: { color: '#8A97B1' } },
    xAxis: { type: 'category', data: PERIL_LIST, axisLabel: { color: '#8A97B1' }, splitArea: { show: true, areaStyle: { color: ['rgba(255,255,255,0.02)', 'rgba(255,255,255,0)'] } } },
    yAxis: { type: 'category', data: regions, axisLabel: { color: '#8A97B1' } },
    series: [{ type: 'heatmap', data, label: { show: false }, itemStyle: { borderColor: 'rgba(0,0,0,0.4)', borderWidth: 1 } }],
  }
})

// ---------- EAL vs Premium fairness scatter -----------------------------
// Each policy plotted as (fair-premium estimate, premium charged). The
// diagonal is the heuristic fair-pricing line described above. Dots
// below it are the "likely underpriced" cohort.

const fairnessOption = computed(() => {
  const points = econRows.value
  const fairMax = Math.max(...points.map((p) => p.fair), 1)
  const fairLine = [{ value: [0.01, 0.01 * LOAD_FACTOR] }, { value: [fairMax * 1.05, fairMax * 1.05] }]
  return {
    backgroundColor: 'transparent',
    grid: { left: 70, right: 16, top: 32, bottom: 50 },
    legend: { textStyle: { color: '#8A97B1' }, top: 0, data: ['Fair-pricing estimate', 'Underpriced', 'Priced correctly', 'Overpriced'] },
    tooltip: {
      formatter: (p: { data: { value: [number, number]; policy_id?: string; region?: string; classified?: string } }) => {
        const v = p.data.value; if (!v) return ''
        const id = p.data.policy_id; if (!id) return ''
        const r = p.data.region; const c = p.data.classified
        const gap = v[1] - v[0]
        return `<b>${id}</b><br/>${r}<br/>Fair estimate: <b>${fmtUsd(v[0])}</b><br/>Premium: <b>${fmtUsd(v[1])}</b><br/>Gap: ${gap >= 0 ? '+' : ''}${fmtUsd(gap)} (${c})`
      },
    },
    xAxis: { type: 'log', name: 'Fair-pricing estimate', nameLocation: 'middle', nameGap: 32, nameTextStyle: { color: '#8A97B1', fontSize: 10 }, axisLabel: { color: '#8A97B1', formatter: (v: number) => fmtUsd(v) }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } } },
    yAxis: { type: 'log', name: 'Premium charged', nameLocation: 'middle', nameGap: 54, nameTextStyle: { color: '#8A97B1', fontSize: 10 }, axisLabel: { color: '#8A97B1', formatter: (v: number) => fmtUsd(v) }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } } },
    series: [
      { name: 'Fair-pricing estimate', type: 'line', data: fairLine, smooth: false, symbol: 'none', lineStyle: { color: '#8A97B1', type: 'dashed', width: 1.5 } },
      { name: 'Underpriced', type: 'scatter', symbolSize: 11, data: points.filter((p) => p.classified === 'underpriced').map((p) => ({ value: [p.fair, p.premiumUsd], policy_id: p.id, region: p.region, classified: p.classified })), itemStyle: { color: '#FF6B6B', opacity: 0.75 } },
      { name: 'Priced correctly', type: 'scatter', symbolSize: 9, data: points.filter((p) => p.classified === 'priced_correctly').map((p) => ({ value: [p.fair, p.premiumUsd], policy_id: p.id, region: p.region, classified: p.classified })), itemStyle: { color: '#3FA9F5', opacity: 0.65 } },
      { name: 'Overpriced', type: 'scatter', symbolSize: 9, data: points.filter((p) => p.classified === 'overpriced').map((p) => ({ value: [p.fair, p.premiumUsd], policy_id: p.id, region: p.region, classified: p.classified })), itemStyle: { color: '#3DDC97', opacity: 0.65 } },
    ],
  }
})

// ---------- Accumulation zones -------------------------------------------

const accumZones = computed(() => {
  const map = new Map<string, { region: string; count: number; exposure: number }>()
  for (const p of riskRows.value) {
    if (p.riskScore < 70) continue
    const cur = map.get(p.region) ?? { region: p.region, count: 0, exposure: 0 }
    cur.count += 1
    cur.exposure += p.exposureUsd
    map.set(p.region, cur)
  }
  return [...map.values()].sort((a, b) => b.exposure - a.exposure).slice(0, 6)
})
</script>

<template>
  <div>
    <InsuranceTabStrip />

    <div class="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <header class="flex items-start justify-between gap-3 mb-5 flex-wrap">
        <div>
          <p class="text-ink-muted text-xs tracking-widest uppercase">Module · Portfolio</p>
          <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary mt-1">
            Portfolio risk aggregation
          </h1>
          <p class="text-ink-muted text-sm sm:text-base mt-2 max-w-2xl">
            Your uploaded policy book, rolled up by region × peril, with
            concentration and a fair-pricing heuristic — the 3% that
            usually drives 50% of CAT exposure.
          </p>
        </div>
        <select
          v-if="tenants.length > 1"
          v-model="selectedTenantId"
          class="text-sm rounded-lg border border-white/10 bg-surface-1 px-3 py-1.5 text-ink-primary"
        >
          <option v-for="t in tenants" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select>
      </header>

      <p v-if="loading" class="text-ink-muted text-sm py-12 text-center">Loading your portfolio…</p>
      <p v-else-if="loadError" class="text-danger text-sm py-12 text-center">{{ loadError }}</p>

      <!-- Honest empty state: no tenant or no policies yet — no mock fallback -->
      <Card v-else-if="!selectedTenant" padded class="text-center py-10">
        <p class="text-ink-primary font-semibold mb-2">No policy book yet</p>
        <p class="text-ink-muted text-sm max-w-md mx-auto mb-4">
          Upload a CSV of your policies to see real distribution, pricing,
          and concentration analytics here. Nothing is shown until you do
          — there's no demo data on this page.
        </p>
        <RouterLink
          to="/insurance/portfolio/upload"
          class="inline-flex text-sm px-4 py-2 rounded-full border border-accent/40 text-accent hover:bg-accent/[0.08] transition-colors"
        >Upload your policy book →</RouterLink>
      </Card>

      <Card v-else-if="!policies.length" padded class="text-center py-10">
        <p class="text-ink-primary font-semibold mb-2">{{ selectedTenant.name }} has no policies yet</p>
        <p class="text-ink-muted text-sm max-w-md mx-auto mb-4">
          Upload a CSV to populate this dashboard with your own book.
        </p>
        <RouterLink
          to="/insurance/portfolio/upload"
          class="inline-flex text-sm px-4 py-2 rounded-full border border-accent/40 text-accent hover:bg-accent/[0.08] transition-colors"
        >Upload your policy book →</RouterLink>
      </Card>

      <template v-else>
        <div class="flex justify-end mb-3">
          <RouterLink
            to="/insurance/portfolio/upload"
            class="text-xs px-3 py-1.5 rounded-full border border-accent/40 text-accent hover:bg-accent/[0.08] transition-colors whitespace-nowrap"
          >Upload more / update book →</RouterLink>
        </div>

        <!-- KPIs -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 mb-5">
          <div class="rounded-2xl border border-white/5 bg-surface-1 p-3 sm:p-4">
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/70">Total exposure</p>
            <p class="num text-2xl font-semibold text-ink-primary mt-1">{{ fmtUsd(totalExposure) }}</p>
          </div>
          <div class="rounded-2xl border border-danger/30 bg-danger/[0.05] p-3 sm:p-4">
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/70">% high-risk</p>
            <p class="num text-2xl font-semibold text-danger mt-1">{{ (highRiskFrac.pctOfPolicies * 100).toFixed(1) }}%</p>
            <p class="text-[10px] text-ink-muted/70 num mt-0.5">
              drives <span class="text-ink-muted">{{ (highRiskFrac.pctOfExposure * 100).toFixed(0) }}%</span> of exposure
            </p>
          </div>
          <div class="rounded-2xl border border-caution/30 bg-caution/[0.05] p-3 sm:p-4">
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/70">% mispriced (est.)</p>
            <p class="num text-2xl font-semibold text-caution mt-1">{{ ((mispriced.underPct + mispriced.overPct) * 100).toFixed(0) }}%</p>
            <p class="text-[10px] text-ink-muted/70 mt-0.5">
              <span class="text-danger">{{ (mispriced.underPct * 100).toFixed(0) }}%</span> under /
              <span class="text-safe">{{ (mispriced.overPct * 100).toFixed(0) }}%</span> over
            </p>
          </div>
          <div class="rounded-2xl border border-accent/30 bg-accent/[0.05] p-3 sm:p-4">
            <p class="text-[10px] uppercase tracking-wider text-ink-muted/70">Underpricing gap (est.)</p>
            <p class="num text-2xl font-semibold text-accent mt-1">+{{ fmtUsd(totalUnderpricingGap) }}</p>
            <p class="text-[10px] text-ink-muted/70 mt-0.5">heuristic, not a rate filing</p>
          </div>
        </div>

        <Card padded class="mb-3">
          <p class="text-ink-muted text-xs leading-relaxed">
            "Mispriced" and "underpricing gap" come from a rate-on-line
            heuristic (fair premium ≈ exposure × 1.2% × risk/50) — the
            same convention shown on Risk Verdict and Underwriting. It's
            a calibrated estimate for flagging likely mispricing, not a
            certified actuarial opinion.
          </p>
          <MetricInfoPanel id="portfolio.kpi-strip" standalone />
        </Card>

        <!-- 80/20 callout -->
        <Card padded class="border-accent/30 bg-accent/[0.04] mb-3">
          <div class="flex items-start gap-3">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" class="w-5 h-5 text-accent shrink-0 mt-0.5">
              <path d="M3 3v18h18M7 14l4-4 4 4 5-7"/>
            </svg>
            <p class="text-sm text-ink-primary">
              <span class="num text-accent">{{ (highRiskFrac.pctOfPolicies * 100).toFixed(1) }}%</span>
              of your portfolio accounts for
              <span class="num text-accent">{{ (highRiskFrac.pctOfExposure * 100).toFixed(0) }}%</span>
              of modeled CAT exposure
              (<span class="num">{{ fmtUsd(highRiskFrac.exposure) }}</span>).
              That's where to focus pricing-model improvements first.
            </p>
          </div>
          <MetricInfoPanel id="portfolio.eighty-twenty" />
        </Card>

        <!-- Distribution chart -->
        <Card padded>
          <h2 class="text-base font-semibold text-ink-primary mb-1">Risk distribution</h2>
          <p class="text-ink-muted text-xs mb-2">Policy count (bars) and aggregated exposure (line) per risk-score bucket.</p>
          <VChart :option="distOption" autoresize style="height: 300px;" />
          <MetricInfoPanel id="portfolio.distribution" />
        </Card>

        <!-- Scatter + heatmap row -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 mt-3">
          <Card padded>
            <h2 class="text-base font-semibold text-ink-primary mb-1">Pricing accuracy (estimated)</h2>
            <p class="text-ink-muted text-xs mb-2">Each dot is a policy. Red = likely underpriced by the heuristic above.</p>
            <VChart :option="scatterOption" autoresize style="height: 320px;" />
            <MetricInfoPanel id="portfolio.pricing-scatter" />
          </Card>

          <Card padded>
            <h2 class="text-base font-semibold text-ink-primary mb-1">Peril × region concentration</h2>
            <p class="text-ink-muted text-xs mb-2">Cell shading = exposure where this region carries this peril.</p>
            <VChart :option="heatmapOption" autoresize style="height: 360px;" />
            <MetricInfoPanel id="portfolio.heatmap" />
          </Card>
        </div>

        <!-- Underpricing-gap callout + fairness scatter -->
        <Card padded class="mt-3 border-danger/30 bg-danger/[0.03]">
          <div class="flex items-start gap-3 mb-2">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" class="w-5 h-5 text-danger shrink-0 mt-0.5">
              <circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/>
            </svg>
            <div class="flex-1">
              <h2 class="text-base font-semibold text-ink-primary">
                Estimated underpricing gap:
                <span class="text-danger num">{{ fmtUsd(totalUnderpricingGap) }}/yr</span>
              </h2>
              <p class="text-ink-muted text-sm mt-1">
                Sum of (fair estimate − actual premium) across policies
                the heuristic flags as underpriced. The dashed diagonal
                below is the fair-pricing line; dots below it are the
                estimated gap.
              </p>
            </div>
          </div>
          <VChart :option="fairnessOption" autoresize style="height: 360px;" />
          <MetricInfoPanel id="portfolio.fairness-scatter" />
        </Card>

        <!-- Accumulation zones -->
        <Card padded class="mt-3">
          <h2 class="text-base font-semibold text-ink-primary mb-2">Accumulation zones (high-risk)</h2>
          <ul v-if="accumZones.length" class="divide-y divide-white/5 text-sm">
            <li v-for="z in accumZones" :key="z.region" class="py-2 flex items-baseline justify-between gap-3">
              <span class="text-ink-primary">{{ z.region }}</span>
              <div class="flex items-baseline gap-4 text-xs text-ink-muted">
                <span><span class="num text-ink-primary">{{ z.count }}</span> policies</span>
                <span><span class="num text-ink-primary">{{ fmtUsd(z.exposure) }}</span> exposure</span>
              </div>
            </li>
          </ul>
          <p v-else class="text-ink-muted/70 text-sm">No policies currently score 70+ risk.</p>
          <MetricInfoPanel id="portfolio.accumulation-zones" />
        </Card>
      </template>
    </div>
  </div>
</template>
