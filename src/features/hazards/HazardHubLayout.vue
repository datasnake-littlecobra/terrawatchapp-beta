<script setup lang="ts">
// Phase 12c — shared shell for every Hazard Hub: header, sticky tab strip
// (Overview / Metrics / Data), the active tab, and one Ask Terra chat for
// the whole hub that stays mounted across tab switches.
import { computed, provide, reactive, ref } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import { useMeta } from '@/composables/useMeta'
import { canUseEventsDb, fetchHazardKpis } from '@/services/events'
import type { HazardConfig } from './config'
import { HUB_CONTEXT } from './hubContext'
import HubAskPanel from './HubAskPanel.vue'

const props = defineProps<{ hazard: HazardConfig }>()
const route = useRoute()

useMeta(() => ({
  title: `${props.hazard.title} — Hazards`,
  description: props.hazard.intro,
}))

const { data: kpis, error, fetchedAt, loading, refetch } = useLiveAnchorQuery(
  () => canUseEventsDb() ? fetchHazardKpis(props.hazard.kind, props.hazard.category) : Promise.resolve(null),
)
const kpisError = computed(() => Boolean(error.value))
const refreshToken = ref(0)

const tabContexts = reactive<Record<string, Record<string, unknown>>>({})

provide(HUB_CONTEXT, {
  hazard: props.hazard,
  kpis,
  kpisError,
  kpisFetchedAt: fetchedAt,
  refreshToken,
  setTabContext: (tab, ctx) => { tabContexts[tab] = ctx },
})

function refreshAll() {
  void refetch()
  refreshToken.value++
}

const base = computed(() => `/hazards/${props.hazard.slug}`)
const tabs = computed(() => [
  { key: 'overview', label: 'Overview', to: base.value },
  { key: 'metrics',  label: 'Metrics',  to: `${base.value}/metrics` },
  { key: 'data',     label: 'Data',     to: `${base.value}/data` },
])
const activeTab = computed(() => {
  const last = route.path.replace(/\/$/, '').split('/').pop()
  return last === 'metrics' || last === 'data' ? last : 'overview'
})

const syncedAgo = computed(() => {
  if (!fetchedAt.value) return null
  const mins = Math.floor((Date.now() - fetchedAt.value.getTime()) / 60_000)
  return mins < 1 ? 'just now' : `${mins} min ago`
})

// What the hub chat sees: headline numbers + whatever the active tab
// published (filters, ranges, series summaries). Kept small (< 4 KB).
const askContext = computed(() => ({
  hub: props.hazard.title,
  source: props.hazard.sourceLine,
  activeTab: activeTab.value,
  kpis: kpis.value ? {
    last7Days: kpis.value.count7d,
    todayUtc: kpis.value.todayCount,
    dangerSeverity7d: kpis.value.danger7d,
    activeNow: props.hazard.showActiveNow ? kpis.value.activeNow : undefined,
    trailingDailyAverage: kpis.value.baselineDays ? Math.round(kpis.value.count30d / kpis.value.baselineDays) : null,
    baselineDays: kpis.value.baselineDays,
    countingSince: kpis.value.firstCountedDay?.toISOString().slice(0, 10) ?? null,
    largestLast7Days: kpis.value.largest7d ?? null,
  } : null,
  tab: tabContexts[activeTab.value] ?? null,
}))
</script>

<template>
  <div class="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
    <header class="mb-4">
      <p class="text-ink-muted text-xs tracking-widest uppercase">Hazards · {{ hazard.title }}</p>
      <div class="flex items-start justify-between gap-3 mt-1">
        <h1 class="text-2xl sm:text-3xl font-semibold text-ink-primary">{{ hazard.headline }}</h1>
        <button
          type="button"
          class="shrink-0 mt-1 text-xs px-3 py-1.5 rounded-full border border-white/10 text-ink-muted hover:text-ink-primary hover:border-white/20 transition-colors"
          :disabled="loading"
          @click="refreshAll"
        >
          {{ loading ? 'Refreshing…' : 'Refresh' }}
        </button>
      </div>
      <p class="text-ink-muted text-sm mt-2 max-w-2xl leading-relaxed">{{ hazard.intro }}</p>
      <p class="text-ink-dim text-xs mt-2 flex items-center gap-1.5">
        <span class="inline-block w-1.5 h-1.5 rounded-full" :class="kpisError ? 'bg-danger' : 'bg-safe'" />
        <template v-if="kpisError">Couldn't reach the live data — try Refresh.</template>
        <template v-else-if="syncedAgo">Live · synced {{ syncedAgo }}</template>
        <template v-else>Connecting…</template>
      </p>
    </header>

    <nav class="sticky top-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-0 bg-surface-0/90 backdrop-blur border-b border-white/5 mb-6"
         aria-label="Hub sections">
      <ul class="flex gap-1 overflow-x-auto">
        <li v-for="t in tabs" :key="t.key">
          <RouterLink
            :to="t.to"
            class="inline-flex items-center h-11 px-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors"
            :class="activeTab === t.key
              ? 'border-accent text-accent'
              : 'border-transparent text-ink-muted hover:text-ink-primary'"
            :aria-current="activeTab === t.key ? 'page' : undefined"
          >{{ t.label }}</RouterLink>
        </li>
      </ul>
    </nav>

    <RouterView />

    <section class="mt-10">
      <p class="text-ink-muted text-xs uppercase tracking-widest mb-2">Ask about this hub</p>
      <HubAskPanel :hub-slug="hazard.slug" :hub-title="hazard.title" :context="askContext" />
    </section>
  </div>
</template>
