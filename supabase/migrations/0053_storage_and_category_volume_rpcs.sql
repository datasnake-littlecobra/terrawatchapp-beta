-- TerraWatch — two monitoring RPCs added to the existing admin "Ingest
-- health" dashboard, same is_admin()-guarded pattern as health_summary().
--
-- storage_summary(): per-table disk size + row counts for the tables
-- active ingestion writes to. Answers "is the DB growing again" directly,
-- rather than us having to query it by hand every time (as we've been
-- doing manually all session).
--
-- events_category_volume(): per-category row counts + freshness window
-- for public.events. Answers "do we actually have enough data in this
-- category to show on the Tornado hub / Global Events Map / etc." —
-- the exact question raised when ingest-weather started flowing real
-- data again and showed zero tornado rows (real reason: no active
-- tornado activity today, not a pipeline problem) alongside a real
-- flood count, which is the live evidence for any future tornado-vs-
-- flood sequencing conversation.

create or replace function public.storage_summary()
returns table (
  table_name text,
  row_count   bigint,
  total_size  text
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    return;
  end if;

  return query
  select 'events'::text, count(*)::bigint, pg_size_pretty(pg_total_relation_size('public.events'))
  from public.events
  union all
  select 'sensors'::text, count(*)::bigint, pg_size_pretty(pg_total_relation_size('public.sensors'))
  from public.sensors
  union all
  select 'measurements'::text, count(*)::bigint, pg_size_pretty(pg_total_relation_size('public.measurements'))
  from public.measurements;
end;
$$;

revoke all on function public.storage_summary() from public;
grant execute on function public.storage_summary() to anon, authenticated;

create or replace function public.events_category_volume()
returns table (
  kind              text,
  category          text,
  total_rows        bigint,
  rows_24h          bigint,
  rows_7d           bigint,
  oldest_occurred_at timestamptz,
  newest_occurred_at timestamptz
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    return;
  end if;

  return query
  select
    e.kind,
    coalesce(e.category, '(none)')::text,
    count(*)::bigint,
    count(*) filter (where e.occurred_at >= now() - interval '24 hours')::bigint,
    count(*) filter (where e.occurred_at >= now() - interval '7 days')::bigint,
    min(e.occurred_at),
    max(e.occurred_at)
  from public.events e
  group by e.kind, e.category
  order by total_rows desc;
end;
$$;

revoke all on function public.events_category_volume() from public;
grant execute on function public.events_category_volume() to anon, authenticated;
