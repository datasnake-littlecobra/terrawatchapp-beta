-- TerraWatch — Phase 9 (Insurance rebuild): per-policy risk join for the
-- real Portfolio dashboard.
--
-- fetchTenantPolicies() (src/services/policies.ts) already reads real
-- rows from public.policies under RLS, but without a risk_score — the
-- distribution/scatter/heatmap/fairness charts on /insurance/portfolio
-- need one per policy, not just the tenant_portfolio_summary() aggregate
-- (migration 0033). This mirrors that migration's own "mine" CTE
-- (policies LEFT JOIN fema_nri on county_fips) but returns full rows.

create or replace function public.tenant_policies_with_risk(
  p_tenant uuid,
  max_rows integer default 5000
)
returns table (
  id                 uuid,
  policy_id_external text,
  region             text,
  state              text,
  county_fips        text,
  exposure_usd       numeric,
  risk_score         double precision,
  perils             text[],
  premium_usd        numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.policy_id_external,
    coalesce(f.county_name, p.state, 'Unknown') as region,
    p.state,
    p.county_fips,
    p.exposure_usd,
    f.risk_score,
    p.perils,
    p.premium_usd
  from public.policies p
  left join public.fema_nri f on f.county_fips = p.county_fips
  where p.tenant_id = p_tenant
    and (
      public.is_admin()
      or exists (
        select 1 from public.tenant_members tm
        where tm.tenant_id = p_tenant and tm.user_id = auth.uid()
      )
    )
  order by p.exposure_usd desc
  limit greatest(1, least(max_rows, 10000));
$$;

grant execute on function public.tenant_policies_with_risk(uuid, integer) to authenticated;
