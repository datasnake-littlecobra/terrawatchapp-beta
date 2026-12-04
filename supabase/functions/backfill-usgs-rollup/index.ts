// TerraWatch — Phase 12b: one-off backfill of monthly earthquake counts
// from the official USGS FDSN catalog into public.events_category_rollup,
// so the Earthquake hub's monthly trend isn't a single point.
//
// Same threshold (M2.5+) and same severity bands as ingest-seismic's
// quakeSeverity(): danger ≥ 5.0, caution 3.5–5.0, safe 2.5–3.5. Rows are
// written with source='usgs-catalog' via events_rollup_backfill(), which
// never overwrites a live-counted month. Tsunami-flagged quakes are counted
// as earthquakes here (FDSN count can't split them; they're a handful a year).
//
// Auth: x-ingest-secret, same as every ingest-* function. Deploy with
// verify_jwt=false. Safe to re-run (idempotent upsert).

// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.3'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const INGEST_SECRET = Deno.env.get('INGEST_SECRET') ?? ''

const FDSN_COUNT = 'https://earthquake.usgs.gov/fdsnws/event/1/count'
const MONTHS = 24

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10)
}

async function count(start: string, end: string, minMag: number): Promise<number> {
  const url = `${FDSN_COUNT}?starttime=${start}&endtime=${end}&minmagnitude=${minMag}&eventtype=earthquake`
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url)
    if (r.ok) {
      const n = Number((await r.text()).trim())
      if (Number.isFinite(n)) return n
    }
    await new Promise((res) => setTimeout(res, 1000 * (attempt + 1)))
  }
  throw new Error(`USGS count failed: ${url}`)
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!INGEST_SECRET || req.headers.get('x-ingest-secret') !== INGEST_SECRET) {
    return json({ error: 'Forbidden' }, 403)
  }
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Server misconfigured' }, 500)
  }

  const now = new Date()
  const firstOfThisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const rows: Array<{ month: string; total: number; danger: number; caution: number; safe: number }> = []

  try {
    for (let i = MONTHS; i >= 1; i--) {
      const start = new Date(Date.UTC(firstOfThisMonth.getUTCFullYear(), firstOfThisMonth.getUTCMonth() - i, 1))
      const end   = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
      const [total, n35, n50] = await Promise.all([
        count(ymd(start), ymd(end), 2.5),
        count(ymd(start), ymd(end), 3.5),
        count(ymd(start), ymd(end), 5.0),
      ])
      rows.push({
        month: ymd(start),
        total,
        danger: n50,
        caution: Math.max(0, n35 - n50),
        safe: Math.max(0, total - n35),
      })
    }
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e), fetched: rows.length }, 502)
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await admin.rpc('events_rollup_backfill', {
    p_kind: 'seismic',
    p_category: 'earthquake',
    p_source: 'usgs-catalog',
    p_rows: rows,
  })
  if (error) return json({ ok: false, error: error.message }, 500)

  return json({ ok: true, months: rows.length, written: data, rows })
})
