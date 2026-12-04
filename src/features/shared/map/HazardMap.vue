<script setup lang="ts">
// Shared MapLibre map with severity-coloured event markers. Used by the
// global Events Map and by each Hazard Hub's Overview tab. Markers keep a
// 44px tap target around a 12px dot (mobile-friendly).
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

export interface MapPoint {
  id: string
  lat: number
  lon: number
  severity: 'danger' | 'caution' | 'safe'
  label?: string
}

const props = withDefaults(defineProps<{
  points: MapPoint[]
  center?: { lat: number; lon: number } | null
  zoom?: number
  fitToPoints?: boolean
}>(), {
  center: null,
  zoom: 2,
  fitToPoints: false,
})

const emit = defineEmits<{ select: [id: string] }>()

const SEVERITY_COLOR: Record<MapPoint['severity'], string> = {
  danger:  '#FF6B6B',
  caution: '#F5B74A',
  safe:    '#3DDC97',
}

const mapEl   = ref<HTMLDivElement | null>(null)
const map     = shallowRef<maplibregl.Map | null>(null)
let markers: maplibregl.Marker[] = []
let loaded = false

function clearMarkers() {
  markers.forEach((m) => m.remove())
  markers = []
}

function drawMarkers() {
  if (!map.value || !loaded) return
  clearMarkers()
  // Draw danger last so it sits on top of overlapping markers.
  const order: Record<MapPoint['severity'], number> = { safe: 0, caution: 1, danger: 2 }
  const sorted = [...props.points].sort((a, b) => order[a.severity] - order[b.severity])
  for (const p of sorted) {
    const el = document.createElement('div')
    el.style.cssText = 'width:44px;height:44px;cursor:pointer;display:flex;align-items:center;justify-content:center;'
    if (p.label) el.title = p.label
    const dot = document.createElement('div')
    const color = SEVERITY_COLOR[p.severity]
    dot.style.cssText = [
      'width:12px;height:12px;border-radius:9999px;',
      `background:${color};`,
      'border:2px solid rgba(0,0,0,0.4);',
      `box-shadow:0 0 0 2px ${color}40;`,
    ].join('')
    el.appendChild(dot)
    el.addEventListener('click', () => emit('select', p.id))
    markers.push(new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(map.value))
  }
  if (props.fitToPoints && props.points.length > 1) {
    const b = new maplibregl.LngLatBounds()
    for (const p of props.points) b.extend([p.lon, p.lat])
    map.value.fitBounds(b, { padding: 40, maxZoom: 6, duration: 0 })
  }
}

watch(() => props.points, drawMarkers)

onMounted(() => {
  if (!mapEl.value) return
  map.value = new maplibregl.Map({
    container: mapEl.value,
    style: {
      version: 8,
      sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap' } },
      layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
    },
    center: props.center ? [props.center.lon, props.center.lat] : [0, 20],
    zoom: props.zoom,
  })
  map.value.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  map.value.on('load', () => { loaded = true; drawMarkers() })
})

onBeforeUnmount(() => {
  clearMarkers()
  map.value?.remove()
  map.value = null
})
</script>

<template>
  <div ref="mapEl" class="w-full h-full" />
</template>
