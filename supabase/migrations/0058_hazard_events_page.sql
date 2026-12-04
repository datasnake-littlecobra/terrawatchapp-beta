-- TerraWatch — Phase 12c: paged, filterable event rows for a hazard hub's
-- Data tab. Replaces reading through events_recent (hard-capped at 500
-- rows) so the grid can browse every stored row in the window with an
-- exact total. Public read, same precedent as events_recent/events_near.
--
-- Window is capped at 45 days (the longest raw retention, weather kind);
-- page size at 200. Sorting: 'time' (newest first) or 'magnitude'
-- (largest first, then newest).

create or replace function public.hazard_events_page(
  p_kind          text,
  p_category      text,
  p_days          integer default 7,
  p_min_magnitude numeric default null,
  p_severity      text    default null,
  p_search        text    default null,
  p_sort          text    default 'time',
  p_limit         integer default 50,
  p_offset        integer default 0
)
returns table (
  id             uuid,
  title          text,
  severity       text,
  magnitude      numeric,
  depth_km       numeric,
  location_label text,
  occurred_at    timestamptz,
  expires_at     timestamptz,
  source         text,
  lat            double precision,
  lon            double precision,
  total_count    bigint
)
language sql
stable
as $$
  with filtered as (
    select e.*
    from public.events e
    where e.kind = p_kind
      and e.category = p_category
      and e.occurred_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 45)))
      and (p_min_magnitude is null or e.magnitude >= p_min_magnitude)
      and (p_severity is null or e.severity = p_severity)
      and (
        p_search is null or length(trim(p_search)) = 0
        or e.title ilike '%' || trim(p_search) || '%'
        or e.location_label ilike '%' || trim(p_search) || '%'
      )
  )
  select
    f.id,
    f.title,
    f.severity,
    f.magnitude::numeric,
    f.depth_km::numeric,
    f.location_label,
    f.occurred_at,
    f.expires_at,
    f.source,
    case when f.location is null then null else st_y(f.location::geometry) end,
    case when f.location is null then null else st_x(f.location::geometry) end,
    count(*) over ()
  from filtered f
  order by
    case when p_sort = 'magnitude' then f.magnitude end desc nulls last,
    f.occurred_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 200))
  offset greatest(0, coalesce(p_offset, 0));
$$;

grant execute on function public.hazard_events_page(text, text, integer, numeric, text, text, text, integer, integer)
  to anon, authenticated;
