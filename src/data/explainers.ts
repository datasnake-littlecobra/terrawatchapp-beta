// TerraWatch — Phase 3 (honesty-UI promotion): the single, app-wide
// explainer content registry.
//
// Merges what used to be two parallel registries — the Insurance one
// (src/data/insurance-explainers.ts) and the retired Weather
// Intelligence one (src/data/weather-intelligence-explainers.ts) — into
// one, keyed by card-id (e.g. 'overview.hero-counters',
// 'portfolio.fairness-scatter'). Every entry carries a `section`
// ('insurance', 'parked', and future verticals like 'tornado') so each
// vertical's GlossaryView can filter to its own entries while sharing
// one MetricInfoPanel / CalibrationBadge / type definition.
//
// The bulk of this file (all `section: 'insurance'` entries) is one
// entry per metric-bearing card across the /insurance/* tabs. Each
// entry follows the MetricExplainer shape (see src/types/explainer.ts):
// formula(s) + source line + the four prose blocks (observation → risk
// → financial → business). Formulas come from docs/INSURANCE_SQL_WORKBOOK.md
// where possible so the inline panels stay aligned with the canonical
// math. Narrative is condensed from docs/INSURANCE_LAYMAN_EXPLAINER.md.
//
// Calibration semantics (see CalibrationBadge.vue):
//   - LIVE       → queried against public.fema_nri / public.events
//   - CALIBRATED → mock, but calibrated against published benchmarks
//   - DERIVED    → computed from other dashboard inputs
//
// Two entries carried over from the retired Weather Intelligence
// registry sit at the bottom of this file: 'seismic-precursor.use-case'
// (section 'parked' — consumed only by the parked, unrouted
// SeismicPrecursorView) and 'underwriting.use-case' (section
// 'insurance', tab 'underwriting' — consumed by the rehomed
// /insurance/underwriting page). The remaining former-WI entries
// (overview.thesis, overview.competitor-matrix, flash-flood.use-case,
// the WI parametric/claims/map use-cases) were dropped: their pages
// were retired outright with no reusable narrative and no page left to
// render them.
//
// No id collisions were found between the two source registries, so
// every id below is unchanged from its original registry.

import type { MetricExplainer } from '@/types/explainer'

export const EXPLAINERS: Record<string, MetricExplainer> = {
  // =================================================================
  // Tab 1 — Overview ( /insurance ) — all LIVE against public.fema_nri
  // =================================================================

  'overview.hero-counters': {
    id: 'overview.hero-counters',
    title: 'Counters: counties indexed, total EAL, high-risk counties, live threats',
    section: 'insurance',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.fema_nri (FEMA NRI v3, annual) + public.events (live ingest, hourly cron)',
    formulas: [
      { label: 'Counties indexed',  expression: 'count(*) from public.fema_nri',                explanation: 'Every US county FEMA scored in the latest NRI release.' },
      { label: 'Total EAL',         expression: 'sum(expected_annual_loss_total)',              explanation: 'Sum of the EAL_VALT column across every county. EAL_VALT is FEMA\'s composite Expected Annual Loss in dollars, summed across all 18 modeled hazards.' },
      { label: 'High-risk counties', expression: 'count(*) where risk_score >= 80',             explanation: 'Counties FEMA placed in the top risk band. The 80-cutoff is the conventional "Very High" threshold from the NRI methodology.' },
      { label: 'Live threats',       expression: 'distinct states in events (last 24h, elevated) ∩ states with high-risk counties', explanation: 'Cross-references the live events feed (USGS quakes, NWS alerts, EONET wildfires, NHC tropical) against the set of high-risk states. Counts states with at least one elevated event in the last 24h.' },
    ],
    observation: 'Four numbers that frame the entire dashboard. Where the data comes from: a one-shot FEMA bulk load (~3,200 county rows) joined with the same continuously-ingested events table powering /alerts and /events.',
    risk_interpretation: 'The NRI score is a composite of expected loss × social vulnerability ÷ community resilience. A "high-risk county" means hazard frequency, dollar exposure, and population fragility all stack against the population there. The live threats column converts that static index into a real-time signal: which of those high-risk markets is actually elevated right now?',
    financial_interpretation: 'Total US EAL is FEMA\'s answer to "if you priced every parcel\'s catastrophe risk perfectly, what\'s the annual loss bill?" It sets the order-of-magnitude for the entire US property-cat market. High-risk county count is the addressable subset where premium adequacy matters most — those are the books where mispricing costs the most.',
    business_decision: 'An underwriter scans this row first. A spike in live threats inside high-risk counties means "today, lean conservative on new bind in those states." A drop in counties indexed (from a re-seed) means FEMA shifted its methodology — re-run sensitivity on the books.',
  },

  'overview.state-eal-chart': {
    id: 'overview.state-eal-chart',
    title: 'Total Expected Annual Loss by state',
    section: 'insurance',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.fema_nri grouped by state',
    formulas: [
      { label: 'State total EAL',  expression: 'sum(expected_annual_loss_total) group by state', explanation: 'EAL_VALT summed across every county in the state.' },
      { label: 'County count',     expression: 'count(*) group by state',                        explanation: 'Number of counties FEMA scored in that state. Larger states with many counties accumulate more total EAL even if per-county risk is moderate.' },
      { label: 'High-risk count',  expression: 'count(*) where risk_score >= 80 group by state', explanation: 'How many top-band counties live in this state — the "concentration of risk" indicator.' },
    ],
    observation: 'A horizontal bar chart of states ordered by total EAL. The biggest values are dominated by Texas, California, Florida — partly because they have many counties (size effect), partly because they have many catastrophic-hazard exposed counties (peril effect).',
    risk_interpretation: 'Total EAL by state is the natural unit for portfolio aggregation: most multi-state insurers think in state-level concentration limits. Reading the chart top-to-bottom tells you which states drive the bulk of US catastrophe loss.',
    financial_interpretation: 'Each bar represents the annual dollar loss FEMA expects across that state\'s entire built environment under historical climatology. A portfolio concentrated in the top-5 states is taking the bulk of the country\'s modeled cat exposure.',
    business_decision: 'A cat-modeling team uses this to set per-state PML targets and reinsurance treaty caps. A state-level underwriter uses it to decide whether to expand bind authority or pull back — if your top-3 states are also the top-3 here, you are concentrated.',
  },

  'overview.county-detail': {
    id: 'overview.county-detail',
    title: 'County detail panel: composite scores + per-hazard EAL breakdown',
    section: 'insurance',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.insurance_county_detail(fips) — single-row RPC + per-hazard EAL columns',
    formulas: [
      { label: 'Risk score',              expression: 'fema_nri.risk_score',                     explanation: 'FEMA\'s 0-100 composite for the county. Combines EAL, Social Vulnerability, and Community Resilience.' },
      { label: 'Social vulnerability',    expression: 'fema_nri.social_vulnerability',           explanation: 'Index from CDC SVI — how badly a community is positioned to absorb shock. Higher = more fragile.' },
      { label: 'Community resilience',    expression: 'fema_nri.community_resilience',           explanation: 'Index from BRIC — how well a community recovers. Higher = stronger.' },
      { label: 'Per-hazard EAL',          expression: 'eal_flood, eal_wildfire, eal_hurricane, eal_tornado, eal_earthquake', explanation: 'Five spotlight EAL columns. The remaining 13 NRI hazards roll into the eal_other jsonb.' },
    ],
    observation: 'Click any county in the top-N lists or any state in the chart to load this panel. It pulls one row from public.fema_nri and renders the composite scores plus a horizontal bar chart of EAL per peril.',
    risk_interpretation: 'The composite score answers "how risky overall?" The per-hazard breakdown answers "risky from what?" A county at score 85 driven 90% by flood is a fundamentally different underwriting decision from one at score 85 driven 50/50 by wildfire and seismic.',
    financial_interpretation: 'Sum of all per-hazard EAL values equals total EAL for the county. The shape of the bars tells the reinsurance buyer which peril treaty matters most for this geography — Florida coast → wind/surge dominated, Sonoma → wildfire dominated, Eastern Tennessee → tornado-flood mix.',
    business_decision: 'A cat-modeler uses this to validate vendor-model output ("AIR says 60% wind here, FEMA says 65% — within tolerance"). An underwriter uses it to set peril-specific exclusions in the policy form — if 80% of EAL is one peril, that peril\'s deductible and sublimit get the most attention.',
  },

  'overview.hazard-top-lists': {
    id: 'overview.hazard-top-lists',
    title: 'Top-10 counties by hazard (Flood / Wildfire / Hurricane)',
    section: 'insurance',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.insurance_top_counties_by_hazard(hazard, n)',
    formulas: [
      { label: 'Top-N for hazard X', expression: 'select * from fema_nri order by eal_<hazard> desc nulls last limit n', explanation: 'Pulls the N counties with the largest per-hazard EAL. Backed by a partial index per hazard column.' },
    ],
    observation: 'Three side-by-side lists for the three spotlight hazards. Each row is one county with its dollar EAL for that peril. Click any row to refocus the County Detail panel above.',
    risk_interpretation: 'These are the worst counties in the country for each peril. Flood top-10 is dominated by Mississippi River and Gulf-coast counties. Wildfire top-10 is California, Colorado, and the WUI in Oregon and Idaho. Hurricane top-10 is Florida and Gulf-coast Texas and Louisiana.',
    financial_interpretation: 'Per-hazard EAL is the dollar loss a perfectly-priced book would expect each year from this peril in this county. Summed across all top-10 counties for a peril, you usually get >20% of national EAL for that peril concentrated in <0.3% of US counties — the "fat tail" of cat exposure.',
    business_decision: 'A peril-specific underwriter (e.g. a flood reinsurer) reads only one of the three lists. The choice of which counties to bind, exclude, or surcharge for that single peril usually starts here. A multi-peril writer reads all three to find counties that show up in two or more — those are the structurally hardest to price.',
  },

  'overview.active-threats-strip': {
    id: 'overview.active-threats-strip',
    title: 'Active threat strip: live events in high-risk states',
    section: 'insurance',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.insurance_active_threats_in_high_risk(min_risk, n_states)',
    formulas: [
      { label: 'High-risk state set', expression: 'distinct state from fema_nri where risk_score >= min_risk',         explanation: 'Conventional cutoff: min_risk = 80. Any state containing at least one Very-High county counts.' },
      { label: 'Elevated events',     expression: 'select * from events where severity in (caution, danger) and occurred_at > now() - 24h', explanation: 'Joined on state-name match. Pulls from the same events table that powers /alerts and /events.' },
    ],
    observation: 'A horizontal strip across the bottom of the page showing the most recent elevated events from our live ingesters (USGS quakes M2.5+, NWS alerts, EONET wildfires, NHC tropical, SWPC space weather) that occurred in any state with at least one high-risk county.',
    risk_interpretation: 'The static FEMA index says "Florida is high-risk." The live strip says "Florida has an active hurricane warning right now." The combination is what makes the dashboard a real-time underwriting tool rather than an almanac.',
    financial_interpretation: 'Active threats in high-risk states drive immediate reserve adjustments — when a Cat-3 hurricane is in the Gulf, claims-reserving teams pre-fund Florida loss reserves before the storm landfalls. This strip is the trigger.',
    business_decision: 'A claims-ops manager refreshes this strip every morning. New elevated events in high-EAL states trigger pre-deployment of CAT adjusters. An underwriter watches it to time bind suspensions: an active hurricane warning is reason enough to pause new policies in the impact cone until landfall risk passes.',
  },

  // =================================================================
  // Tab 2 — Risk Verdict ( /insurance/verdict ) — LIVE
  // =================================================================

  'verdict.risk-meter': {
    id: 'verdict.risk-meter',
    title: 'Address-level Risk Meter: composite score + premium and AAL multipliers',
    section: 'insurance',
    tab: 'verdict',
    tabLabel: 'Risk Verdict',
    calibration: 'live',
    sourceLine: 'public.fema_nri (FEMA NRI v3) via the insurance_risk_verdict() RPC. Premium/AAL multiplier formula is a calibrated industry convention (RMS 2018-style load factors).',
    formulas: [
      { label: 'Risk score',          expression: 'fema_nri.risk_score (FEMA NRI v3 composite)',                 explanation: 'FEMA\'s own 0-100 composite for the matched county.' },
      { label: 'Premium multiplier',  expression: '1 + (risk_score - 40) × k_p',                                explanation: 'Multiplier on the carrier\'s base rate. k_p is calibrated against RMS 2018 published load factors — at risk_score 80, premium runs ~3× standard market.' },
      { label: 'AAL multiplier',      expression: '1 + (risk_score - 40) × k_a',                                explanation: 'Multiplier on the portfolio\'s modeled Annual Aggregate Loss reserve. k_a is steeper than k_p because reserves track tail expectation, not mean.' },
    ],
    observation: 'A single risk meter (radial gauge) plus two stat tiles (premium × and AAL ×). Inputs are a property address (geocoded) and the calibrated peril sub-scores for that location.',
    risk_interpretation: 'The score is the underwriting summary — one number that captures "how bad is this address?" The multipliers translate that into dollars: how much more (or less) than a standard-market policy should cost, and how much to set aside for losses.',
    financial_interpretation: 'Premium multiplier × base rate × insured value = recommended premium. AAL multiplier × portfolio AAL = reserve adjustment for this risk. Both compound at the high end — a risk_score of 90 typically lands at ~4-6× premium and ~5-7× AAL.',
    business_decision: 'Underwriting committees use the meter as the first-pass decision: bind, modify, or decline. Multipliers feed directly into the rate-quote engine. Reinsurance buyers use the AAL × to set treaty layer attachment points for the at-risk policies.',
    assumptions: [
      'LOAD_FACTOR for "standard market" = 1.5× pure technical premium (industry convention).',
      'Premium multiplier capped at 5× — beyond that, most carriers decline rather than quote.',
      'AAL multiplier scaled to match cat-bond pricing observed in Lloyd\'s 2023 placements.',
    ],
  },

  'verdict.detail': {
    id: 'verdict.detail',
    title: 'Verdict detail: peril bars + active events + data sources',
    section: 'insurance',
    tab: 'verdict',
    tabLabel: 'Risk Verdict',
    calibration: 'live',
    sourceLine: 'insurance_risk_verdict() RPC — perils from public.fema_nri EAL columns; active_events_in_state from public.events (last 24h, caution/danger).',
    formulas: [
      { label: 'Peril bar height', expression: 'peril_score / 10',                       explanation: 'Each peril sub-score is on a 0-10 scale, log-scaled from the county\'s real FEMA NRI per-hazard EAL. The bar represents the share of the composite that peril contributes.' },
    ],
    observation: 'Five colored bars (one per peril), a real list of elevated-severity events active in the matched state over the last 24 hours, and a row of pills naming the data sources.',
    risk_interpretation: 'Peril bars tell you the composition of risk at this county. A risk_score of 72 driven by a 9.0 wildfire and a 2.0 flood reads differently from one driven by 5.0 flood and 5.0 wind — same total, different underwriting playbook.',
    financial_interpretation: 'The active-events list is a live operational signal, not a backtested financial claim: it tells you whether something is happening in this state right now, which is a real input to a bind/pause decision.',
    business_decision: 'Underwriters check the active-events list before binding in a state with real-time elevated activity. Reinsurance buyers use the data-source pills to confirm the verdict traces back to FEMA NRI and the live events feed, not a proprietary model.',
  },

  // =================================================================
  // Tab 6 — Portfolio ( /insurance/portfolio ) — CALIBRATED + 2 DERIVED
  // =================================================================

  'portfolio.kpi-strip': {
    id: 'portfolio.kpi-strip',
    title: 'Portfolio KPI strip: total exposure, avg risk, accumulation, underpriced %',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'live',
    sourceLine: 'public.policies (your uploaded book) joined to public.fema_nri on county_fips, via tenant_policies_with_risk() RPC',
    formulas: [
      { label: 'Total exposure',  expression: 'sum(exposure_usd)',                                                       explanation: 'Sum of insured value across every policy in the book.' },
      { label: 'Avg risk score',  expression: 'avg(risk_score)',                                                          explanation: 'Mean composite risk across policies. Industry benchmark for a balanced personal-lines book is 38-45; commercial cat books can run 55+.' },
      { label: 'Accumulation',    expression: 'max(sum(exposure_usd) per region)',                                       explanation: 'The single largest dollar accumulation in any one region — the concentration limit watchdog.' },
      { label: 'Underpriced %',   expression: 'count(*) where classified = \'underpriced\' / count(*)',                  explanation: 'Share of policies whose premium is below pure technical (EAL × load_factor). The portfolio-level mispricing signal.' },
    ],
    observation: 'Four stat tiles framing the entire portfolio view. Each is a single-number summary of the underlying policy table.',
    risk_interpretation: 'Total exposure is "size of the book." Avg risk is "balance" — is the book skewed catastrophic? Accumulation is "concentration" — am I overweight one region? Underpriced % is "pricing discipline" — am I leaving money on the table?',
    financial_interpretation: 'Total × avg risk gives a rough modeled annual loss. Accumulation × 1-in-100yr loss-rate gives the tail event reserve. Underpriced % × avg policy premium × correction-factor gives the annual mispricing leakage.',
    business_decision: 'CRO uses accumulation against treaty limits. CFO uses underpriced % to size repricing initiatives. CAT-modeling head uses avg risk to set the bar for new-business risk appetite.',
  },

  'portfolio.eighty-twenty': {
    id: 'portfolio.eighty-twenty',
    title: '80/20 callout: % of policies that drive % of exposure',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'derived',
    sourceLine: 'derived from your real uploaded policies — sorted-cumsum on exposure_usd',
    formulas: [
      { label: '80/20 ratio', expression: 'min { N : Σ exposure_top_N >= 0.80 × Σ exposure_all } / count(*)', explanation: 'Share of policies that collectively hold 80% of exposure. Classic Pareto framing.' },
    ],
    observation: 'A small callout band that says "X% of policies drive 80% of exposure" — usually X is 15-25% in cat-exposed personal lines.',
    risk_interpretation: 'A low ratio (e.g. 12% of policies = 80% of exposure) means the book is concentrated — a handful of large policies dominate the cat risk. A higher ratio (e.g. 32%) means exposure is more evenly distributed.',
    financial_interpretation: 'Concentrated books are operationally cheaper to manage (fewer accounts) but financially riskier (one large loss is a bigger share of the book). The ratio drives both reinsurance structure and the resourcing of the strategic-accounts team.',
    business_decision: 'When the ratio drops below ~15%, reinsurance buyers usually move from quota-share to surplus-share treaties — surplus matches concentration better. Strategic accounts teams reorganize to give the top-of-book more white-glove attention.',
  },

  'portfolio.distribution': {
    id: 'portfolio.distribution',
    title: 'Distribution chart: policy count + exposure across risk bands',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'live',
    sourceLine: 'your real uploaded policies, bucketed into 7 risk-score bands',
    formulas: [
      { label: 'Policy count per band', expression: 'count(*) group by floor(risk_score / 10)',         explanation: 'Histogram of policies across the 0-100 risk band axis.' },
      { label: 'Exposure per band',     expression: 'sum(exposure_usd) group by floor(risk_score / 10)', explanation: 'Same bucketing but summing dollar exposure instead of count.' },
    ],
    observation: 'A combination chart — bars for policy count and a line for exposure, both on the same risk-score x-axis. The visual question: does exposure track count, or does the book carry disproportionate exposure in high-risk bands?',
    risk_interpretation: 'When the exposure line sits above the count bars in the high-risk bands, the book has "exposure mass in the tail" — large policies live in risky places. The inverse pattern (exposure line below count bars in the tail) is the healthy shape.',
    financial_interpretation: 'A right-skewed exposure line is the leading indicator of a loss-ratio shock — when the next catastrophic event hits, the high-risk bands will carry the bulk of the claims dollars.',
    business_decision: 'Pricing actuaries use the chart to argue for risk-band-specific rate increases. Reinsurance buyers use it to defend the choice of attachment point — "our exposure peaks in band 70-80, so we attach treaty at the 1-in-50yr loss expected from that band."',
  },

  'portfolio.fairness-scatter': {
    id: 'portfolio.fairness-scatter',
    title: 'Fairness scatter: EAL vs Premium with underpricing gap',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'calibrated',
    sourceLine: 'your real uploaded policies — each point is one policy plotted on (fair-pricing estimate, actual premium)',
    formulas: [
      { label: 'Fair premium (heuristic)', expression: 'exposure_usd × 0.012 × (risk_score / 50)',       explanation: 'A rate-on-line heuristic for flagging likely mispricing — not a certified actuarial opinion. Same convention used on Risk Verdict and Underwriting.' },
      { label: 'Pricing gap',  expression: 'fair_premium - actual_premium',                              explanation: 'Positive = underpriced (carrier loses money on tail). Negative = overpriced (carrier may lose business to competitors).' },
      { label: 'Underpricing $', expression: 'sum(pricing_gap) where pricing_gap > 0',                  explanation: 'Total $ of underpricing across the book. The "headline underpricing leakage" figure.' },
    ],
    observation: 'A scatter plot of EAL (x-axis) versus actual premium (y-axis), with a diagonal "fair pricing" reference line. Points above the line are overpriced; points below are underpriced.',
    risk_interpretation: 'Underpriced points concentrated at high EAL are the dangerous cohort — large modeled annual loss being charged less than the technically-fair premium. That gap accumulates into long-run losses.',
    financial_interpretation: 'The vertical distance between each point and the fair-pricing line is the per-policy mispricing in dollars. Summed across underpriced policies = annual leakage. A typical mid-size carrier shows $40-200M of underpricing leakage on a $5B book.',
    business_decision: 'Pricing committees identify the top-100 underpriced policies and target them for rate-correction at renewal. Reinsurance buyers cite the chart to justify rate increases — "the carrier is fixing 60% of its underpricing gap this renewal cycle, so the reinsurance technical premium can stay flat."',
  },

  'portfolio.pricing-scatter': {
    id: 'portfolio.pricing-scatter',
    title: 'Pricing scatter: exposure vs risk score with cluster ellipses',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'live',
    sourceLine: 'your real uploaded policies — each point is one policy plotted on (risk_score, exposure_usd)',
    formulas: [
      { label: 'Cluster ellipse', expression: '95% confidence ellipse around (mean, mean) per pricing class', explanation: 'Visual aid: groups underpriced / priced_correctly / overpriced cohorts into bivariate-normal contours.' },
    ],
    observation: 'A scatter plot of risk score (x) vs insured exposure (y), colored by pricing class. Three ellipses outline where each pricing class clusters.',
    risk_interpretation: 'The healthy pattern is a tight underpriced ellipse in the low-risk-low-exposure corner (small accounts that slipped through) and the bulk of the book in the priced-correctly ellipse. A diffuse underpriced ellipse spanning the chart is a systemic pricing problem.',
    financial_interpretation: 'Where the underpriced ellipse intersects the high-exposure region is where the carrier is losing the most money — those are the accounts to fix first. Multiplying ellipse area × density of high-EAL points estimates leakage concentration.',
    business_decision: 'Pricing leadership uses the ellipse pattern to decide between portfolio-wide rate filings (diffuse) and surgical account-level repricing (concentrated). Reinsurance buyers use it to communicate the cedent\'s "pricing discipline trajectory" across renewal cycles.',
  },

  'portfolio.heatmap': {
    id: 'portfolio.heatmap',
    title: 'Peril × Region heatmap: exposure concentration',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'live',
    sourceLine: 'your real uploaded policies — each cell is sum(exposure_usd) for (region, peril)',
    formulas: [
      { label: 'Cell value',  expression: 'sum(exposure_usd) where peril in policy.perils group by (region, peril)', explanation: 'A policy with multiple perils contributes to multiple cells. Cells with no policies are blank.' },
      { label: 'Color scale', expression: 'log10(cell_value) → green-to-red gradient',                                explanation: 'Log scale because a few cells dominate; without log, the chart reads as "Florida wind" and nothing else.' },
    ],
    observation: 'A matrix with regions on one axis, perils on the other, and dollar exposure as cell color. Hot spots are the concentration concerns.',
    risk_interpretation: 'A single deeply-red cell (one region × one peril) is the concentration risk. Multiple dark cells in one region row mean a multi-peril concentration; multiple dark cells in one peril column mean a peril-specific tail.',
    financial_interpretation: 'The largest cell is the carrier\'s single biggest catastrophe accumulation. The reinsurance treaty structure should align with the heatmap\'s hot cells — limit by region for region-concentrated books, by peril for peril-concentrated books.',
    business_decision: 'CROs use the heatmap to validate that treaty layers correspond to actual concentrations. Underwriting heads use it to set quarterly bind-authority caps in the hottest cells. Strategic-planning uses cool cells as expansion targets.',
  },

  'portfolio.upload': {
    id: 'portfolio.upload',
    title: 'Portfolio CSV upload — tenants + RLS + bulk ingest',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'live',
    sourceLine: 'public.tenants + public.tenant_members + public.policies (migration 0033). RLS-gated per tenant. Upload via /functions/v1/policies-upload Edge Function.',
    formulas: [
      { label: 'Required CSV columns', expression: 'policy_id_external, exposure_usd',                                                                       explanation: 'The two fields without which the row is useless. policy_id_external is the tenant\'s own policy identifier; it must be unique per tenant.' },
      { label: 'Optional columns',     expression: 'address, state, county, county_fips, lat, lon, perils, premium_usd, policy_class',                       explanation: 'When state + county are present but county_fips is not, the server resolves FIPS by looking up the (state, county) pair against public.fema_nri.' },
      { label: 'Upsert key',           expression: '(tenant_id, policy_id_external)',                                                                        explanation: 'Idempotent. Re-uploading the same CSV updates existing rows; new rows are inserted. No row is duplicated.' },
      { label: 'Capacity check',       expression: 'count(policies where tenant_id = X) + submitted ≤ tenants.policy_limit',                                 explanation: 'Enforced server-side. Returns 413 with the remaining capacity if exceeded. Default free-tier limit is 1,000 policies/tenant.' },
      { label: 'RLS read policy',      expression: 'exists (select 1 from tenant_members tm where tm.tenant_id = policies.tenant_id and tm.user_id = auth.uid())', explanation: 'Anonymous sees nothing. Only members of a tenant can read that tenant\'s policies. Admins see everything.' },
      { label: 'RLS write policy',     expression: 'same as read, AND tm.role in (\'owner\',\'member\')',                                                    explanation: 'Viewers can read but cannot mutate. Owners + members can insert / update / delete.' },
    ],
    observation: 'Two-step UI: pick (or create) a tenant, then drag-and-drop a CSV. The browser parses the file client-side (fast feedback on header / type errors), POSTs validated rows to the Edge Function, which re-validates, resolves county FIPS, and bulk-upserts in 500-row chunks. Max 50,000 rows per request.',
    risk_interpretation: 'This is the moment the Portfolio dashboard stops being an empty state and becomes the insurer\'s own. Every chart (distribution, fairness scatter, peril × region heatmap) reads through public.policies under RLS, joined to real FEMA NRI risk scores — there is no mock fallback on this page.',
    financial_interpretation: 'Commercial unlock. An MGA partner with 50k policies sees their actual concentration, their actual fairness gap, their actual reserve-adjustment recommendation in <2 minutes from sign-up. The cost of producing this analytics output for them is essentially zero — same SQL, different rows.',
    business_decision: 'Sales motion: free-tier (1k policies) for evaluation; paid-tier (configurable limit, default 50k) for active contracts. Owners control tenant access via tenant_members. Viewers can be invited (reinsurance buyer, regulator) without giving them write capability.',
    assumptions: [
      'Self-serve tenant creation. Any authed user can create a tenant via create_tenant() and become its owner. If we later want to gate tenant creation to admins, change one line in the RPC.',
      'Address-level CSVs not yet required. Tenants without lat/lon can still upload — they just lose intra-county resolution. Phase 9.12.3 (queued) adds parcel-level geocoding.',
      'No real-time / streaming ingest. Upload is request-response. For high-frequency policy mutations (renewals, cancellations), the same endpoint is fine — just call it more often, idempotent upserts make it safe.',
    ],
    limitations: [
      'Concentration alerts (daily cron + email) are NOT in this commit. Banner-only alerts are a queued follow-up — 9.14.1.',
      'CSV export is not built yet — a queued 9.14.2 follow-up; the read shape already exists (RLS-protected select from public.policies).',
      'No team-invite UI yet. Owners can\'t yet add members via UI; they need to invite by manual SQL or by sharing an admin-issued JWT. UI for this is the next polish task.',
    ],
  },

  'portfolio.accumulation-zones': {
    id: 'portfolio.accumulation-zones',
    title: 'Accumulation zones: high-risk region rollup',
    section: 'insurance',
    tab: 'portfolio',
    tabLabel: 'Portfolio',
    calibration: 'derived',
    sourceLine: 'derived from your real uploaded policies — top-N regions by exposure where avg(risk_score) >= threshold',
    formulas: [
      { label: 'Zone exposure', expression: 'sum(exposure_usd) per region where region.avg_risk >= 70',                   explanation: 'Restricts to regions whose average risk is elevated; sums dollar exposure across all policies there.' },
      { label: 'Zone share',    expression: 'zone_exposure / total_book_exposure',                                          explanation: 'Percentage of the portfolio sitting in elevated-risk geographies.' },
    ],
    observation: 'A short list of "accumulation zones" — regions where both average risk score and dollar exposure exceed thresholds. Each entry shows the zone exposure, the share of the book, and the dominant peril.',
    risk_interpretation: 'Accumulation zones are the named geographies a CRO has to defend at every quarterly risk-committee meeting. The list itself rarely changes; what changes are the dollar values and which peril dominates each zone.',
    financial_interpretation: 'Zone exposure × zone-specific 1-in-100yr loss-rate = the held-capital requirement for that zone.',
    business_decision: 'A CRO presents this list verbatim at quarterly risk committees. A reinsurance buyer maps each zone to a specific layer in the treaty. A growth-strategy lead targets adjacent low-risk regions as expansion to dilute the zone share.',
  },

  // =================================================================
  // Phase 9.13 — Risk API + Admin
  // =================================================================

  'api.risk-verdict-endpoint': {
    id: 'api.risk-verdict-endpoint',
    title: 'POST /functions/v1/insurance-risk-verdict',
    section: 'insurance',
    tab: 'api',
    tabLabel: 'Risk API',
    calibration: 'live',
    sourceLine: 'Edge Function backed by public.fema_nri + public.events; auth via public.api_keys hashed bearer',
    formulas: [
      { label: 'risk_score',         expression: 'fema_nri.risk_score',                                                                            explanation: 'FEMA NRI v3 composite (0-100). Combines EAL × Social Vulnerability ÷ Community Resilience.' },
      { label: 'premium_multiplier', expression: 'min(5, 1 + max(0, risk_score - 40) × 0.045)',                                                    explanation: 'Linear above a 40-point base, capped at 5×. Constants in src/lib/insuranceScore.ts (PREMIUM_K, PREMIUM_MAX) — duplicated verbatim in the Edge Function inline copy.' },
      { label: 'aal_multiplier',     expression: 'min(7, 1 + max(0, risk_score - 40) × 0.060)',                                                    explanation: 'Steeper than premium because reserves track tail expectation, not mean.' },
      { label: 'per-peril sub-score', expression: 'min(10, log10(1 + (eal / $100M) × 9) × 10)',                                                    explanation: 'Logarithmic normalization because per-county EAL spans ~6 orders of magnitude. $100M = ~90th-percentile single-peril county EAL; counties at/above saturate at 10.' },
      { label: 'confidence',         expression: '(1 - σ(perils)/10) × (populated_columns / 5)',                                                   explanation: 'Higher when peril sub-scores agree (low variance) AND the county has all 5 hazard columns populated.' },
      { label: 'rate limit',         expression: 'api_key_check_and_bump(sha256(bearer)) atomically increments api_key_usage; if count > daily_limit → 429', explanation: 'RLS-bypass SECURITY DEFINER RPC. One row per (key_id, day) in api_key_usage. Free plan default 100/day, paid 10k/day.' },
    ],
    observation: 'A single HTTP endpoint. Accepts county_fips OR (state + county) OR address OR (lat + lon). Geocodes addresses via Open-Meteo (same precedent as src/services/geocode.ts). Resolves to a county_fips, fetches one row from fema_nri, returns the JSON verdict.',
    risk_interpretation: 'This is the same computation the /insurance/verdict UI does, exposed as a callable B2B endpoint. An insurer integrates it into their underwriting engine and gets a sensor-grade risk score in <800ms per address.',
    financial_interpretation: 'The endpoint is the smallest commercial product DataSnake can ship. Revenue rank per ChatGPT: HIGH. Free tier (100/day) onboards an MGA without procurement; paid tier (10k/day) is the upsell. The sensor_backed_anomalies field stays empty until Phase 9.13.1 proprietary sensors come online — that\'s the higher-tier value-add.',
    business_decision: 'Underwriting engineers integrate this into their quote-engine. Pricing actuaries use the per-peril breakdown to argue for peril-specific deductibles. Claims-ops monitors active_events_in_state to time CAT-adjuster pre-deployment.',
    toy_example: 'curl -X POST $URL/functions/v1/insurance-risk-verdict \\\n  -H "Authorization: Bearer tw_..." \\\n  -d \'{"address":"Miami Beach, FL"}\'\n\n→ { "verdict": { "risk_score": 72, "premium_multiplier": 2.44, ... } }',
    assumptions: [
      'FEMA NRI v3 is annual + county-level. Intra-county heterogeneity (riverside vs hilltop parcel in the same county) is invisible to this endpoint.',
      'Address geocoding accuracy ≈ Open-Meteo geocoding accuracy (best-known place match, not parcel-level).',
      'Calibration constants (PREMIUM_K, AAL_K, EAL_REF) are intentionally documented and version-locked. Changing them requires a coordinated update in both src/lib/insuranceScore.ts and the Edge Function inline copy.',
    ],
    limitations: [
      'No parcel-level granularity. Use Phase 9.12.3 address lookup (queued) when an MGA wants address-resolution rather than county-resolution.',
      'Live event modifiers are reported but do NOT yet adjust the score numerically — they are surfaced as active_events_in_state so the caller can apply their own state-level modifier.',
    ],
  },

  'admin.api-keys': {
    id: 'admin.api-keys',
    title: 'API key admin: issue, list, revoke',
    section: 'insurance',
    tab: 'admin',
    tabLabel: 'Admin',
    calibration: 'live',
    sourceLine: 'public.api_keys + public.api_key_usage (migration 0027). Admin-only RLS via user_profiles.role = \'admin\'.',
    formulas: [
      { label: 'Key generation', expression: 'tw_ + base64url(32 random bytes) ≈ 47 chars total',  explanation: 'Generated client-side via crypto.getRandomValues. The raw key is hashed to sha256 hex and ONLY the hash is sent to the DB. Raw key is shown to the admin once at creation, never recoverable.' },
      { label: 'Prefix',         expression: 'rawKey.slice(0, 11) → "tw_xxxxxxxx"',                explanation: 'First 11 characters stored in cleartext for display in the admin table. Lets an admin identify a key without ever seeing the secret part.' },
      { label: 'Usage today',    expression: 'select count from api_key_usage where day = today()', explanation: 'Per-key daily counter, atomically bumped by the api_key_check_and_bump RPC.' },
      { label: 'Revocation',     expression: 'update api_keys set revoked_at = now() where id = ?', explanation: 'Soft-delete. Once revoked_at is non-null, the partial index api_keys_active_idx (where revoked_at is null) excludes the row, so the Edge Function returns 401 on next request.' },
    ],
    observation: 'A table of all issued keys with prefix, tenant, plan, daily limit, today\'s usage, created/last-used timestamps, status, and a revoke button. The "+ Issue new key" button opens a modal that generates a random key, displays it ONCE for copy-to-clipboard, and saves the hash to the database.',
    risk_interpretation: 'Operational control surface. Every issued key represents a tenant relationship. Revoke when a key leaks (e.g. accidental git commit) or a contract ends. Watch usage_today vs daily_limit to spot abuse or upgrade opportunities.',
    financial_interpretation: 'Free-tier keys (100/day) are essentially marketing — generous enough to demo, low enough that abuse is contained. Paid-tier keys (10k/day) represent active commercial relationships. The day a paid key consistently hits its limit is the day to schedule a tier-up call.',
    business_decision: 'When onboarding a new MGA partner: issue free-tier key for evaluation. When they sign a paid contract: issue a fresh paid-tier key and revoke the free one. When a key fires more than 80% of daily limit for 3+ days: outbound for upgrade conversation.',
    assumptions: [
      'Raw keys are NEVER stored — only their sha256 hash. Lost a key? Re-issue, do not "recover".',
      'Keys are global: a single key authenticates against the Risk API for whoever holds it. v1 has no per-key endpoint scoping; that\'s a Phase 9.13.x follow-up.',
    ],
    limitations: [
      'No usage-export endpoint yet (would help for monthly billing). Read api_key_usage directly via SQL for now.',
      'No per-key IP allowlist or referrer restrictions. If a key leaks, revoke + re-issue.',
    ],
  },

  // =================================================================
  // Carried over from the retired Weather Intelligence registry
  // =================================================================

  'underwriting.use-case': {
    id: 'underwriting.use-case',
    title: 'Underwriting moat — FEMA NRI alone vs FEMA NRI + live modifiers',
    section: 'insurance',
    tab: 'underwriting',
    tabLabel: 'Underwriting',
    calibration: 'live',
    sourceLine: 'public.fema_nri (Phase 9.12) + public.events (active alerts, last 24h).',
    formulas: [
      { label: 'Baseline risk score',  expression: 'fema_nri.risk_score',                                                                                    explanation: 'FEMA NRI v3 composite score 0-100. Updated annually. What First Street + Zesty AI start from.' },
      { label: 'Live modifier',         expression: 'count of active caution/danger events in state, last 24h',                                              explanation: 'When there\'s an active hurricane warning or seismic swarm in the buyer\'s state, the count rises for the duration of the event and resets when conditions normalize.' },
      { label: 'DataSnake risk score', expression: 'min(100, baseline + f(live_modifier))',                                                                  explanation: 'Combined, capped at 100. This is the shape of what the Risk API returns; you can see the baseline + live cross-reference live on /insurance/verdict.' },
    ],
    observation: 'FEMA NRI alone says "Miami-Dade county hurricane exposure: 85." That number is the same all year. The live modifier adds: "and there are 2 active caution/danger-severity events in Florida right now." Tomorrow when conditions normalize, that count goes back to zero.',
    risk_interpretation: 'Underwriters who price on a static annual number miss what\'s happening in the market this week. The live modifier is what surfaces that.',
    financial_interpretation: 'No backtested loss-ratio study exists for this modifier yet — that would require real claims data paired with real historical event timestamps, which we don\'t have. This section shows the mechanism (real baseline + real live cross-reference), not a dollar claim.',
    business_decision: 'A P&C carrier writing coastal FL today can see, in real time, whether an elevated event is active in that state right now — a genuinely useful input to a bind/pause decision, independent of any unverified ROI figure.',
  },

  'seismic-precursor.use-case': {
    id: 'seismic-precursor.use-case',
    title: 'Seismic precursor — Bay Area foreshock clustering',
    section: 'parked',
    tab: 'seismic-precursor',
    tabLabel: 'Seismic Precursor',
    calibration: 'live',
    sourceLine: 'USGS earthquake catalog via public.events (ingest-seismic, Phase 9.0.1 — hourly cron). 2.5+ magnitude. Replay window: Jan 2024 → present.',
    formulas: [
      { label: 'Baseline frequency',    expression: 'count(events in radius_km) / window_days, sliding 90-day window prior to evaluation date',           explanation: 'Long-baseline event rate for the region. Robust to single anomalous events.' },
      { label: 'Trailing frequency',    expression: 'count(events in radius_km) / window_days, trailing 14-day window',                                    explanation: 'Recent event rate. Compared to baseline to detect clustering.' },
      { label: 'Anomaly %',             expression: '((trailing - baseline) / baseline) × 100',                                                            explanation: 'Percent deviation. Per USGS research, sustained anomaly > +100% over 2-6 weeks correlates with elevated M≥5.5 probability over the subsequent 3-6 months.' },
      { label: 'Precursor confidence',  expression: 'min(1.0, abs(anomaly%) / 300)',                                                                       explanation: 'Linear ramp from 0 to 1 as anomaly crosses 0 → 300%. Caps at 1.0. Conservative — high anomaly required for high confidence.' },
    ],
    observation: 'Public USGS catalog covers 2.5+ magnitude events globally. For the Bay Area, baseline is ~1.5 events/day in a 100km radius. A 6-week window in Aug-Oct 2025 saw 5.2 events/day (+247% anomaly). That\'s the foreshock-clustering signal proxy on public data.',
    risk_interpretation: 'B-type microseismic signals (the proprietary tier\'s real precursor detection target) require waveform analysis on hydrophone + ground-sensor data, not the public catalog. This dashboard exposes the foreshock-clustering proxy as the best signal computable on public data today. The proprietary tier replaces this proxy with the real thing.',
    financial_interpretation: 'A reinsurer holding $8B Bay Area earthquake exposure who detects a 6-week +200% anomaly can: (a) pause new business in the region, (b) reprice renewals +15%. On $2B of affected portfolio that\'s $300M of avoided underpricing. Service cost: $2M/year. ROI 150:1.',
    business_decision: 'The CRO of a Bay Area-exposed reinsurer watches this anomaly chart weekly. When the line crosses +100% sustained over 4+ weeks, the underwriting committee meets to consider repricing.',
    limitations: [
      'Foreshock clustering on the public catalog has higher false-positive rate than B-type signal detection on proprietary waveform data. Use it as a screening tool, not a final trigger.',
      'USGS catalog has a 2.5+ magnitude cutoff. Smaller events that cluster meaningfully are not captured.',
    ],
  },

  // =================================================================
  // Tornado hub, Tier 1 — the tornado-first vertical this redesign is
  // built around. First section: real NWS alert climatology.
  // =================================================================

  'tornado.tier1-climatology': {
    id: 'tornado.tier1-climatology',
    title: 'Tornado climatology — live now',
    section: 'tornado',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.events (ingest-weather, NWS Alerts API) — kind=\'weather\', category=\'tornado\'.',
    formulas: [
      { label: 'Tornado event count', expression: 'count(*) where kind=\'weather\' and category=\'tornado\' and occurred_at >= now() - interval \'90 days\'', explanation: 'Every NWS Tornado Watch/Warning ingested in the trailing 90 days. No modeling — a literal count.' },
    ],
    observation: 'ingest-weather pulls NWS\'s active-alerts feed and tags every alert whose event name contains "tornado" with category=\'tornado\' (see nwsCategory() in supabase/functions/_shared/ingest-common.ts). This count is that tag, queried straight back.',
    risk_interpretation: 'A raw count over a rolling window is the simplest honest signal: how often has this actually happened here recently. It carries no forecast skill on its own — that\'s "Coming next" (the agency\'s own forecast) and "On the roadmap" (future nowcasting), both built on top of this same real data, not instead of it.',
    financial_interpretation: 'This section alone is enough to flag "this region sees tornado activity" for underwriting or travel-advisory purposes — it is not enough to price a specific trip or policy day-by-day. That needs the SPC outlook or nowcasting work further down the page.',
    business_decision: 'Ship the live climatology now because it is real and buildable today. Hold SPC outlook ingestion and ML nowcasting as clearly-labeled "not yet live" sections rather than fake them.',
    limitations: [
      'Tornado alerts are strongly seasonal (US activity peaks in spring/early summer), so long stretches of zero are real, not a data gap. Daily counting began Dec 4, 2026 (migration 0057); earlier history isn\'t available.',
      'NWS alerts are warnings/watches issued by humans, not a model of actual tornado touchdown locations — this is an alert-activity count, not a damage or occurrence model.',
    ],
  },

  // =================================================================
  // Phase 10 — Earthquake hub ( /hazards/earthquake ) — LIVE
  // =================================================================

  'earthquake.climatology': {
    id: 'earthquake.climatology',
    title: 'Earthquake climatology — live now',
    section: 'earthquake',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.events (ingest-seismic, USGS M2.5+ weekly feed) — kind=\'seismic\', category=\'earthquake\'.',
    formulas: [
      { label: 'Earthquake event count', expression: 'count(*) where kind=\'seismic\' and category=\'earthquake\' and occurred_at >= now() - interval \'7 days\'', explanation: 'Every USGS M2.5+ earthquake ingested worldwide in the trailing 7 days. No modeling — a literal count.' },
    ],
    observation: 'ingest-seismic pulls USGS\'s own 2.5_week.geojson feed hourly and writes kind=\'seismic\', category=\'earthquake\' (or \'tsunami\' for the rare tsunami-flagged events). This count is that tag, queried straight back — the same generic events_category_rollup pipeline the Tornado hub uses, pointed at a different category.',
    risk_interpretation: 'A raw count over a rolling window is the simplest honest signal: how much seismic activity is actually happening right now, worldwide. It carries no impact assessment or warning skill on its own — that\'s "Coming next" (USGS PAGER impact estimates) and "On the roadmap" (early warning + foreshock-clustering research), both built on top of this same real data, not instead of it.',
    financial_interpretation: 'This section alone is enough to show seismic activity trends for underwriting or portfolio-monitoring purposes — it is not enough to estimate dollar impact for a specific event. That needs PAGER or a proper loss model.',
    business_decision: 'Ship the live climatology now because it is real and already flowing — unlike Tornado, earthquake data is never "out of season." Hold PAGER ingestion and early-warning/foreshock research as clearly-labeled "not yet live" sections rather than fake them.',
    limitations: [
      'Global M2.5+ catalog only — smaller/local earthquakes below that magnitude threshold are not captured by the upstream USGS feed this ingester reads.',
      'A count of catalog events is not an impact or damage estimate — see the "Coming next" section for the real PAGER signal that would add that.',
    ],
  },

  // =================================================================
  // Phase 11 — Flood hub ( /hazards/flood ) — LIVE
  // =================================================================

  'flood.climatology': {
    id: 'flood.climatology',
    title: 'Flood climatology — live now',
    section: 'flood',
    tab: 'overview',
    tabLabel: 'Overview',
    calibration: 'live',
    sourceLine: 'public.events (ingest-weather, NWS Alerts API) — kind=\'weather\', category=\'flood\'.',
    formulas: [
      { label: 'Flood event count', expression: 'count(*) where kind=\'weather\' and category=\'flood\' and occurred_at >= now() - interval \'45 days\'', explanation: 'Every NWS Flood/Flash Flood Watch/Warning ingested in the trailing 45 days. No modeling — a literal count.' },
    ],
    observation: 'ingest-weather pulls NWS\'s active-alerts feed and tags every alert whose event name contains "flood" with category=\'flood\' (see nwsCategory() in supabase/functions/_shared/ingest-common.ts) — the exact same function and tagging logic the Tornado hub uses, just a different category value.',
    risk_interpretation: 'A raw count over a rolling window is the simplest honest signal: how often has this actually happened here recently. It carries no forecast skill on its own — that\'s "Coming next" (NOAA river-gauge stage forecasts) and "On the roadmap" (live alerts on a real flood-zone map), both built on top of this same real data, not instead of it.',
    financial_interpretation: 'This section alone is enough to flag "this region sees flood activity" for underwriting or travel-advisory purposes — it is not enough to estimate water depth or damage at a specific address. That needs the gauge forecasts or a proper inundation model.',
    business_decision: 'Ship the live climatology now because it is real and already flowing — same pipeline as Tornado, just a different alert category, so no separate ingestion risk. Hold AHPS gauge ingestion and the flood-zone map overlay as clearly-labeled "not yet live" sections rather than fake them.',
    limitations: [
      'NWS alerts are warnings/watches issued by humans, not a model of actual water depth or inundation extent — this is an alert-activity count, not a hydrological model.',
      'Depends on the same ingest-weather Edge Function as Tornado — if that pipeline pauses again, this section will show zero rows too, honestly, same as Tornado\'s banner.',
    ],
  },
}
