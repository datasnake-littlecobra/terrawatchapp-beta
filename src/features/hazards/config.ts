// Phase 12c — one config entry per Hazard Hub. The tabbed layout
// (HazardHubLayout + Overview/Metrics/Data tabs) is generic; everything
// hazard-specific lives here, so adding a hazard is a config entry, not a
// new page.

export type HazardSlug = 'earthquake' | 'flood' | 'tornado'

export interface RoadmapCard {
  title: string
  body: string
}

export interface HazardConfig {
  slug: HazardSlug
  kind: string                 // public.events.kind
  category: string             // public.events.category
  title: string                // 'Earthquake'
  headline: string
  intro: string
  noun: string                 // KPI tile noun, e.g. 'M2.5+ earthquakes'
  sourceLine: string           // where rows come from
  rawWindowDays: number        // raw retention-safe window for the Data tab
  months: number               // monthly trend length
  showMagnitude: boolean
  showActiveNow: boolean       // expiring alerts (NWS)
  regionLabel: string
  regionWindowDays: number
  explainerId: string
  quietNote?: string           // shown on Overview when nothing is active/stored
  roadmap: { next: RoadmapCard; later: RoadmapCard }
}

export const HAZARDS: Record<HazardSlug, HazardConfig> = {
  earthquake: {
    slug: 'earthquake',
    kind: 'seismic',
    category: 'earthquake',
    title: 'Earthquake',
    headline: 'Earthquakes worldwide, live',
    intro: 'Every M2.5+ earthquake in the USGS catalog, ingested hourly — with 24 months of official USGS history for context.',
    noun: 'M2.5+ earthquakes',
    sourceLine: 'public.events — ingest-seismic Edge Function (USGS M2.5+ feed, hourly cron); history backfilled from the USGS FDSN catalog.',
    rawWindowDays: 30,
    months: 24,
    showMagnitude: true,
    showActiveNow: false,
    regionLabel: 'Top regions',
    regionWindowDays: 7,
    explainerId: 'earthquake.climatology',
    roadmap: {
      next: {
        title: 'USGS PAGER impact estimates',
        body: 'For significant quakes, USGS publishes PAGER — a population and economic-loss impact estimate within ~30 minutes of the event. That\'s a different signal from a raw catalog count: the agency\'s own estimate of how bad this one actually is. Ingesting it is a separate build, not yet started. Nothing here is simulated in the meantime.',
      },
      later: {
        title: 'Early warning + foreshock clustering',
        body: 'Two longer-horizon research directions, both genuinely hard: sub-second earthquake early warning (ShakeAlert-style), and foreshock clustering as a precursor signal — a frequency anomaly against a region\'s baseline rate. Real research efforts, not a dashboard feature to bolt on. Parked here as a stated destination, not demoed.',
      },
    },
  },
  flood: {
    slug: 'flood',
    kind: 'weather',
    category: 'flood',
    title: 'Flood',
    headline: 'Flood alerts across the US, live',
    intro: 'NWS flood and flash-flood watches and warnings as they are issued — alerts, not measured flooding.',
    noun: 'flood alerts issued',
    sourceLine: 'public.events — ingest-weather Edge Function (NWS Alerts API), category tagged by nwsCategory(). Expired alerts are removed from raw storage but stay counted in the rollups.',
    rawWindowDays: 45,
    months: 12,
    showMagnitude: false,
    showActiveNow: true,
    regionLabel: 'States with stored flood alerts',
    regionWindowDays: 45,
    explainerId: 'flood.climatology',
    roadmap: {
      next: {
        title: 'NOAA river-gauge stage forecasts',
        body: 'NOAA\'s Advanced Hydrologic Prediction Service publishes actual water-level forecasts at specific river gauges — a real forecast of how high the water will get and when, not a count of past alerts. Ingesting it is a separate build, not yet started. Nothing here is simulated in the meantime.',
      },
      later: {
        title: 'Live alerts on a real flood-zone map',
        body: 'FEMA\'s National Flood Hazard Layer (the mapped flood zones) is already extracted and working in this codebase, just not wired into a live page yet. Combining it with the live alerts — "is my address in an active warning AND a mapped flood zone?" — is real, scoped work. Parked here as a stated destination, not demoed.',
      },
    },
  },
  tornado: {
    slug: 'tornado',
    kind: 'weather',
    category: 'tornado',
    title: 'Tornado',
    headline: 'Tornado alerts across the US, live',
    intro: 'NWS tornado watches and warnings as they are issued — alerts, not confirmed touchdowns.',
    noun: 'tornado alerts issued',
    sourceLine: 'public.events — ingest-weather Edge Function (NWS Alerts API), category tagged by nwsCategory().',
    rawWindowDays: 45,
    months: 12,
    showMagnitude: false,
    showActiveNow: true,
    regionLabel: 'States with stored tornado alerts',
    regionWindowDays: 45,
    explainerId: 'tornado.tier1-climatology',
    quietNote: 'The NWS alert feed is live — the same feed is delivering flood alerts right now. Zero is the real count: US tornado activity peaks in spring and early summer and is typically low in winter. Numbers fill in as alerts are issued.',
    roadmap: {
      next: {
        title: 'The Storm Prediction Center\'s own forecast',
        body: 'SPC publishes convective outlooks — the agency\'s actual forecast, not a count of past alerts. Ingesting that feed is a separate build (a new ingester), not yet started. This section will show the real outlook once it lands; nothing is simulated in the meantime.',
      },
      later: {
        title: 'True ML nowcasting',
        body: 'Genuine short-horizon tornado nowcasting from radar and model data is a 6–12+ month research effort, not a dashboard feature to bolt on. Parked here as a stated destination, not demoed.',
      },
    },
  },
}

export function getHazard(slug: string): HazardConfig | null {
  return (HAZARDS as Record<string, HazardConfig>)[slug] ?? null
}
