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
}

interface CategoryRollupRow {
  month:         string
  total_count:   number
  danger_count:  number
  caution_count: number
  safe_count:    number
}

export async function fetchCategoryRollupHistory(
  category: string,
  months = 12,
): Promise<CategoryRollupPoint[]> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('events_category_rollup_history', {
    category_filter: category,
    months,
  })
  if (error) throw new Error(error.message)
  return ((data ?? []) as CategoryRollupRow[])
    .map((r) => ({
      month:        new Date(`${r.month}T00:00:00Z`),
      totalCount:   Number(r.total_count ?? 0),
      dangerCount:  Number(r.danger_count ?? 0),
      cautionCount: Number(r.caution_count ?? 0),
      safeCount:    Number(r.safe_count ?? 0),
    }))
    .sort((a, b) => a.month.getTime() - b.month.getTime())
}
