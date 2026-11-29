// TerraWatch — Phase 2/3 (Weather Intelligence retirement + honesty-UI
// promotion): shared MapLibre hazard-layer module.
//
// Extracted from the retired src/features/weather-intelligence/MapView.vue
// — the app's only real (non-mock) map-layer infrastructure. Three
// independent layers, each a plain function taking a MapLibre `Map`
// instance so any page can compose them:
//
//   1. FEMA NFHL flood zones      — addFemaNfhlLayer(map)
//   2. NASA FIRMS fire detections — addFirmsLayer(map, detections)
//   3. NOAA NWS sensor markers    — addNoaaNwsMarkers(map, sensors)
//
// No page currently wires these in (CommandCenterView.vue's map still
// renders calibrated mock RISK_CELLS, not these three real sources) —
// this module is prep for the future Tornado hub and/or a real
// /insurance/map upgrade. Nothing here is a stub: every function is
// the exact working logic that previously ran in MapView.vue.

import maplibregl from 'maplibre-gl'
import type { FirmsDetection, NoaaNwsSensor } from '@/services/weatherIntelligence'

// ---------------------------------------------------------------------
// Layer 1 — FEMA NFHL flood zones (WMS raster tiles, no auth required)
// ---------------------------------------------------------------------

export const FEMA_NFHL_SOURCE_ID = 'nfhl'
export const FEMA_NFHL_LAYER_ID = 'nfhl-layer'

/**
 * Adds the FEMA National Flood Hazard Layer as a raster WMS overlay.
 * Idempotent — a no-op if the source/layer already exist on this map.
 */
export function addFemaNfhlLayer(map: maplibregl.Map): void {
  if (map.getSource(FEMA_NFHL_SOURCE_ID)) return
  map.addSource(FEMA_NFHL_SOURCE_ID, {
    type: 'raster',
    tiles: [
      'https://hazards.fema.gov/gis/nfhl/rest/services/public/NFHL/MapServer/tile/{z}/{y}/{x}',
    ],
    tileSize: 256,
    attribution: '<a href="https://msc.fema.gov" target="_blank">FEMA NFHL</a>',
  })
  map.addLayer({
    id:     FEMA_NFHL_LAYER_ID,
    type:   'raster',
    source: FEMA_NFHL_SOURCE_ID,
    paint:  { 'raster-opacity': 0.55 },
  })
}

export function setFemaNfhlVisibility(map: maplibregl.Map, visible: boolean): void {
  if (!map.getLayer(FEMA_NFHL_LAYER_ID)) return
  map.setLayoutProperty(FEMA_NFHL_LAYER_ID, 'visibility', visible ? 'visible' : 'none')
}

// ---------------------------------------------------------------------
// Layer 2 — NASA FIRMS active fire detections (GeoJSON circle layer)
// ---------------------------------------------------------------------

export const FIRMS_SOURCE_ID = 'firms'
export const FIRMS_LAYER_ID = 'firms-circles'

/** Confidence → circle color, matching the legend used on the retired WI map page. */
export function firmsConfidenceColor(confidence: FirmsDetection['confidence']): string {
  if (confidence === 'high')    return '#ef4444'  // red-500
  if (confidence === 'nominal') return '#f97316'  // orange-500
  return '#fbbf24'                                 // amber-400 (low)
}

export function firmsDetectionsToGeoJson(detections: FirmsDetection[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: detections.map((d) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [d.lon, d.lat] },
      properties: {
        id:         d.id,
        frp:        d.frp ?? 0,
        confidence: d.confidence ?? 'low',
        satellite:  d.satellite ?? '',
        acq_time:   d.acqDatetime.toISOString(),
      },
    })),
  }
}

/**
 * Adds the NASA FIRMS active-fire-detection layer (GeoJSON circles,
 * sized by Fire Radiative Power, colored by confidence) plus a
 * click-to-popup handler and pointer-cursor hover affordance.
 * Idempotent — a no-op if already added.
 */
export function addFirmsLayer(map: maplibregl.Map, detections: FirmsDetection[]): void {
  if (map.getSource(FIRMS_SOURCE_ID)) return
  map.addSource(FIRMS_SOURCE_ID, {
    type: 'geojson',
    data: firmsDetectionsToGeoJson(detections),
  })
  map.addLayer({
    id:     FIRMS_LAYER_ID,
    type:   'circle',
    source: FIRMS_SOURCE_ID,
    paint: {
      'circle-radius': [
        'interpolate', ['linear'], ['get', 'frp'],
        0, 4,
        50, 8,
        200, 16,
      ],
      'circle-color': [
        'match', ['get', 'confidence'],
        'high',    '#ef4444',
        'nominal', '#f97316',
        '#fbbf24',
      ],
      'circle-opacity': 0.82,
      'circle-stroke-width': 1,
      'circle-stroke-color': 'rgba(0,0,0,0.3)',
    },
  })

  map.on('click', FIRMS_LAYER_ID, (e) => {
    const feat = e.features?.[0]
    if (!feat) return
    const props = feat.properties as { frp: number; confidence: string; satellite: string; acq_time: string }
    const acq = new Date(props.acq_time).toUTCString()
    new maplibregl.Popup()
      .setLngLat(e.lngLat)
      .setHTML(
        `<div class="map-popup">
          <div class="popup-title">Active Fire Detection</div>
          <div class="popup-body">
            FRP: <strong>${props.frp.toFixed(1)} MW</strong><br>
            Confidence: <strong>${props.confidence}</strong><br>
            Satellite: ${props.satellite}<br>
            Acquired: ${acq}
          </div>
         </div>`,
      )
      .addTo(map)
  })
  map.on('mouseenter', FIRMS_LAYER_ID, () => { map.getCanvas().style.cursor = 'pointer' })
  map.on('mouseleave', FIRMS_LAYER_ID, () => { map.getCanvas().style.cursor = '' })
}

/** Updates the FIRMS layer's data in place (e.g. after a refetch). */
export function updateFirmsLayerData(map: maplibregl.Map, detections: FirmsDetection[]): void {
  const source = map.getSource(FIRMS_SOURCE_ID) as maplibregl.GeoJSONSource | undefined
  source?.setData(firmsDetectionsToGeoJson(detections))
}

export function setFirmsLayerVisibility(map: maplibregl.Map, visible: boolean): void {
  if (!map.getLayer(FIRMS_LAYER_ID)) return
  map.setLayoutProperty(FIRMS_LAYER_ID, 'visibility', visible ? 'visible' : 'none')
}

// ---------------------------------------------------------------------
// Layer 3 — NOAA NWS sensor DOM markers
// ---------------------------------------------------------------------

/**
 * Renders one DOM marker per NOAA NWS sensor with lat/lon, each with a
 * popup naming the station. Returns the created markers so the caller
 * can remove them later (e.g. `removeHazardMarkers(markers)` on
 * unmount, or before re-rendering with a new sensor list).
 */
export function addNoaaNwsMarkers(map: maplibregl.Map, sensors: NoaaNwsSensor[]): maplibregl.Marker[] {
  const markers: maplibregl.Marker[] = []
  for (const s of sensors) {
    if (s.lat == null || s.lon == null) continue
    const el = document.createElement('div')
    el.className = 'noaa-marker'
    el.title = `${s.name} (${s.stationId})`

    const popup = new maplibregl.Popup({ offset: 10, closeButton: false }).setHTML(
      `<div class="map-popup">
        <div class="popup-title">${s.stationId}</div>
        <div class="popup-body">${s.city ?? ''}, ${s.state ?? ''}</div>
       </div>`,
    )

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([s.lon, s.lat])
      .setPopup(popup)
      .addTo(map)
    markers.push(marker)
  }
  return markers
}

/** Removes a set of markers previously returned by addNoaaNwsMarkers. */
export function removeHazardMarkers(markers: maplibregl.Marker[]): void {
  for (const m of markers) m.remove()
}

export function setMarkersVisibility(markers: maplibregl.Marker[], visible: boolean): void {
  for (const mk of markers) {
    mk.getElement().style.display = visible ? '' : 'none'
  }
}
