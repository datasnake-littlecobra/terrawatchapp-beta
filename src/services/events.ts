// TerraWatch — Phase 8 events query layer.
// Reads from the Supabase `events` table populated by the per-source
// ingest-{seismic,weather,space,wildfires,volcanoes} edge functions (Phase 9.0.1).
// Consumers (e.g. useEvents) fall back to live upstream APIs when Supabase is
// unconfigured, so local dev without env vars keeps working.

import { supabase, supabaseConfigured } from './supabase'
import type { FeedEvent, FeedEventKind } from '@/types/dataSource'
import type { LatLon } from '@/lib/geo'

interface EventsNearRow {
  id: string
  source: string
  external_id: string
  kind: string
  category: string | null
  severity: 'safe' | 'caution' | 'danger'
  title: string
  summary: string
  lat: number | null
  lon: number | null
  location_label: string | null
  country: string | null
  region: string | null
  magnitude: number | null
  depth_km: number | null
  kp: number | null
  distance_km: number | null
  occurred_at: string
  expires_at: string | null
  payload: Record<string, unknown> | null
}

function normalizeKind(raw: string): FeedEventKind {
  switch (raw) {
    case 'seismic':
    case 'weather':
    case 'space':
    case 'tide':
    case 'ufo':
    case 'datasnake':
      return raw
    default:
      return 'weather'
  }
}

function rowToFeedEvent(r: EventsNearRow): FeedEvent {
  const event: FeedEvent = {
    id: `${r.source}:${r.external_id}`,
    kind: normalizeKind(r.kind),
    severity: r.severity,
    title: r.title,
    summary: r.summary,
    timestamp: new Date(r.occurred_at),
    raw: r,
  }
  if (r.category) event.category = r.category
  if (r.lat != null && r.lon != null) {
    event.location = { lat: r.lat, lon: r.lon }
  }
  if (r.location_label) event.locationLabel = r.location_label
  if (r.distance_km != null) event.distanceKm = r.distance_km
  return event
}

export interface FetchEventsOptions {
  center: LatLon
  radiusKm?: number
  sinceHours?: number
  maxRows?: number
}

export async function fetchEventsNear(opts: FetchEventsOptions): Promise<FeedEvent[]> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('events_near', {
    center_lat: opts.center.lat,
    center_lon: opts.center.lon,
    radius_km: opts.radiusKm ?? 500,
    since_hours: opts.sinceHours ?? 72,
    max_rows: opts.maxRows ?? 100,
  })
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as EventsNearRow[]
  return rows.map(rowToFeedEvent)
}

export interface FetchAllEventsOptions {
  sinceHours?: number
  maxRows?:    number
  category?:   string
  severity?:   'safe' | 'caution' | 'danger'
}

// Calls the events_recent RPC (migration 0008). The events table stores
// location as PostGIS geography(point) — there are no lat/lon columns to
// select directly, hence the RPC.
export async function fetchAllEvents(opts: FetchAllEventsOptions = {}): Promise<FeedEvent[]> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('events_recent', {
    since_hours:     opts.sinceHours ?? 168,
    max_rows:        opts.maxRows    ?? 500,
    category_filter: opts.category   ?? null,
    severity_filter: opts.severity   ?? null,
  })
  if (error) throw new Error(error.message)
  return ((data ?? []) as EventsNearRow[]).map(rowToFeedEvent)
}

// Phase 9.5: per-category counts that drive the dropdown's auto-grey UX.
// 30-day window is generous enough to keep seasonal categories from
// flickering off on transitional days.
export interface CategoryCount { category: string; rows: number }

export async function fetchCategoryCounts(windowDays = 30): Promise<CategoryCount[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('events_category_counts', {
    window_days: windowDays,
  })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<{ category: string; rows: number | string }>).map((r) => ({
    category: r.category,
    rows: Number(r.rows),
  }))
}

export function canUseEventsDb(): boolean {
  return supabaseConfigured
}

// Phase 8.2 — permanent, tiny monthly rollup (never pruned; see
// migration 0054). Powers the Tornado hub's monthly chart.
export interface CategoryRollupPoint {
  month:        Date
  totalCount:   number
  dangerCount:  number
  cautionCount: number
  safeCount:    number
  source:       string   // 'live' | 'usgs-catalog'
}

interface CategoryRollupRow {
  month:         string
  total_count:   number
  danger_count:  number
  caution_count: number
  safe_count:    number
  source:        string | null
}

export async function fetchCategoryRollupHistory(
  category: string,
  months = 12,
  kind?: string,
): Promise<CategoryRollupPoint[]> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('events_category_rollup_history', {
    category_filter: category,
    months,
    kind_filter: kind ?? null,
  })
  if (error) throw new Error(error.message)
  return ((data ?? []) as CategoryRollupRow[])
    .map((r) => ({
      month:        new Date(`${r.month}T00:00:00Z`),
      totalCount:   Number(r.total_count ?? 0),
      dangerCount:  Number(r.danger_count ?? 0),
      cautionCount: Number(r.caution_count ?? 0),
      safeCount:    Number(r.safe_count ?? 0),
      source:       r.source ?? 'live',
    }))
    .sort((a, b) => a.month.getTime() - b.month.getTime())
}

// Phase 12b — hub dashboard RPCs (migration 0057). Counts come from the
// count-once rollups, so they're exact and never capped at 500 rows.
export interface HazardKpis {
  todayCount:      number
  count7d:         number
  danger7d:        number
  count30d:        number
  baselineDays:    number
  firstCountedDay: Date | null
  activeNow:       number
  largest7d:       { magnitude: number; title: string; place: string | null; occurredAt: Date } | null
  generatedAt:     Date
}

export async function fetchHazardKpis(kind: string, category: string): Promise<HazardKpis> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('hazard_kpis', { p_kind: kind, p_category: category })
  if (error) throw new Error(error.message)
  const d = (data ?? {}) as {
    today_count?: number; count_7d?: number; danger_7d?: number; count_30d?: number
    baseline_days?: number; first_counted_day?: string | null; active_now?: number
    generated_at?: string
    largest_7d?: { magnitude: number; title: string | null; place: string | null; occurred_at: string } | null
  }
  const l = d.largest_7d ?? null
  return {
    todayCount:      Number(d.today_count ?? 0),
    count7d:         Number(d.count_7d ?? 0),
    danger7d:        Number(d.danger_7d ?? 0),
    count30d:        Number(d.count_30d ?? 0),
    baselineDays:    Number(d.baseline_days ?? 0),
    firstCountedDay: d.first_counted_day ? new Date(`${d.first_counted_day}T00:00:00Z`) : null,
    activeNow:       Number(d.active_now ?? 0),
    largest7d:       l ? {
      magnitude:  Number(l.magnitude),
      title:      String(l.title ?? ''),
      place:      l.place ?? null,
      occurredAt: new Date(l.occurred_at),
    } : null,
    generatedAt:     d.generated_at ? new Date(d.generated_at) : new Date(),
  }
}

export interface DailyCountPoint {
  day:         Date
  totalCount:  number
  dangerCount: number
}

export async function fetchHazardDailyCounts(
  kind: string,
  category: string,
  days = 30,
): Promise<{ points: DailyCountPoint[]; firstCountedDay: Date | null }> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('hazard_daily_counts', {
    p_kind: kind, p_category: category, p_days: days,
  })
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as Array<{ day: string; total_count: number; danger_count: number; first_counted_day: string | null }>
  const first = rows[0]?.first_counted_day
  return {
    points: rows.map((r) => ({
      day:         new Date(`${r.day}T00:00:00Z`),
      totalCount:  Number(r.total_count ?? 0),
      dangerCount: Number(r.danger_count ?? 0),
    })),
    firstCountedDay: first ? new Date(`${first}T00:00:00Z`) : null,
  }
}

export interface MagnitudeBin { binStart: number; binEnd: number; count: number }

export async function fetchMagnitudeHistogram(days = 7): Promise<MagnitudeBin[]> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('hazard_magnitude_histogram', { p_days: days })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<{ bin_start: number; bin_end: number; count: number }>).map((r) => ({
    binStart: Number(r.bin_start), binEnd: Number(r.bin_end), count: Number(r.count),
  }))
}

export interface TopRegion { region: string; count: number; dangerCount: number; maxMagnitude: number | null }

export async function fetchTopRegions(kind: string, category: string, days = 7, n = 8): Promise<TopRegion[]> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('hazard_top_regions', {
    p_kind: kind, p_category: category, p_days: days, p_n: n,
  })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<{ region: string; count: number; danger_count: number; max_magnitude: number | null }>).map((r) => ({
    region: r.region, count: Number(r.count), dangerCount: Number(r.danger_count),
    maxMagnitude: r.max_magnitude == null ? null : Number(r.max_magnitude),
  }))
}

// Phase 12c — paged, filterable rows for a hazard hub's Data tab
// (migration 0058). Unlike events_recent there's no 500-row cap: the
// grid pages through every stored row in the window with an exact total.
export interface HazardEventRow {
  id:            string
  title:         string
  severity:      'danger' | 'caution' | 'safe'
  magnitude:     number | null
  depthKm:       number | null
  locationLabel: string | null
  occurredAt:    Date
  expiresAt:     Date | null
  source:        string
  lat:           number | null
  lon:           number | null
}

export interface HazardEventsQuery {
  kind:          string
  category:      string
  days:          number
  minMagnitude?: number | null
  severity?:     'danger' | 'caution' | 'safe' | null
  search?:       string | null
  sort?:         'time' | 'magnitude'
  limit:         number
  offset:        number
}

interface HazardEventRowRaw {
  id: string; title: string; severity: string
  magnitude: number | string | null; depth_km: number | string | null
  location_label: string | null; occurred_at: string; expires_at: string | null
  source: string; lat: number | null; lon: number | null; total_count: number | string
}

const numOrNull = (v: number | string | null): number | null => (v == null ? null : Number(v))

export async function fetchHazardEventsPage(q: HazardEventsQuery): Promise<{ rows: HazardEventRow[]; total: number }> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('hazard_events_page', {
    p_kind: q.kind,
    p_category: q.category,
    p_days: q.days,
    p_min_magnitude: q.minMagnitude ?? null,
    p_severity: q.severity ?? null,
    p_search: q.search?.trim() ? q.search.trim() : null,
    p_sort: q.sort ?? 'time',
    p_limit: q.limit,
    p_offset: q.offset,
  })
  if (error) throw new Error(error.message)
  const raw = (data ?? []) as HazardEventRowRaw[]
  return {
    total: raw.length ? Number(raw[0]!.total_count) : 0,
    rows: raw.map((r) => ({
      id:            r.id,
      title:         r.title,
      severity:      (r.severity as HazardEventRow['severity']) ?? 'safe',
      magnitude:     numOrNull(r.magnitude),
      depthKm:       numOrNull(r.depth_km),
      locationLabel: r.location_label,
      occurredAt:    new Date(r.occurred_at),
      expiresAt:     r.expires_at ? new Date(r.expires_at) : null,
      source:        r.source,
      lat:           r.lat,
      lon:           r.lon,
    })),
  }
}
