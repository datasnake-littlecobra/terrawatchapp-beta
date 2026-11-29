<script setup lang="ts">
// TerraWatch — Phase 0 (homepage): the "synthetic scroll" section signed
// off in the mockup (https://claude.ai/artifact/JSnTGCTPuwU3kKy1s8AL62).
// A horizontally auto-scrolling feed mixing real ingested events with
// explicitly-labeled demo data, using the same CalibrationBadge
// vocabulary (live/calibrated/derived) proven in Weather Intelligence
// and now shared app-wide (src/ui/CalibrationBadge.vue).

import { computed } from 'vue'
import CalibrationBadge from '@/ui/CalibrationBadge.vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import { fetchAllEvents, canUseEventsDb } from '@/services/events'
import { fetchPipelineSensors } from '@/services/sensorPipeline'
import type { Calibration } from '@/types/explainer'

interface ScrollCard {
  calibration: Calibration
  title: string
  detail: string
}

function timeAgo(t: Date): string {
  const h = (Date.now() - t.getTime()) / 3_600_000
  if (h < 1) return 'just now'
  if (h < 48) return `${Math.floor(h)}h ago`
  return `${Math.floor(h / 24)}d ago`
}

async function loadCards(): Promise<ScrollCard[]> {
  if (!canUseEventsDb()) return []

  const [events, sensors] = await Promise.all([
    fetchAllEvents({ sinceHours: 48, maxRows: 12 }),
    fetchPipelineSensors().catch(() => []),
  ])

  const liveCards: ScrollCard[] = events.slice(0, 8).map((e) => ({
    calibration: 'live',
    title: e.title,
    detail: [e.locationLabel ?? e.category ?? e.kind, timeAgo(e.timestamp)]
      .filter(Boolean)
      .join(' · '),
  }))

  // Sensor topology is real; the readings flowing through it today are
  // the synthetic DataSnake demo tick (migration 0028) standing in for
  // hardware not yet deployed — "calibrated", not "live".
  const calibratedCards: ScrollCard[] = sensors.slice(0, 2).map((s) => ({
    calibration: 'calibrated',
    title: s.name,
    detail: `DataSnake demo network · ${s.domain}`,
  }))

  const derivedCards: ScrollCard[] = liveCards.length
    ? [{
        calibration: 'derived',
        title: `${events.length} active hazards tracked`,
        detail: 'Count derived from live ingested events across every category',
      }]
    : []

  return [...liveCards, ...calibratedCards, ...derivedCards]
}

const { data, loading } = useLiveAnchorQuery(loadCards)
const cards = computed(() => data.value ?? [])

// Duplicated for the seamless 0 -> -50% loop — but only when the loop
// actually animates. With reduced motion the track is static and
// horizontally swipeable, so showing every card twice would just be
// confusing.
const reducedMotion = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false
const displayCards = computed(() => reducedMotion ? cards.value : [...cards.value, ...cards.value])

const anchorSql = `select title, category, kind, occurred_at
from public.events
order by occurred_at desc
limit 12;`
</script>

<template>
  <section v-if="loading || cards.length">
    <div class="flex items-baseline justify-between mb-3">
      <h2 class="text-ink-muted text-xs tracking-widest uppercase">Live, right now</h2>
    </div>

    <p v-if="loading && !cards.length" class="text-ink-muted text-sm">Loading…</p>

    <div v-else class="relative -mx-5 sm:mx-0">
      <div class="synthetic-scroll-viewport sm:rounded-xl">
        <div class="flex gap-3 w-max px-5 sm:px-0 synthetic-scroll-track">
          <div
            v-for="(c, i) in displayCards"
            :key="`${c.title}-${i}`"
            class="flex-shrink-0 w-64 rounded-xl bg-surface-1 border border-white/5 p-3.5"
          >
            <CalibrationBadge :calibration="c.calibration" small />
            <p class="text-sm font-medium text-ink-primary mt-2 truncate">{{ c.title }}</p>
            <p class="text-ink-dim text-xs mt-1 truncate">{{ c.detail }}</p>
          </div>
        </div>
      </div>
    </div>

    <SqlInterpretationPanel
      :query="anchorSql"
      source="public.events — every ingest-* Edge Function writes here. The 'live' cards above are this query, unfiltered."
      caption="This is the real query behind the live cards above."
    />
  </section>
</template>

<style scoped>
.synthetic-scroll-viewport {
  overflow: hidden;
  mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);
}
.synthetic-scroll-track {
  animation: synthetic-scroll-x 35s linear infinite;
}
.synthetic-scroll-track:hover {
  animation-play-state: paused;
}
@keyframes synthetic-scroll-x {
  from { transform: translateX(0); }
  to   { transform: translateX(-50%); }
}
@media (prefers-reduced-motion: reduce) {
  .synthetic-scroll-viewport {
    overflow-x: auto;
    mask-image: none;
    -webkit-mask-image: none;
  }
  .synthetic-scroll-track {
    animation: none;
  }
}
</style>
