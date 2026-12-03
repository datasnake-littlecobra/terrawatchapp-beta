// TerraWatch — Phase 9.10 client wrapper for the health-monitor RPCs.
// Used by AdminHealthView. Both RPCs guard on is_admin() server-side, so
// non-admin callers just see empty results (no error).

import { requireSupabase } from './supabase'

export type HealthStatus = 'healthy' | 'degraded' | 'failing' | 'unknown'

export interface HealthSummaryRow {
  source:          string
  latestStatus:    HealthStatus
  latestTakenAt:   Date | null
  rows24h:         number
  rows7d:          number
  lastEventAt:     Date | null
  details:         Record<string, unknown>
}

export interface HealthTrendPoint {
  source: string
  bucket: Date
  status: HealthStatus
  cnt:    number
}

interface SummaryRow {
  source:          string
  latest_status:   string
  latest_taken_at: string | null
  rows_24h:        number | string
  rows_7d:         number | string
  last_event_at:   string | null
  details:         Record<string, unknown> | null
}

interface TrendRow {
  source:  string
  bucket:  string
  status:  string
  cnt:     number | string
}

function asStatus(s: string): HealthStatus {
  if (s === 'healthy' || s === 'degraded' || s === 'failing' || s === 'unknown') return s
  return 'unknown'
}

export async function fetchHealthSummary(): Promise<HealthSummaryRow[]> {
  const supabase = requireSupabase()
  const { data, error } = await supabase.rpc('health_summary')
  if (error) throw error
  return ((data as SummaryRow[] | null) ?? []).map((r) => ({
    source:        r.source,
    latestStatus:  asStatus(r.latest_status),
    latestTakenAt: r.latest_taken_at ? new Date(r.latest_taken_at) : null,
    rows24h:       Number(r.rows_24h ?? 0),
    rows7d:        Number(r.rows_7d ?? 0),
    lastEventAt:   r.last_event_at ? new Date(r.last_event_at) : null,
    details:       r.details ?? {},
  }))
}

export async function fetchHealthTrend(sinceHours = 168): Promise<HealthTrendPoint[]> {
  const supabase = requireSupabase()
  const { data, error } = await supabase.rpc('health_trend', { since_hours: sinceHours })
  if (error) throw error
  return ((data as TrendRow[] | null) ?? []).map((r) => ({
    source: r.source,
    bucket: new Date(r.bucket),
    status: asStatus(r.status),
    cnt:    Number(r.cnt ?? 0),
  }))
}

export interface StorageSummaryRow {
  tableName: string
  rowCount:  number
  totalSize: string
}

interface StorageRow {
  table_name: string
  row_count:  number | string
  total_size: string
}

// Table-level disk size + row counts for the tables active ingestion
// writes to — direct answer to "is the DB growing again."
export async function fetchStorageSummary(): Promise<StorageSummaryRow[]> {
  const supabase = requireSupabase()
  const { data, error } = await supabase.rpc('storage_summary')
  if (error) throw error
  return ((data as StorageRow[] | null) ?? []).map((r) => ({
    tableName: r.table_name,
    rowCount:  Number(r.row_count ?? 0),
    totalSize: r.total_size,
  }))
}

export interface CategoryVolumeRow {
  kind:             string
  category:         string
  totalRows:        number
  rows24h:          number
  rows7d:           number
  oldestOccurredAt: Date | null
  newestOccurredAt: Date | null
}

interface CategoryVolumeRpcRow {
  kind:               string
  category:           string
  total_rows:         number | string
  rows_24h:           number | string
  rows_7d:            number | string
  oldest_occurred_at: string | null
  newest_occurred_at: string | null
}

// Per-category row counts + freshness for public.events — answers "do we
// have enough data in this category to show on the Tornado hub, the
// Global Events Map, etc."
export async function fetchCategoryVolume(): Promise<CategoryVolumeRow[]> {
  const supabase = requireSupabase()
  const { data, error } = await supabase.rpc('events_category_volume')
  if (error) throw error
  return ((data as CategoryVolumeRpcRow[] | null) ?? []).map((r) => ({
    kind:             r.kind,
    category:         r.category,
    totalRows:        Number(r.total_rows ?? 0),
    rows24h:          Number(r.rows_24h ?? 0),
    rows7d:           Number(r.rows_7d ?? 0),
    oldestOccurredAt: r.oldest_occurred_at ? new Date(r.oldest_occurred_at) : null,
    newestOccurredAt: r.newest_occurred_at ? new Date(r.newest_occurred_at) : null,
  }))
}
