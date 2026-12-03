<script setup lang="ts">
// TerraWatch / DataSnake — Module 1: Location Risk Verdict.
//
// "Search a county, get a risk score + premium recommendation in
// <3 seconds." Previously read RISK_VERDICTS, a hand-written mock of
// ~11 fictional cities with fabricated "DataSnake sensor" narrative.
// Phase 9 rebuild: wired to the real insurance_risk_verdict RPC — real
// FEMA NRI baseline + a real live cross-reference against public.events
// in the matched state. FEMA NRI is county-level, not address-level, so
// the search box searches real county/state names instead.

import { onMounted, ref } from 'vue'
import Card from '@/ui/Card.vue'
import InsuranceTabStrip from './components/InsuranceTabStrip.vue'
import RiskMeter from './components/RiskMeter.vue'
import PerilBars from './components/PerilBars.vue'
import MetricInfoPanel from '@/ui/MetricInfoPanel.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import { useMeta } from '@/composables/useMeta'
import {
  searchCounties, fetchRiskVerdict,
  type CountySearchResult, type RiskVerdict,
} from '@/services/insurance'

useMeta(() => ({
  title:       'Risk Verdict — Insurance Intelligence',
  description: 'Search a county, get a real DataSnake risk score, premium multiplier, and the FEMA NRI + live-event factors behind it — built for underwriters and reinsurers.',
}))

const query = ref('')
const suggestions = ref<CountySearchResult[]>([])
const searching = ref(false)
const selected = ref<RiskVerdict | null>(null)
const loadingVerdict = ref(false)
const loadError = ref<string | null>(null)

let searchTimer: ReturnType<typeof setTimeout> | undefined

function onQueryInput() {
  if (searchTimer) clearTimeout(searchTimer)
  const q = query.value.trim()
  if (q.length < 2) { suggestions.value = []; return }
  searchTimer = setTimeout(async () => {
    searching.value = true
    try {
      suggestions.value = await searchCounties(q, 8)
    } catch {
      suggestions.value = []
    } finally {
      searching.value = false
    }
  }, 250)
}

async function pick(c: CountySearchResult) {
  query.value = ''
  suggestions.value = []
  loadingVerdict.value = true
  loadError.value = null
  try {
    selected.value = await fetchRiskVerdict(c.countyFips)
    if (!selected.value) loadError.value = 'No risk data for that county.'
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Failed to load verdict.'
  } finally {
    loadingVerdict.value = false
  }
}

onMounted(() => {
  // Miami-Dade, FL — a real, verified-live example to populate the page
  // before a user searches. Not a default "best" or "worst" pick, just
  // a well-known coastal county with non-trivial FEMA NRI data.
  void pick({ countyFips: '12086', state: 'Florida', countyName: 'Miami-Dade', riskScore: null })
})

const verdictTone = (label: string) => {
  if (label === 'HIGH' || label === 'CRITICAL') return 'danger'
  if (label === 'ELEVATED' || label === 'MODERATE') return 'caution'
  return 'safe'
}

function lastUpdatedRel(d: Date): string {
  const ms = Date.now() - d.getTime()
  const m = Math.floor(ms / 60_000)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const days = Math.floor(h / 24)
  return `${days}d ago`
}

const verdictSql = `select public.insurance_risk_verdict(county_fips)
from public.fema_nri
where county_fips = $1;`
</script>

<template>
  <div>
    <InsuranceTabStrip />

    <div class="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <header class="mb-5">
        <p class="text-ink-muted text-xs tracking-widest uppercase">Module · Risk Verdict</p>
        <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary mt-1">
          County-level underwriting verdict
        </h1>
        <p class="text-ink-muted text-sm sm:text-base mt-2 max-w-2xl">
          Search a US county. Returns a composite risk score from FEMA's
          National Risk Index, a premium multiplier, and any real elevated
          event (quake, storm, wildfire) active in that state right now.
        </p>
      </header>

      <!-- Search box -->
      <div class="relative mb-6">
        <input
          v-model="query"
          type="text"
          placeholder="e.g. Miami-Dade, Harris, Los Angeles, Florida…"
          class="w-full rounded-xl border border-white/10 bg-surface-1 px-4 py-3 text-ink-primary placeholder:text-ink-muted/60 focus:outline-none focus:border-accent/40 focus:ring-1 focus:ring-accent/40"
          aria-label="Search for a county or state"
          @input="onQueryInput"
        />
        <ul
          v-if="query.trim().length >= 2"
          class="absolute z-10 mt-1 w-full max-h-72 overflow-auto rounded-xl border border-white/10 bg-surface-1 shadow-xl divide-y divide-white/5"
        >
          <li v-if="searching" class="px-4 py-3 text-ink-muted text-sm">Searching…</li>
          <li v-else-if="!suggestions.length" class="px-4 py-3 text-ink-muted text-sm">
            No matching county — try a county or state name.
          </li>
          <li v-for="c in suggestions" :key="c.countyFips">
            <button
              class="w-full text-left px-4 py-2.5 hover:bg-white/5 flex items-center justify-between gap-3"
              @click="pick(c)"
            >
              <span class="text-ink-primary">{{ c.countyName }}, {{ c.state }}</span>
              <span v-if="c.riskScore != null" class="num text-xs text-ink-muted">{{ Math.round(c.riskScore) }}/100</span>
            </button>
          </li>
        </ul>
      </div>

      <p v-if="loadingVerdict" class="text-ink-muted text-sm py-8 text-center">Loading verdict…</p>
      <p v-else-if="loadError" class="text-danger text-sm py-8 text-center">{{ loadError }}</p>

      <!-- Verdict layout -->
      <div v-else-if="selected" class="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5">
        <!-- Left: meter + verdict -->
        <Card padded>
          <div class="flex flex-col items-center text-center">
            <RiskMeter :score="selected.riskScore" :sublabel="selected.riskLabel" />
            <p class="text-[10px] uppercase tracking-widest text-ink-muted/60 mt-4">
              {{ selected.matchedCounty.name }}, {{ selected.matchedCounty.state }}
            </p>
            <p
              class="text-sm font-semibold mt-1.5"
              :class="{
                'text-danger':  verdictTone(selected.riskLabel) === 'danger',
                'text-caution': verdictTone(selected.riskLabel) === 'caution',
                'text-safe':    verdictTone(selected.riskLabel) === 'safe',
              }"
            >{{ selected.verdict }}</p>
          </div>

          <div class="grid grid-cols-2 gap-2 mt-5">
            <div class="rounded-lg border border-white/5 bg-surface-0/60 p-3 text-center">
              <p class="text-[10px] uppercase tracking-wider text-ink-muted/70">Premium ×</p>
              <p class="num text-xl font-semibold text-ink-primary mt-0.5">{{ selected.premiumMultiplier.toFixed(1) }}×</p>
            </div>
            <div class="rounded-lg border border-white/5 bg-surface-0/60 p-3 text-center">
              <p class="text-[10px] uppercase tracking-wider text-ink-muted/70">AAL ×</p>
              <p class="num text-xl font-semibold text-ink-primary mt-0.5">{{ selected.aalMultiplier.toFixed(1) }}×</p>
            </div>
          </div>

          <p class="num text-xs text-ink-muted mt-3 text-center">refreshed {{ lastUpdatedRel(selected.lastUpdated) }}</p>
          <MetricInfoPanel id="verdict.risk-meter" />
        </Card>

        <!-- Right: detail -->
        <Card padded>
          <!-- Peril bars -->
          <h3 class="text-sm font-semibold text-ink-primary mb-2">Peril breakdown</h3>
          <PerilBars :perils="selected.perils" />

          <!-- Active events in state -->
          <h3 class="text-sm font-semibold text-ink-primary mt-5 mb-2">Active events in {{ selected.matchedCounty.state }} (24h)</h3>
          <ul v-if="selected.activeEventsInState.length" class="text-sm text-ink-muted space-y-1.5">
            <li v-for="e in selected.activeEventsInState" :key="e.id" class="flex gap-2">
              <span
                class="mt-0.5 shrink-0"
                :class="e.severity === 'danger' ? 'text-danger' : 'text-caution'"
              >●</span>
              <span class="leading-relaxed text-ink-primary">{{ e.title }}</span>
            </li>
          </ul>
          <p v-else class="text-sm text-ink-muted/70">No caution/danger-severity events in this state in the last 24 hours.</p>

          <!-- Data sources -->
          <h3 class="text-sm font-semibold text-ink-primary mt-5 mb-2">Data sources</h3>
          <ul class="flex flex-wrap gap-1.5">
            <li
              v-for="s in selected.dataSources"
              :key="s"
              class="text-[10px] uppercase tracking-wider px-2 py-1 rounded border border-white/10 text-ink-muted bg-white/[0.02]"
            >{{ s }}</li>
          </ul>
          <MetricInfoPanel id="verdict.detail" />
        </Card>
      </div>

      <Card padded class="mt-3" v-if="selected">
        <SqlInterpretationPanel
          :query="verdictSql"
          :params="[selected.matchedCounty.fips]"
          source="public.fema_nri (FEMA NRI v3) + public.events (live ingest) via the insurance_risk_verdict() RPC."
          label="View the SQL behind this verdict"
        />
      </Card>

      <!-- Educational footnote -->
      <p class="text-ink-muted/60 text-xs mt-6 max-w-3xl">
        <strong class="text-ink-muted">How to read this:</strong>
        Risk score is FEMA's 0-100 NRI composite for the county. Premium
        multiplier × baseline gives the recommended underwriting price;
        AAL multiplier × the portfolio's modeled annual loss gives the
        reserve adjustment. Active events are real, live, elevated-
        severity entries in the same state from the last 24 hours — not
        a forecast.
      </p>
    </div>
  </div>
</template>
