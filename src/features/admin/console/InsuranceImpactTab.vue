<script setup lang="ts">
// TerraWatch — Phase 9.16 Insurance Impact tab.
//
// The bridge from "data" to "decision". Five sections, one per
// public insurance surface, each spelling out: which sensors feed
// it, what derived metric is computed, how it lands in the
// underwriter's hand. Newbie-readable from top to bottom.

import { RouterLink } from 'vue-router'
import NarrativeCard from './components/NarrativeCard.vue'
import Card from '@/ui/Card.vue'

interface ImpactSection {
  to:          string
  title:       string
  hero:        string
  inputs:      string[]
  derivation:  string
  decision:    string
  example:     string
}

const sections: ImpactSection[] = [
  {
    to:    '/insurance/verdict',
    title: 'Risk Verdict (address-level)',
    hero:  'A risk_score 0-100, a verdict label (LOW…CRITICAL), a premium multiplier, and an AAL multiplier.',
    inputs: [
      'public.fema_nri (county-level annual baseline — FEMA NRI v3)',
      'public.events (live alerts, last 24h — USGS / NWS / EONET / NHC)',
      'Proprietary sensor anomaly density per county (Phase 9.15 wires this in)',
    ],
    derivation:
      'risk_score = FEMA composite. premium_multiplier = min(5, 1 + max(0, risk-40) × 0.045). aal_multiplier = min(7, 1 + max(0, risk-40) × 0.06). Per-peril sub-scores logarithmically normalized from $EAL columns.',
    decision:
      'An underwriter quoting a policy at this address has three numbers to plug into their pricing engine. A 72/HIGH with 2.4× premium means "bind only with surcharge + peril-specific exclusions."',
    example:
      'Miami Beach FL → 78 / HIGH / 2.71× premium / 3.28× AAL. Surge-dominant peril breakdown.',
  },
  {
    to:    '/insurance/api',
    title: 'Risk API (programmatic)',
    hero:  'POST address → JSON verdict in <800ms. Same scoring as the UI verdict, exposed as a B2B endpoint.',
    inputs: [
      'Same FEMA NRI + events sources as Risk Verdict',
      'public.api_keys for auth (atomic api_key_check_and_bump RPC)',
      'public.api_key_usage for rate limiting (free 100/day, paid 10k/day)',
    ],
    derivation:
      'Hashes the bearer key, bumps the daily counter, fetches the county row, computes the verdict, returns JSON. Per-request log lands in public.api_request_log for the APIs tab.',
    decision:
      'An MGA underwriting engine integrates this endpoint. Every quote in their pipeline gets a risk_score + premium_multiplier in <1s without manual cat-modeling work.',
    example:
      'curl -X POST -H "Authorization: Bearer tw_…" -d \'{"address":"Galveston, TX"}\' → {"risk_score": 71, "premium_multiplier": 2.40, …}',
  },
  {
    to:    '/insurance/portfolio',
    title: 'Portfolio Risk Aggregation',
    hero:  'An insurer\'s book of policies, rolled up by region × peril, with concentration alerts and underpricing gap.',
    inputs: [
      'public.policies (tenant\'s own book, RLS-gated by tenant_members)',
      'public.fema_nri joined per policy.county_fips',
      'Calibrated load_factor = 1.5 (industry combined-ratio target)',
    ],
    derivation:
      'Fair premium = EAL × 1.5. Pricing gap = fair_premium - actual_premium. 80/20 = top-N concentration. Heatmap = sum(exposure) per (region, peril) cell.',
    decision:
      'CRO sees their largest accumulation zone in real time. Pricing actuary identifies the top-100 underpriced policies for next-renewal repricing. Reinsurance buyer cites concentration to justify treaty layer attachment.',
    example:
      '12% of policies hold 80% of exposure. $42M annual underpricing gap concentrated in Miami-Dade hurricane-exposed homeowners.',
  },
]
</script>

<template>
  <div class="space-y-5">
    <NarrativeCard
      eyebrow="Ops Console · Insurance Impact"
      title="Sensor → climate signal → underwriting decision"
      body="Every chart in the previous tabs feeds at least one card here. If you're explaining the platform to a buyer in five minutes, start at this tab. Each section: what the buyer sees, what feeds it, how it's computed, the decision it informs, plus a concrete example."
      :links="[{ to: '/insurance', label: 'Public insurance hub' }]"
    />

    <Card v-for="s in sections" :key="s.to" padded>
      <div class="flex items-start justify-between gap-3 mb-2 flex-wrap">
        <div>
          <p class="text-[10px] uppercase tracking-widest text-ink-muted/60">Insurance Surface</p>
          <h2 class="text-lg font-semibold text-ink-primary mt-0.5">{{ s.title }}</h2>
        </div>
        <RouterLink :to="s.to" class="text-xs text-accent hover:text-accent-deep whitespace-nowrap">See live →</RouterLink>
      </div>

      <p class="text-ink-primary text-sm leading-relaxed mb-4">{{ s.hero }}</p>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="rounded-lg border border-white/5 bg-surface-0/40 p-3">
          <p class="text-[10px] uppercase tracking-widest text-ink-muted/70 mb-1">Inputs</p>
          <ul class="text-ink-primary text-xs leading-relaxed space-y-1">
            <li v-for="i in s.inputs" :key="i">• {{ i }}</li>
          </ul>
        </div>
        <div class="rounded-lg border border-white/5 bg-surface-0/40 p-3">
          <p class="text-[10px] uppercase tracking-widest text-ink-muted/70 mb-1">Derivation</p>
          <p class="text-ink-primary text-xs leading-relaxed">{{ s.derivation }}</p>
        </div>
        <div class="rounded-lg border border-white/5 bg-surface-0/40 p-3">
          <p class="text-[10px] uppercase tracking-widest text-ink-muted/70 mb-1">Underwriting decision</p>
          <p class="text-ink-primary text-xs leading-relaxed">{{ s.decision }}</p>
        </div>
        <div class="rounded-lg border border-accent/30 bg-accent/[0.04] p-3">
          <p class="text-[10px] uppercase tracking-widest text-accent/80 mb-1">Concrete example</p>
          <p class="text-ink-primary text-xs leading-relaxed">{{ s.example }}</p>
        </div>
      </div>
    </Card>

    <p class="text-ink-muted/60 text-xs max-w-3xl">
      <strong class="text-ink-muted">The throughline:</strong>
      FEMA NRI baseline + live events feed → risk_score moves OR
      portfolio heatmap reflows. Every number on these public pages
      traces back to a query against public.fema_nri, public.events,
      or public.policies — no step in between is synthetic.
    </p>
  </div>
</template>
