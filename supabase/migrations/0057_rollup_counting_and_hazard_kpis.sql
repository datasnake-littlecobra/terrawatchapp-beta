-- TerraWatch — Phase 12b: correct event counting + hazard KPI RPCs.
--
-- 1. Fixes a counting bug in migration 0054. events_prune() deletes any
--    row past expires_at, and events_rollup_refresh() *overwrote* the
--    current month's counts with whatever raw rows remained. For NWS
--    alerts (flood, tornado — they expire) the monthly number therefore
--    meant "alerts still active at refresh time", not "alerts issued
--    this month", and could shrink during the month. Earthquakes (no
--    expiry) were unaffected.
--    Fix: count each event exactly once, when it is first inserted, via
--    an AFTER INSERT trigger. Ingest upserts on (source, external_id), so
--    re-ingesting the same alert is an UPDATE and never re-fires this.
--    The daily refresh stays as a safety net but can only raise counts
--    (greatest()), never lower them.
--
-- 2. Adds public.events_daily_rollup (same shape, per UTC day) so hubs
--    get an accurate daily bar chart and a fair "vs normal" baseline that
--    doesn't depend on raw rows surviving pruning. ~20 categories x 365
--    days ≈ 7k rows/year — bounded and tiny.
--
-- 3. Adds events_category_rollup.source ('live' | 'usgs-catalog') so
--    backfilled history from the official USGS catalog is labeled as
--    such, and a service-role-only write path for that backfill that can
--    never overwrite live-counted months.
--
-- 4. Public read RPCs for the hub dashboards: hazard_kpis,
--    hazard_daily_counts, hazard_magnitude_histogram, hazard_top_regions.
--    No row caps on counts (the old hub headline read events.length from
--    events_recent, which clamps at 500 rows).

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

alter table public.events_category_rollup
  add column if not exists source text not null default 'live';

create table if not exists public.events_daily_rollup (
  kind          text not null,
  category      text not null,
  day           date not null,
  total_count   integer not null default 0,
  danger_count  integer not null default 0,
  caution_count integer not null default 0,
  safe_count    integer not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (kind, category, day)
);

alter table public.events_daily_rollup enable row level security;

drop policy if exists "public read daily rollup" on public.events_daily_rollup;
create policy "public read daily rollup"
  on public.events_daily_rollup for select
  using (true);

-- ---------------------------------------------------------------------
-- Count-once trigger
-- ---------------------------------------------------------------------

create or replace function public.events_rollup_on_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cat text := coalesce(new.category, '(none)');
  v_d   integer := (new.severity = 'danger')::int;
  v_c   integer := (new.severity = 'caution')::int;
  v_s   integer := (new.severity = 'safe')::int;
begin
  if new.occurred_at is null then
    return new;
  end if;

  insert into public.events_category_rollup as r
    (kind, category, month, total_count, danger_count, caution_count, safe_count, updated_at, source)
  values
    (new.kind, v_cat, date_trunc('month', new.occurred_at)::date, 1, v_d, v_c, v_s, now(), 'live')
  on conflict (kind, category, month) do update
    set total_count   = r.total_count + 1,
        danger_count  = r.danger_count + v_d,
        caution_count = r.caution_count + v_c,
        safe_count    = r.safe_count + v_s,
        updated_at    = now();

  insert into public.events_daily_rollup as r
    (kind, category, day, total_count, danger_count, caution_count, safe_count, updated_at)
  values
    (new.kind, v_cat, (new.occurred_at at time zone 'UTC')::date, 1, v_d, v_c, v_s, now())
  on conflict (kind, category, day) do update
    set total_count   = r.total_count + 1,
        danger_count  = r.danger_count + v_d,
        caution_count = r.caution_count + v_c,
        safe_count    = r.safe_count + v_s,
        updated_at    = now();

  return new;
end;
$$;

drop trigger if exists events_rollup_on_insert on public.events;
create trigger events_rollup_on_insert
  after insert on public.events
  for each row execute function public.events_rollup_on_insert();

-- Safety-net refresh: can only raise counts, never lower them (so pruning
-- expired alerts can no longer shrink a month).
create or replace function public.events_rollup_refresh()
returns integer
language plpgsql
security definer
as $$
declare
  affected integer;
begin
  insert into public.events_category_rollup as r (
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
    set total_count   = greatest(r.total_count,   excluded.total_count),
        danger_count  = greatest(r.danger_count,  excluded.danger_count),
        caution_count = greatest(r.caution_count, excluded.caution_count),
        safe_count    = greatest(r.safe_count,    excluded.safe_count),
        updated_at    = excluded.updated_at;
  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.events_rollup_refresh() from public, anon, authenticated;

-- Seed the daily table from raw rows for kind='seismic' only: earthquakes
-- don't expire, so the last 30 days of raw rows are complete. Weather
-- alerts are NOT seeded — expired ones were already pruned, so seeding
-- would undercount; their daily history starts accruing from this
-- migration forward via the trigger.
insert into public.events_daily_rollup (kind, category, day, total_count, danger_count, caution_count, safe_count)
select
  e.kind,
  coalesce(e.category, '(none)'),
  (e.occurred_at at time zone 'UTC')::date,
  count(*),
  count(*) filter (where e.severity = 'danger'),
  count(*) filter (where e.severity = 'caution'),
  count(*) filter (where e.severity = 'safe')
from public.events e
where e.kind = 'seismic'
group by 1, 2, 3
on conflict (kind, category, day) do nothing;

-- ---------------------------------------------------------------------
-- Backfill write path (service role only)
-- ---------------------------------------------------------------------

-- rows: [{ "month": "2025-01-01", "total": 1234, "danger": 12, "caution": 300, "safe": 922 }, ...]
-- Never overwrites a month that has live-counted data.
create or replace function public.events_rollup_backfill(
  p_kind     text,
  p_category text,
  p_source   text,
  p_rows     jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer;
begin
  insert into public.events_category_rollup as r
    (kind, category, month, total_count, danger_count, caution_count, safe_count, updated_at, source)
  select
    p_kind,
    p_category,
    (x->>'month')::date,
    (x->>'total')::int,
    (x->>'danger')::int,
    (x->>'caution')::int,
    (x->>'safe')::int,
    now(),
    p_source
  from jsonb_array_elements(p_rows) as x
  where (x->>'month')::date < date_trunc('month', now())::date
  on conflict (kind, category, month) do update
    set total_count   = excluded.total_count,
        danger_count  = excluded.danger_count,
        caution_count = excluded.caution_count,
        safe_count    = excluded.safe_count,
        updated_at    = now(),
        source        = excluded.source
    where r.source <> 'live';
  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.events_rollup_backfill(text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Read RPCs
-- ---------------------------------------------------------------------

-- Replaces the 2-arg version: adds an optional kind filter (category
-- 'tsunami' exists under both seismic and weather) and returns source.
drop function if exists public.events_category_rollup_history(text, integer);

create or replace function public.events_category_rollup_history(
  category_filter text,
  months          integer default 12,
  kind_filter     text    default null
)
returns table (
  month         date,
  total_count   integer,
  danger_count  integer,
  caution_count integer,
  safe_count    integer,
  source        text
)
language sql
stable
as $$
  select month, total_count, danger_count, caution_count, safe_count, source
  from public.events_category_rollup
  where category = category_filter
    and (kind_filter is null or kind = kind_filter)
  order by month desc
  limit greatest(1, least(months, 120));
$$;

grant execute on function public.events_category_rollup_history(text, integer, text) to anon, authenticated;

-- Daily counts with zero-filled gaps. first_counted_day tells the UI when
-- counting actually began for this series (weather starts at this
-- migration), so it can say so instead of implying zeros before then.
create or replace function public.hazard_daily_counts(
  p_kind     text,
  p_category text,
  p_days     integer default 30
)
returns table (
  day               date,
  total_count       integer,
  danger_count      integer,
  first_counted_day date
)
language sql
stable
as $$
  with bounds as (
    select (now() at time zone 'UTC')::date as today,
           greatest(1, least(p_days, 365)) as n
  ),
  first_day as (
    select min(d.day) as d
    from public.events_daily_rollup d
    where d.kind = p_kind and d.category = p_category
  )
  select
    g::date,
    coalesce(r.total_count, 0),
    coalesce(r.danger_count, 0),
    (select d from first_day)
  from bounds b
  cross join generate_series(b.today - (b.n - 1), b.today, interval '1 day') as g
  left join public.events_daily_rollup r
    on r.kind = p_kind and r.category = p_category and r.day = g::date
  order by g;
$$;

grant execute on function public.hazard_daily_counts(text, text, integer) to anon, authenticated;

-- Headline numbers for a hazard. Counts come from the daily rollup (exact,
-- prune-proof); "active now" and the largest event come from raw rows.
create or replace function public.hazard_kpis(
  p_kind     text,
  p_category text
)
returns jsonb
language sql
stable
as $$
  with today as (select (now() at time zone 'UTC')::date as d),
  daily as (
    select r.day, r.total_count, r.danger_count
    from public.events_daily_rollup r
    where r.kind = p_kind and r.category = p_category
      and r.day >= (select d from today) - 29
  ),
  coverage as (
    select min(r.day) as first_day
    from public.events_daily_rollup r
    where r.kind = p_kind and r.category = p_category
  ),
  largest as (
    select e.magnitude, e.title, e.location_label, e.occurred_at
    from public.events e
    where e.kind = p_kind and e.category = p_category
      and e.magnitude is not null
      and e.occurred_at >= now() - interval '7 days'
    order by e.magnitude desc
    limit 1
  )
  select jsonb_build_object(
    'today_count',   coalesce((select sum(total_count) from daily where day = (select d from today)), 0),
    'count_7d',      coalesce((select sum(total_count) from daily where day > (select d from today) - 7), 0),
    'danger_7d',     coalesce((select sum(danger_count) from daily where day > (select d from today) - 7), 0),
    'count_30d',     coalesce((select sum(total_count) from daily), 0),
    -- Days of real counting inside the 30-day window, so the UI can show
    -- "baseline over N days" honestly while weather history accrues.
    'baseline_days', case when (select first_day from coverage) is null then 0
                     else greatest(0, least(30,
                       (select d from today) - greatest((select first_day from coverage), (select d from today) - 29) + 1))
                     end,
    'first_counted_day', (select first_day from coverage),
    'active_now',    (select count(*) from public.events e
                      where e.kind = p_kind and e.category = p_category
                        and e.expires_at is not null and e.expires_at > now()),
    'largest_7d',    (select jsonb_build_object(
                        'magnitude', magnitude, 'title', title,
                        'place', location_label, 'occurred_at', occurred_at)
                      from largest),
    'generated_at',  now()
  );
$$;

grant execute on function public.hazard_kpis(text, text) to anon, authenticated;

-- Magnitude distribution (Gutenberg–Richter view) over raw seismic rows.
-- Seismic raw retention is 30 days, so p_days is capped there.
create or replace function public.hazard_magnitude_histogram(
  p_days integer default 7
)
returns table (
  bin_start numeric,
  bin_end   numeric,
  count     integer
)
language sql
stable
as $$
  with bins as (
    select b::numeric as bin_start, (b + 0.5)::numeric as bin_end
    from generate_series(2.5, 7.5, 0.5) as b
  )
  select
    bins.bin_start,
    bins.bin_end,
    count(e.id)::int
  from bins
  left join public.events e
    on e.kind = 'seismic' and e.category = 'earthquake'
   and e.occurred_at >= now() - make_interval(days => greatest(1, least(p_days, 30)))
   and e.magnitude >= bins.bin_start
   and (e.magnitude < bins.bin_end or bins.bin_start = 7.5)
  group by bins.bin_start, bins.bin_end
  order by bins.bin_start;
$$;

grant execute on function public.hazard_magnitude_histogram(integer) to anon, authenticated;

-- Top regions. Region = the text after the last comma of each
-- location_label part ("12 km SSW of Ridgecrest, CA" -> "CA";
-- NWS "Washington, AL; Greene, MS" -> "AL", "MS"; "Fiji region" stays).
-- For expiring kinds (weather) raw rows are active alerts only — the UI
-- labels it that way.
create or replace function public.hazard_top_regions(
  p_kind     text,
  p_category text,
  p_days     integer default 7,
  p_n        integer default 8
)
returns table (
  region       text,
  count        integer,
  danger_count integer,
  max_magnitude numeric
)
language sql
stable
as $$
  with parts as (
    select
      e.severity,
      e.magnitude,
      trim(regexp_replace(part, '^.*,\s*', '')) as region
    from public.events e
    cross join lateral unnest(string_to_array(coalesce(e.location_label, ''), '; ')) as part
    where e.kind = p_kind and e.category = p_category
      and e.occurred_at >= now() - make_interval(days => greatest(1, least(p_days, 45)))
  )
  select
    region,
    count(*)::int,
    count(*) filter (where severity = 'danger')::int,
    max(magnitude)::numeric
  from parts
  where region <> ''
  group by region
  order by count(*) desc, region
  limit greatest(1, least(p_n, 50));
$$;

grant execute on function public.hazard_top_regions(text, text, integer, integer) to anon, authenticated;
