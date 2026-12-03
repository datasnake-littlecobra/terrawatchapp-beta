-- TerraWatch — Phase 8.2: extend weather-kind retention + a permanent,
-- tiny monthly rollup table for charts. See the plan doc for the full
-- reasoning; short version:
--
-- Raw public.events keeps a short, bounded window (same mechanism as
-- always, just a longer number: 3 days -> 45 days for weather-kind rows,
-- enough to safely cover "this calendar month so far" with a buffer).
-- A separate, permanent public.events_category_rollup table holds one
-- row per (kind, category, month) — this is what charts/history read
-- from, and it is NOT subject to any pruning. Over 10 years across ~20
-- categories that's ~2,400 rows, total, forever — it cannot become the
-- kind of unbounded table that measurements_prune()'s bug produced.
--
-- events_rollup_refresh() deliberately only ever recomputes the CURRENT
-- calendar month from raw data, so it has no dependency on raw rows
-- outside that window still existing — the 45-day raw retention is a
-- generous buffer, not something this function relies on precisely.
-- Single INSERT ... SELECT ... GROUP BY statement, same "one real table,
-- no multi-step transaction risk" shape as events_prune() already has
-- (confirmed by reading events_prune() before writing this — it has no
-- second statement that could throw and roll back a valid delete, unlike
-- the old measurements_prune() bug).

create or replace function public.events_prune()
returns integer
language plpgsql
security definer
as $$
declare
  removed integer;
begin
  delete from public.events
  where
    -- expired rows always go, regardless of kind
    (expires_at is not null and expires_at < now())
    -- weather alerts (non-wildfire): 45 days (was 3 -- too short to
    -- support "this month so far" rollups/charts; see migration 0054)
    or (kind = 'weather' and (category is null or category != 'wildfire')
        and occurred_at < now() - interval '45 days')
    -- wildfires: 7 days
    or (kind = 'weather' and category = 'wildfire'
        and occurred_at < now() - interval '7 days')
    -- space weather: 14 days
    or (kind = 'space' and occurred_at < now() - interval '14 days')
    -- seismic (earthquakes + volcanoes + tsunamis): 30 days
    or (kind = 'seismic' and occurred_at < now() - interval '30 days')
    -- tides and anything else: 7 days
    or (kind not in ('weather', 'space', 'seismic')
        and occurred_at < now() - interval '7 days');
  get diagnostics removed = row_count;
  return removed;
end;
$$;

create table if not exists public.events_category_rollup (
  kind         text not null,
  category     text not null,
  month        date not null,
  total_count  integer not null default 0,
  danger_count integer not null default 0,
  caution_count integer not null default 0,
  safe_count   integer not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (kind, category, month)
);

create or replace function public.events_rollup_refresh()
returns integer
language plpgsql
security definer
as $$
declare
  affected integer;
begin
  insert into public.events_category_rollup (
    kind, category, month, total_count, danger_count, caution_count, safe_count, updated_at
  )
  select
    e.kind,
    coalesce(e.category, '(none)'),
    date_trunc('month', e.occurred_at)::date,
    count(*),
    count(*) filter (where e.severity = 'danger'),
    count(*) filter (where e.severity = 'caution'),
    count(*) filter (where e.severity = 'safe'),
    now()
  from public.events e
  where e.occurred_at >= date_trunc('month', now())
  group by e.kind, e.category, date_trunc('month', e.occurred_at)::date
  on conflict (kind, category, month) do update
    set total_count   = excluded.total_count,
        danger_count  = excluded.danger_count,
        caution_count = excluded.caution_count,
        safe_count    = excluded.safe_count,
        updated_at    = excluded.updated_at;
  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.events_rollup_refresh() from public, anon, authenticated;

-- Public read RPC — same precedent as events_near/events_recent (rollup
-- counts are exactly the kind of data the honesty principle says should
-- be public, not admin-gated).
create or replace function public.events_category_rollup_history(
  category_filter text,
  months integer default 12
)
returns table (
  month         date,
  total_count   integer,
  danger_count  integer,
  caution_count integer,
  safe_count    integer
)
language sql
stable
as $$
  select month, total_count, danger_count, caution_count, safe_count
  from public.events_category_rollup
  where category = category_filter
  order by month desc
  limit months;
$$;

grant execute on function public.events_category_rollup_history(text, integer) to anon, authenticated;

-- Run once now so the rollup table has data immediately rather than
-- waiting for tomorrow's cron tick.
select public.events_rollup_refresh();

do $$
begin
  perform cron.unschedule('events-rollup-daily');
exception when others then
  null;
end $$;

select cron.schedule(
  'events-rollup-daily',
  '35 3 * * *',
  $$select public.events_rollup_refresh();$$
);
