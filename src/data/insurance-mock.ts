// TerraWatch / DataSnake — Insurance Intelligence shared types + helpers.
//
// Phase 9 rebuild: this file used to hold ~250 lines of hand-written
// mock data (RISK_VERDICTS, PORTFOLIO_POLICIES, and others already cut
// — EP_CURVES, RISK_CELLS, PARAMETRIC_CONTRACTS, CLAIMS_EVENTS). Every
// /insurance page now reads real data (FEMA NRI + public.events +
// public.policies) — see src/services/insurance.ts and
// src/services/policies.ts. What's left here is the shared Peril/
// RiskLabel vocabulary and small formatting helpers both real pages
// still use.

// ---------- Types ----------------------------------------------------

export type Peril = 'flood' | 'seismic' | 'wind' | 'wildfire' | 'surge'
export type RiskLabel = 'LOW' | 'MODERATE' | 'ELEVATED' | 'HIGH' | 'CRITICAL'

// ---------- Helpers ---------------------------------------------------

export function fmtUsd(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return '—'
  if (usd >= 1e12) return `$${(usd / 1e12).toFixed(2)}T`
  if (usd >= 1e9)  return `$${(usd / 1e9).toFixed(2)}B`
  if (usd >= 1e6)  return `$${(usd / 1e6).toFixed(1)}M`
  if (usd >= 1e3)  return `$${(usd / 1e3).toFixed(0)}K`
  return `$${usd.toFixed(0)}`
}
