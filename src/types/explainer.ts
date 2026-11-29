// TerraWatch — Phase 9.12.2 / Phase 3 (honesty-UI promotion): per-card
// "How is this calculated?" panels, shared app-wide.
//
// MetricExplainer is the shape of one inline explainer entry. The full
// set lives in src/data/explainers.ts keyed by card-id (e.g.
// 'overview.hero-counters', 'portfolio.fairness-scatter'). Both the
// MetricInfoPanel component and each vertical's GlossaryView render
// against this shape.
//
// The four prose blocks (observation / risk_interpretation /
// financial_interpretation / business_decision) follow the teaching
// framework used in the companion docs: raw signal → risk concept →
// dollar implication → underwriter action.
//
// `section` is the vertical an entry belongs to ('insurance', 'parked',
// a future 'tornado', ...). It is deliberately a plain string rather
// than a closed union — same rationale as FeedEventCategory in
// src/types/dataSource.ts: new verticals (Tornado hub, Seismic hub, ...)
// should be able to add entries without editing this file. `tab` stays
// the per-page sub-navigation key *within* a section (which tab-strip
// entry a card belongs to) — TAB_ORDER / TAB_LABELS / TAB_ROUTES are
// keyed by section so each vertical owns its own tab list.

export type Calibration = 'live' | 'calibrated' | 'derived'

export interface ExplainerFormula {
  label: string
  expression: string
  explanation: string
}

export interface MetricExplainer {
  id:            string                       // 'overview.hero-counters'
  title:         string                       // panel header
  section:       string                       // 'insurance' | 'parked' | ...
  tab:           string                       // sub-nav key within the section
  tabLabel:      string                       // 'Overview', 'Portfolio', etc.
  calibration:   Calibration
  sourceLine:    string                       // 'public.fema_nri (live)' or 'calibrated against RMS 2018'
  formulas:      ExplainerFormula[]
  observation:               string
  risk_interpretation:       string
  financial_interpretation:  string
  business_decision:         string
  toy_example?:              string
  assumptions?:              string[]
  limitations?:              string[]
}

// Per-section tab lists. Each section owns its own tab order/labels/
// routes; a vertical that doesn't appear here (e.g. 'parked') simply
// has no glossary tab-strip rendering against it.
export const TAB_ORDER: Record<string, string[]> = {
  insurance: [
    'overview',
    'verdict',
    'map',
    'ep-curves',
    'parametric',
    'underwriting',
    'portfolio',
    'claims',
    'pipeline',
    'api',
    'admin',
  ],
  tornado: ['overview'],
}

export const TAB_LABELS: Record<string, Record<string, string>> = {
  insurance: {
    'overview':     'Overview',
    'verdict':      'Risk Verdict',
    'map':          'Command Center',
    'ep-curves':    'EP Curves',
    'parametric':   'Parametric',
    'underwriting': 'Underwriting',
    'portfolio':    'Portfolio',
    'claims':       'Claims',
    'pipeline':     'Pipeline',
    'api':          'Risk API',
    'admin':        'Admin',
  },
  tornado: {
    'overview': 'Overview',
  },
}

export const TAB_ROUTES: Record<string, Record<string, string>> = {
  insurance: {
    'overview':     '/insurance',
    'verdict':      '/insurance/verdict',
    'map':          '/insurance/map',
    'ep-curves':    '/insurance/ep-curves',
    'parametric':   '/insurance/parametric',
    'underwriting': '/insurance/underwriting',
    'portfolio':    '/insurance/portfolio',
    'claims':       '/insurance/claims',
    'pipeline':     '/insurance/pipeline',
    'api':          '/insurance/api',
    'admin':        '/admin/api-keys',
  },
  tornado: {
    'overview': '/hazards/tornado',
  },
}
