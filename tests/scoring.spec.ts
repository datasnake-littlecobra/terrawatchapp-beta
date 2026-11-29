import { describe, it, expect } from 'vitest'
import {
  computeSafety,
  scoreSeismic,
  scoreWeather,
  scoreSpace,
  scoreTide,
  reasonsFromEvents,
  verdictFromScore,
} from '@/lib/scoring'
import type { Quake } from '@/services/usgs'
import type { ForecastBundle } from '@/services/openMeteo'
import type { FeedEvent } from '@/types/dataSource'

const now = new Date()

function weatherEvent(category: string, severity: FeedEvent['severity'], title = category): FeedEvent {
  return {
    id: `nws:${category}`,
    kind: 'weather',
    category,
    severity,
    title,
    summary: '',
    timestamp: now,
    locationLabel: 'Test County',
  }
}

function quake(mag: number, hoursAgo = 6, distanceKm = 20): Quake {
  return {
    id: `q-${mag}-${hoursAgo}`,
    magnitude: mag,
    place: 'Test zone',
    time: new Date(now.getTime() - hoursAgo * 3_600_000),
    lat: 0,
    lon: 0,
    depthKm: 10,
    distanceKm,
  }
}

function calmForecast(): ForecastBundle {
  return {
    current: { tempC: 20, windKph: 8, weatherCode: 0 },
    daily: Array.from({ length: 7 }, (_, i) => ({
      date: `2026-04-${String(i + 1).padStart(2, '0')}`,
      tempMaxC: 22,
      tempMinC: 12,
      precipMm: 0,
      precipProb: 10,
      windMaxKph: 12,
      weatherCode: 1,
    })),
  }
}

describe('scoring — all green', () => {
  it('returns a high score and safe band with no reasons', () => {
    const result = computeSafety({
      recentQuakes: [],
      historicalQuakes: [],
      forecast: calmForecast(),
      kpNow: { kp: 2, time: now },
      kpForecast: [{ kp: 2, time: now }],
    })
    expect(result.score).toBeGreaterThanOrEqual(90)
    expect(result.band).toBe('safe')
    expect(result.reasons).toHaveLength(0)
  })
})

describe('scoring — seismic danger', () => {
  it('drops the seismic subscore when a strong recent quake is nearby', () => {
    const s = scoreSeismic({ recentQuakes: [quake(6.1, 3, 40)] })
    expect(s.score).toBeLessThan(50)
    expect(s.reasons[0]?.source).toBe('seismic')
    expect(s.reasons[0]?.tone).toBe('danger')
  })
})

describe('scoring — weather severe', () => {
  it('penalizes thunderstorms in the trip window', () => {
    const fc = calmForecast()
    if (fc.daily[2]) fc.daily[2].weatherCode = 95
    const w = scoreWeather({ forecast: fc, tripDays: 5 })
    expect(w.score).toBeLessThan(80)
    expect(w.reasons[0]?.tone).toBe('danger')
  })
})

describe('scoring — space weather', () => {
  it('flags a Kp 7 geomagnetic storm', () => {
    const s = scoreSpace({
      kpNow: { kp: 3, time: now },
      kpForecast: [{ kp: 7, time: now }],
    })
    expect(s.score).toBeLessThanOrEqual(25)
    expect(s.reasons[0]?.source).toBe('space')
  })
})

describe('scoring — tide missing', () => {
  it('skips tide subscore when not coastal', () => {
    const t = scoreTide({ coastal: false })
    expect(t).toBeNull()
  })
  it('composite re-weights when tide is null', () => {
    const r = computeSafety({
      recentQuakes: [quake(5.0, 2, 15)],
      forecast: calmForecast(),
      kpNow: { kp: 2, time: now },
    })
    expect(r.subscores.tide).toBeNull()
    expect(r.score).toBeLessThan(100)
  })
})

describe('verdictFromScore', () => {
  it('maps score bands to verdicts', () => {
    expect(verdictFromScore(85)).toBe('go')
    expect(verdictFromScore(55)).toBe('caution')
    expect(verdictFromScore(20)).toBe('reconsider')
  })
})

describe('scoring — multiple concurrent reasons', () => {
  it('surfaces more than one seismic reason for a cluster of quakes', () => {
    const s = scoreSeismic({ recentQuakes: [quake(5.5, 2, 15), quake(4.1, 4, 60)] })
    expect(s.reasons.length).toBeGreaterThanOrEqual(2)
  })

  it('surfaces more than one weather reason when storms and high wind co-occur', () => {
    const fc = calmForecast()
    if (fc.daily[0]) {
      fc.daily[0].weatherCode = 95
      fc.daily[0].windMaxKph = 60
    }
    const w = scoreWeather({ forecast: fc, tripDays: 1 })
    expect(w.reasons.length).toBe(2)
  })
})

describe('reasonsFromEvents', () => {
  it('ignores non-weather events', () => {
    const r = reasonsFromEvents([
      { id: 'usgs:1', kind: 'seismic', severity: 'danger', title: 'M5 quake', summary: '', timestamp: now, category: 'earthquake' },
    ])
    expect(r).toHaveLength(0)
  })

  it('surfaces one row per distinct hazard category', () => {
    const r = reasonsFromEvents([
      weatherEvent('tornado', 'danger', 'Tornado Watch #247'),
      weatherEvent('flood', 'caution', 'Flash Flood Watch'),
    ])
    expect(r).toHaveLength(2)
    expect(r.map((x) => x.headline)).toEqual(['Tornado Watch #247', 'Flash Flood Watch'])
  })

  it('dedupes same-category events, keeping the worst severity', () => {
    const r = reasonsFromEvents([
      weatherEvent('tornado', 'caution', 'Tornado Watch #1'),
      weatherEvent('tornado', 'danger', 'Tornado Warning #2'),
    ])
    expect(r).toHaveLength(1)
    expect(r[0]?.tone).toBe('danger')
  })
})
