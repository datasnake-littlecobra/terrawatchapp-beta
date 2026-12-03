-- TerraWatch — Phase 9 (Insurance rebuild): real Risk Verdict for the UI.
--
-- RiskVerdictView.vue has always read RISK_VERDICTS, a hand-written mock
-- of ~11 fictional cities with fabricated "DataSnake sensor" narrative.
-- A real backend already existed (supabase/functions/insurance-risk-
-- verdict) but is gated behind a partner bearer-key (tw_...), built for
-- external API consumers — not for this page to call with a signed-in
-- user's own session. Every other /insurance page instead calls a plain
-- anon-readable Postgres RPC (see migration 0026). This migration adds
-- the Risk Verdict computation as the same kind of RPC, reusing the
-- exact scoring constants and formulas from the edge function (kept in
-- sync there too — see the comment in insurance-risk-verdict/index.ts).
--
-- Also adds insurance_search_counties() — FEMA NRI is county-level, not
-- city-level, so the UI's search box now searches real county/state
-- names instead of matching against ~11 fixed mock city strings.

-- ============================================================
-- 1. County/state search (autocomplete for the Verdict search box)
-- ============================================================

create or replace function public.insurance_search_counties(
  q        text,
  max_rows integer default 8
)
returns table (
  county_fips text,
  state       text,
  county_name text,
  risk_score  double precision
)
language sql
stable
security invoker
as $$
  select f.county_fips, f.state, f.county_name, f.risk_score
  from public.fema_nri f
  where q is not null and length(trim(q)) > 0
    and (
      f.county_name ilike '%' || trim(q) || '%'
      or f.state        ilike '%' || trim(q) || '%'
      or f.state_abbrev ilike trim(q)
    )
  order by f.risk_score desc nulls last
  limit greatest(1, least(max_rows, 25));
$$;

grant execute on function public.insurance_search_counties(text, integer)
  to anon, authenticated;

-- ============================================================
-- 2. Shared helper — log-scaled 0-10 peril sub-score from a dollar EAL.
--    Same formula as ealToSubscore() in insurance-risk-verdict/index.ts.
-- ============================================================

create or replace function public.insurance_eal_subscore(eal double precision)
returns double precision
language sql
immutable
as $$
  select case
    when eal is null or eal <= 0 then 0
    else least(10, greatest(0, log(1 + (eal / 100000000.0) * 9) * 10))
  end;
$$;

-- ============================================================
-- 3. Risk verdict for one county — mirrors insurance-risk-verdict
--    edge function's scoring exactly (perils, label, multipliers,
--    verdict text), plus the live events cross-reference.
-- ============================================================

create or replace function public.insurance_risk_verdict(p_county_fips text)
returns jsonb
language plpgsql
stable
security invoker
as $$
declare
  r public.fema_nri%rowtype;
  v_base_score   double precision;
  v_label        text;
  v_flood        double precision;
  v_seismic      double precision;
  v_wind         double precision;
  v_wildfire     double precision;
  v_surge        double precision;
  v_dominant     text;
  v_dominant_val double precision;
  v_verdict      text;
  v_cap          text;
begin
  select * into r from public.fema_nri where county_fips = p_county_fips limit 1;
  if not found then
    return jsonb_build_object('error', 'No FEMA NRI row for that county_fips.', 'county_fips', p_county_fips);
  end if;

  v_base_score := coalesce(r.risk_score, 0);
  v_label := case
    when v_base_score >= 85 then 'CRITICAL'
    when v_base_score >= 70 then 'HIGH'
    when v_base_score >= 50 then 'ELEVATED'
    when v_base_score >= 30 then 'MODERATE'
    else 'LOW'
  end;

  v_flood    := round(public.insurance_eal_subscore(r.eal_flood)::numeric, 1);
  v_seismic  := round(public.insurance_eal_subscore(r.eal_earthquake)::numeric, 1);
  v_wind     := round(greatest(public.insurance_eal_subscore(r.eal_hurricane), public.insurance_eal_subscore(r.eal_tornado))::numeric, 1);
  v_wildfire := round(public.insurance_eal_subscore(r.eal_wildfire)::numeric, 1);
  v_surge    := round((public.insurance_eal_subscore(r.eal_hurricane) * 0.7)::numeric, 1);

  -- Dominant peril: whichever of the five sub-scores is largest.
  v_dominant := 'flood'; v_dominant_val := v_flood;
  if v_seismic  > v_dominant_val then v_dominant := 'seismic';  v_dominant_val := v_seismic;  end if;
  if v_wind     > v_dominant_val then v_dominant := 'wind';     v_dominant_val := v_wind;     end if;
  if v_wildfire > v_dominant_val then v_dominant := 'wildfire'; v_dominant_val := v_wildfire; end if;
  if v_surge    > v_dominant_val then v_dominant := 'surge';    v_dominant_val := v_surge;    end if;

  v_cap := upper(left(v_dominant, 1)) || right(v_dominant, -1);
  v_verdict := case v_label
    when 'CRITICAL' then 'Decline or refer. ' || v_cap || ' exposure is at industry-uninsurable levels.'
    when 'HIGH'     then 'Bind only with elevated premium and peril-specific exclusions. ' || v_cap || ' drives the risk.'
    when 'ELEVATED' then 'Bind with caution — premium multiplier recommended. ' || v_cap || ' is the dominant exposure.'
    when 'MODERATE' then 'Bindable at standard rate with documentation. ' || v_cap || ' contributes most.'
    else                 'Bindable at preferred rate. No single peril dominates.'
  end;

  return jsonb_build_object(
    'matched_county', jsonb_build_object('fips', r.county_fips, 'name', r.county_name, 'state', r.state),
    'risk_score', round(v_base_score::numeric, 0),
    'risk_label', v_label,
    'verdict', v_verdict,
    'premium_multiplier', round(least(5.0, 1 + greatest(0, v_base_score - 40) * 0.045)::numeric, 2),
    'aal_multiplier',     round(least(7.0, 1 + greatest(0, v_base_score - 40) * 0.060)::numeric, 2),
    'perils', jsonb_build_object(
      'flood', v_flood, 'seismic', v_seismic, 'wind', v_wind, 'wildfire', v_wildfire, 'surge', v_surge
    ),
    'dominant_peril', v_dominant,
    'active_events_in_state', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'category', e.category, 'severity', e.severity,
        'title', e.title, 'occurred_at', e.occurred_at
      ) order by e.occurred_at desc)
      from (
        select id, category, severity, title, occurred_at
        from public.events
        where region ilike '%' || r.state || '%'
          and occurred_at >= now() - interval '24 hours'
          and severity in ('caution', 'danger')
        order by occurred_at desc
        limit 5
      ) e
    ), '[]'::jsonb),
    'data_sources', jsonb_build_array(
      'FEMA National Risk Index v3', 'USGS quakes', 'NWS alerts', 'NOAA NHC', 'EONET wildfires'
    ),
    'last_updated', now()
  );
end;
$$;

grant execute on function public.insurance_eal_subscore(double precision) to anon, authenticated;
grant execute on function public.insurance_risk_verdict(text) to anon, authenticated;
