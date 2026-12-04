<script setup lang="ts">
// Data — Snowflake-style grid over every stored row (no 500-row cap):
// server-side filters, sort and paging via hazard_events_page (migration
// 0058), CSV of the current filter, and named saved filters (local to
// this browser). Admin SQL editing is a later phase.
import { computed, ref, watch, watchEffect } from 'vue'
import SqlInterpretationPanel from '@/ui/SqlInterpretationPanel.vue'
import { useHub } from '../hubContext'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'
import {
  canUseEventsDb,
  fetchHazardEventsPage,
  type HazardEventRow,
  type HazardEventsQuery,
} from '@/services/events'

const hub = useHub()
const h = hub.hazard
const PAGE = 50
const CSV_MAX = 5000

type Severity = 'danger' | 'caution' | 'safe'
interface Filters {
  days: number
  severity: Severity | 'all'
  minMagnitude: number | null
  search: string
  sort: 'time' | 'magnitude'
}

const dayOptions = [1, 7, 30, 45].filter((d) => d <= h.rawWindowDays)
const defaults = (): Filters => ({ days: 7, severity: 'all', minMagnitude: null, search: '', sort: 'time' })
const filters = ref<Filters>(defaults())
const searchInput = ref('')
const page = ref(0)

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (v) => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { filters.value = { ...filters.value, search: v } }, 300)
})
watch(() => ({ ...filters.value }), () => { page.value = 0 }, { deep: true })

function toQuery(f: Filters, limit: number, offset: number): HazardEventsQuery {
  return {
    kind: h.kind, category: h.category, days: f.days,
    minMagnitude: h.showMagnitude ? f.minMagnitude : null,
    severity: f.severity === 'all' ? null : f.severity,
    search: f.search || null,
    sort: f.sort, limit, offset,
  }
}

const { data, loading, error, refetch } = useLiveAnchorQuery(
  () => canUseEventsDb()
    ? fetchHazardEventsPage(toQuery(filters.value, PAGE, page.value * PAGE))
    : Promise.resolve({ rows: [] as HazardEventRow[], total: 0 }),
  { watchSource: () => [filters.value, page.value] },
)
watch(hub.refreshToken, () => { void refetch() })

const rows = computed(() => data.value?.rows ?? [])
const total = computed(() => data.value?.total ?? 0)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE)))
const rangeText = computed(() => {
  if (!total.value) return '0 rows'
  const from = page.value * PAGE + 1
  const to = Math.min(total.value, from + rows.value.length - 1)
  return `${from.toLocaleString()}–${to.toLocaleString()} of ${total.value.toLocaleString()}`
})

watchEffect(() => {
  hub.setTabContext('data', {
    filters: {
      windowDays: filters.value.days,
      severity: filters.value.severity,
      minMagnitude: h.showMagnitude ? filters.value.minMagnitude : undefined,
      search: filters.value.search || undefined,
      sort: filters.value.sort,
    },
    matchingRows: total.value,
    topRowsOnPage: rows.value.slice(0, 5).map((r) => ({
      title: r.title, place: r.locationLabel, severity: r.severity,
      magnitude: r.magnitude, at: r.occurredAt.toISOString().slice(0, 16),
    })),
  })
})

// ── Saved filters (this browser only) ─────────────────────────────────
const SAVED_KEY = `tw:hub-filters:${h.slug}`
interface SavedFilter { name: string; filters: Filters }
function readSaved(): SavedFilter[] {
  try { return JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as SavedFilter[] } catch { return [] }
}
const saved = ref<SavedFilter[]>(readSaved())
function writeSaved() {
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(saved.value)) } catch { /* storage unavailable */ }
}
function saveCurrent() {
  const name = window.prompt('Name this filter', describe(filters.value))?.trim()
  if (!name) return
  saved.value = [...saved.value.filter((s) => s.name !== name), { name, filters: { ...filters.value } }]
  writeSaved()
}
function applySaved(s: SavedFilter) {
  filters.value = { ...s.filters }
  searchInput.value = s.filters.search
}
function removeSaved(name: string) {
  saved.value = saved.value.filter((s) => s.name !== name)
  writeSaved()
}
function resetFilters() {
  filters.value = defaults()
  searchInput.value = ''
}
function describe(f: Filters): string {
  const bits = [`${f.days}d`]
  if (f.severity !== 'all') bits.push(f.severity)
  if (f.minMagnitude != null) bits.push(`M${f.minMagnitude}+`)
  if (f.search) bits.push(`"${f.search}"`)
  return bits.join(' · ')
}

// ── CSV of the current filter (pages through, capped) ─────────────────
const exporting = ref(false)
async function exportCsv() {
  if (exporting.value) return
  exporting.value = true
  try {
    const all: HazardEventRow[] = []
    for (let offset = 0; offset < Math.min(total.value, CSV_MAX); offset += 200) {
      const res = await fetchHazardEventsPage(toQuery(filters.value, 200, offset))
      all.push(...res.rows)
      if (res.rows.length < 200) break
    }
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const header = ['occurred_at_utc', 'severity', 'title', 'magnitude', 'depth_km', 'location', 'lat', 'lon', 'expires_at_utc', 'source']
    const lines = [header.join(',')]
    for (const r of all) {
      lines.push([
        r.occurredAt.toISOString(), r.severity, r.title, r.magnitude, r.depthKm, r.locationLabel,
        r.lat, r.lon, r.expiresAt?.toISOString() ?? '', r.source,
      ].map(esc).join(','))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `terrawatch-${h.slug}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  } finally {
    exporting.value = false
  }
}

const severityClass: Record<Severity, string> = { danger: 'text-danger', caution: 'text-caution', safe: 'text-safe' }
const fmtTime = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 16)

const sql = computed(() => {
  const f = filters.value
  const q = (v: string | null) => (v == null ? 'null' : `'${v.replace(/'/g, "''")}'`)
  return `select *
from public.hazard_events_page(
  p_kind          => '${h.kind}',
  p_category      => '${h.category}',
  p_days          => ${f.days},          -- rolling ${f.days}×24h
  p_min_magnitude => ${h.showMagnitude && f.minMagnitude != null ? f.minMagnitude : 'null'},
  p_severity      => ${q(f.severity === 'all' ? null : f.severity)},
  p_search        => ${q(f.search || null)},
  p_sort          => '${f.sort}',
  p_limit         => ${PAGE},
  p_offset        => ${page.value * PAGE}
);`
})
</script>

<template>
  <div class="space-y-4">
    <!-- Filters -->
    <div class="rounded-xl border border-white/5 bg-surface-1 p-3 space-y-3">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label class="col-span-2 sm:col-span-1 flex flex-col gap-1">
          <span class="text-[10px] uppercase tracking-wider text-ink-muted">Search</span>
          <input
            v-model="searchInput" type="search" placeholder="Title or place…"
            class="h-9 px-2 rounded-md bg-surface-0 border border-white/10 text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-accent/50"
          />
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-[10px] uppercase tracking-wider text-ink-muted">Window (rolling)</span>
          <select v-model.number="filters.days" class="h-9 px-2 rounded-md bg-surface-0 border border-white/10 text-sm text-ink-primary">
            <option v-for="d in dayOptions" :key="d" :value="d">Last {{ d }} day{{ d > 1 ? 's' : '' }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-[10px] uppercase tracking-wider text-ink-muted">Severity</span>
          <select v-model="filters.severity" class="h-9 px-2 rounded-md bg-surface-0 border border-white/10 text-sm text-ink-primary">
            <option value="all">All</option>
            <option value="danger">Danger</option>
            <option value="caution">Caution</option>
            <option value="safe">Safe</option>
          </select>
        </label>
        <label v-if="h.showMagnitude" class="flex flex-col gap-1">
          <span class="text-[10px] uppercase tracking-wider text-ink-muted">Min magnitude</span>
          <select v-model="filters.minMagnitude" class="h-9 px-2 rounded-md bg-surface-0 border border-white/10 text-sm text-ink-primary">
            <option :value="null">Any (M2.5+)</option>
            <option v-for="m in [3, 4, 4.5, 5, 6]" :key="m" :value="m">M{{ m }}+</option>
          </select>
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" class="px-3 h-8 rounded-md border border-white/10 text-ink-muted hover:text-ink-primary" @click="saveCurrent">Save filter</button>
        <button type="button" class="px-3 h-8 rounded-md border border-white/10 text-ink-muted hover:text-ink-primary" @click="resetFilters">Reset</button>
        <button
          type="button"
          class="px-3 h-8 rounded-md border border-white/10 text-ink-muted hover:text-ink-primary disabled:opacity-40"
          :disabled="!total || exporting"
          @click="exportCsv"
        >{{ exporting ? 'Exporting…' : `Download CSV${total > CSV_MAX ? ` (first ${CSV_MAX.toLocaleString()})` : ''}` }}</button>
        <span v-for="s in saved" :key="s.name" class="inline-flex items-center rounded-full border border-accent/30 bg-accent/[0.06]">
          <button type="button" class="pl-3 pr-1 h-7 text-accent" @click="applySaved(s)">{{ s.name }}</button>
          <button type="button" class="pr-2 h-7 text-ink-muted hover:text-danger" :aria-label="`Remove ${s.name}`" @click="removeSaved(s.name)">×</button>
        </span>
      </div>
    </div>

    <!-- Grid -->
    <div class="rounded-xl border border-white/5 bg-surface-1 overflow-hidden">
      <div class="flex items-center justify-between gap-3 px-3 py-2 border-b border-white/5 text-xs">
        <span class="text-ink-muted num">{{ loading ? 'Loading…' : rangeText }}</span>
        <label class="flex items-center gap-1.5 text-ink-muted">
          Sort
          <select v-model="filters.sort" class="h-7 px-1.5 rounded bg-surface-0 border border-white/10 text-ink-primary">
            <option value="time">Newest first</option>
            <option v-if="h.showMagnitude" value="magnitude">Largest first</option>
          </select>
        </label>
      </div>

      <p v-if="error" class="px-4 py-8 text-center text-danger text-sm">Couldn't load rows — try Refresh.</p>
      <p v-else-if="!loading && !rows.length" class="px-4 py-8 text-center text-ink-muted text-sm">No rows match these filters.</p>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="text-left text-[10px] uppercase tracking-wider text-ink-muted/80">
            <tr class="border-b border-white/5">
              <th class="px-3 py-2 whitespace-nowrap">Time (UTC)</th>
              <th class="px-3 py-2">Severity</th>
              <th v-if="h.showMagnitude" class="px-3 py-2 text-right">Mag</th>
              <th v-if="h.showMagnitude" class="px-3 py-2 text-right hidden sm:table-cell">Depth km</th>
              <th class="px-3 py-2">Event</th>
              <th class="px-3 py-2 hidden md:table-cell">Where</th>
              <th v-if="h.showActiveNow" class="px-3 py-2 whitespace-nowrap hidden sm:table-cell">Expires (UTC)</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id" class="border-b border-white/5 last:border-b-0 hover:bg-white/[0.02] align-top">
              <td class="px-3 py-2 num text-xs text-ink-primary whitespace-nowrap">{{ fmtTime(r.occurredAt) }}</td>
              <td class="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider" :class="severityClass[r.severity]">{{ r.severity }}</td>
              <td v-if="h.showMagnitude" class="px-3 py-2 num text-right text-ink-primary">{{ r.magnitude?.toFixed(1) ?? '—' }}</td>
              <td v-if="h.showMagnitude" class="px-3 py-2 num text-right text-ink-muted hidden sm:table-cell">{{ r.depthKm?.toFixed(0) ?? '—' }}</td>
              <td class="px-3 py-2 text-ink-primary">
                {{ r.title }}
                <span class="block md:hidden text-xs text-ink-muted">{{ r.locationLabel ?? '' }}</span>
              </td>
              <td class="px-3 py-2 text-ink-muted hidden md:table-cell">{{ r.locationLabel ?? '—' }}</td>
              <td v-if="h.showActiveNow" class="px-3 py-2 num text-xs text-ink-muted whitespace-nowrap hidden sm:table-cell">
                {{ r.expiresAt ? fmtTime(r.expiresAt) : '—' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="pageCount > 1" class="flex items-center justify-between gap-3 px-3 py-2 border-t border-white/5 text-xs">
        <button type="button" class="px-3 h-8 rounded-md border border-white/10 text-ink-muted hover:text-ink-primary disabled:opacity-30" :disabled="page === 0 || loading" @click="page--">← Previous</button>
        <span class="text-ink-muted num">Page {{ page + 1 }} of {{ pageCount }}</span>
        <button type="button" class="px-3 h-8 rounded-md border border-white/10 text-ink-muted hover:text-ink-primary disabled:opacity-30" :disabled="page + 1 >= pageCount || loading" @click="page++">Next →</button>
      </div>
    </div>

    <p class="text-ink-dim text-[11px]">
      Window is rolling (last N×24 hours), so it can differ slightly from the Overview tiles, which count UTC calendar days.
      <template v-if="h.showActiveNow"> Expired alerts are removed from raw storage, so this grid shows stored alerts; issued totals are on Overview.</template>
    </p>
    <SqlInterpretationPanel :query="sql" label="View the SQL behind this grid" :source="h.sourceLine" />
  </div>
</template>
