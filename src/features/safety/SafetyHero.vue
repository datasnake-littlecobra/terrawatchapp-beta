<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useLocationStore } from '@/stores/location'
import { useSafetyStore } from '@/stores/safety'
import { en } from '@/i18n/en'
import Gauge from '@/ui/Gauge.vue'
import Card from '@/ui/Card.vue'
import Button from '@/ui/Button.vue'
import SaveLocationButton from '@/features/bookmarks/SaveLocationButton.vue'
import { useShare } from '@/composables/useShare'
import { searchPlaces } from '@/services/geocode'

const location = useLocationStore()
const safety   = useSafetyStore()
const { coords, label, status } = storeToRefs(location)
const { score, loading, error, lastUpdated } = storeToRefs(safety)
const { share } = useShare()

// Compact hero (Phase 0 revision): "Updated Xs ago" ticks live rather than
// being computed once, so the card visibly proves the score is live.
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | undefined
onMounted(() => { tick = setInterval(() => { now.value = Date.now() }, 30_000) })
onUnmounted(() => { if (tick) clearInterval(tick) })

const updatedAgo = computed(() => {
  if (!lastUpdated.value) return ''
  const mins = Math.floor((now.value - lastUpdated.value) / 60_000)
  if (mins < 1) return 'Updated just now'
  if (mins < 60) return `Updated ${mins} min ago`
  return `Updated ${Math.floor(mins / 60)}h ago`
})

watch(
  coords,
  (loc) => { if (loc) void safety.load(loc) },
  { immediate: true },
)

const headline = computed(() => score.value ? en.safety.band[score.value.band] : '')

async function doShare() {
  if (!score.value) return
  const where = label.value ?? 'my area'
  await share({
    title: 'TerraWatch',
    text: en.safety.shareText(where, score.value.score, headline.value),
    url: 'https://terrawatchapp.com',
    dialogTitle: en.safety.shareDialog,
  })
}

// ── Expand panel + location picker ───────────────────────────────────────────
// A picked place goes through the location store (persisted, app-wide), so the
// score, "events near you" and Save all follow it; the coords watcher above
// then reloads the score.
const expanded = ref(false)
const picking  = ref(false)

const locationQuery    = ref('')
const placeSuggestions = ref<Awaited<ReturnType<typeof searchPlaces>>>([])

let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchSeq = 0
watch(locationQuery, (q) => {
  if (searchTimer) clearTimeout(searchTimer)
  if (q.trim().length < 2) { placeSuggestions.value = []; return }
  const seq = ++searchSeq
  searchTimer = setTimeout(async () => {
    const results = await searchPlaces(q, 5)
    if (seq === searchSeq) placeSuggestions.value = results
  }, 250)
})

function placeLabel(p: (typeof placeSuggestions.value)[number]): string {
  return [p.name, p.admin1, p.country].filter(Boolean).join(', ')
}

function applyPlace(p: (typeof placeSuggestions.value)[number]) {
  placeSuggestions.value = []
  locationQuery.value = ''
  picking.value = false
  location.setManual({ lat: p.lat, lon: p.lon }, placeLabel(p))
}

function useCurrentLocation() {
  picking.value = false
  location.clearManual()
}

const subscorebars = computed(() => {
  const s = score.value?.subscores
  if (!s) return []
  const labels: Record<string, string> = {
    seismic: 'Seismic', weather: 'Weather', space: 'Space weather', tide: 'Tides',
  }
  return (Object.entries(s) as [string, number | null][])
    .filter(([, v]) => v !== null)
    .map(([k, v]) => ({
      key: k, label: labels[k] ?? k, value: v as number,
      color: (v as number) >= 70 ? '#3DDC97' : (v as number) >= 40 ? '#F5B74A' : '#FF6B6B',
    }))
})

const displayLabel = computed(() => label.value ?? '—')
</script>

<template>
  <Card padded elevated>
    <div class="flex flex-col items-center text-center gap-4 py-4">
      <!-- Location header -->
      <div class="w-full flex flex-col items-center gap-2">
        <p class="text-ink-muted text-xs tracking-widest uppercase">
          {{ en.safety.title }} · {{ displayLabel }}
        </p>
        <div v-if="coords" class="flex items-center gap-3 text-xs">
          <button
            type="button"
            class="inline-flex items-center gap-1 text-accent hover:underline"
            :aria-expanded="picking"
            @click="picking = !picking"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round" class="w-3.5 h-3.5" aria-hidden="true">
              <path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11Z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            Change location
          </button>
          <button
            v-if="status === 'manual'"
            type="button"
            class="text-ink-muted hover:text-ink-primary hover:underline"
            @click="useCurrentLocation"
          >
            Use my current location
          </button>
        </div>
        <div v-if="picking" class="relative w-full max-w-sm">
          <input
            v-model="locationQuery"
            type="text"
            autofocus
            :placeholder="en.safety.searchPlaceholder"
            aria-label="Search for a place"
            class="w-full h-9 px-3 rounded-lg bg-surface-2 border border-white/10 text-sm
                   text-ink-primary placeholder:text-ink-muted
                   focus:outline-none focus:border-accent/50 transition-colors"
          />
          <ul v-if="placeSuggestions.length"
              class="mt-1 absolute inset-x-0 bg-surface-2 border border-white/10 rounded-lg overflow-hidden z-20 text-left">
            <li
              v-for="p in placeSuggestions"
              :key="`${p.lat},${p.lon}`"
              class="px-3 py-2 text-sm text-ink-primary hover:bg-white/5 cursor-pointer flex justify-between"
              @click="applyPlace(p)"
            >
              <span>{{ p.name }}<span v-if="p.admin1" class="text-ink-muted">, {{ p.admin1 }}</span></span>
              <span class="text-ink-muted text-xs ml-2 shrink-0">{{ p.country }}</span>
            </li>
          </ul>
        </div>
      </div>

      <template v-if="status === 'locating' || (loading && !score)">
        <div class="h-[220px] flex items-center justify-center text-ink-muted">
          {{ en.safety.locating }}
        </div>
      </template>

      <template v-else-if="status === 'denied' && !coords">
        <div class="py-6 w-full max-w-xs flex flex-col items-center gap-3">
          <p class="text-ink-primary text-sm font-medium">See your live score near you</p>
          <p class="text-ink-muted text-xs text-center leading-relaxed">
            {{ en.safety.locationDenied }}
          </p>
          <div class="relative w-full">
            <input
              v-model="locationQuery"
              type="text"
              :placeholder="en.safety.searchPlaceholder"
              class="w-full h-9 px-3 rounded-lg bg-surface-2 border border-white/10 text-sm
                     text-ink-primary placeholder:text-ink-muted
                     focus:outline-none focus:border-accent/50 transition-colors"
            />
            <ul v-if="placeSuggestions.length"
                class="mt-1 absolute inset-x-0 bg-surface-2 border border-white/10 rounded-lg overflow-hidden z-10 text-left">
              <li
                v-for="p in placeSuggestions"
                :key="`${p.lat},${p.lon}`"
                class="px-3 py-2 text-sm text-ink-primary hover:bg-white/5 cursor-pointer flex justify-between"
                @click="applyPlace(p)"
              >
                <span>{{ p.name }}<span v-if="p.admin1" class="text-ink-muted">, {{ p.admin1 }}</span></span>
                <span class="text-ink-muted text-xs ml-2 shrink-0">{{ p.country }}</span>
              </li>
            </ul>
          </div>
        </div>
      </template>

      <template v-else-if="score">
      <div class="w-full text-left">
        <!-- Compact card: ring + band/updated + actions, one row -->
        <div class="flex items-center gap-3 sm:gap-4 flex-wrap">
          <Gauge :value="score.score" :band="score.band" :size="56" :show-label="false" />
          <div class="flex-1 min-w-0">
            <p class="text-base font-semibold text-ink-primary truncate">{{ headline }}</p>
            <p v-if="updatedAgo" class="text-ink-dim text-xs mt-0.5">{{ updatedAgo }}</p>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <SaveLocationButton
              v-if="coords && label"
              :lat="coords.lat"
              :lon="coords.lon"
              :label="label"
              :kind="status === 'manual' ? 'custom' : 'home'"
            />
            <Button variant="ghost" size="sm" @click="expanded = !expanded">
              Why?
              <svg
                class="inline-block ml-1 w-3 h-3 transition-transform duration-200"
                :class="{ 'rotate-180': expanded }"
                viewBox="0 0 12 12" fill="none" aria-hidden="true"
              >
                <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" stroke-width="1.5"
                  stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </Button>
          </div>
        </div>

        <!-- ── Details panel ── -->
        <div v-if="expanded" class="w-full text-left mt-4 pt-4 border-t border-white/10 space-y-5">

          <Button variant="ghost" size="sm" @click="doShare">
            <span aria-hidden="true" class="mr-1.5">↗</span>{{ en.safety.shareCta }}
          </Button>

          <!-- Sub-score bars -->
          <div class="space-y-3">
            <p class="text-ink-muted text-[10px] uppercase tracking-widest">Conditions breakdown</p>
            <div v-for="bar in subscorebars" :key="bar.key" class="space-y-1.5">
              <div class="flex justify-between text-xs">
                <span class="text-ink-muted">{{ bar.label }}</span>
                <span class="num font-semibold" :style="{ color: bar.color }">{{ bar.value }}/100</span>
              </div>
              <div class="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  class="h-full rounded-full transition-[width] duration-700"
                  :style="{ width: `${bar.value}%`, background: bar.color }"
                />
              </div>
            </div>
          </div>

          <!-- Reason cards -->
          <div v-if="score.reasons.length" class="space-y-2">
            <p class="text-ink-muted text-[10px] uppercase tracking-widest">{{ en.safety.reasonsHeader }}</p>
            <div
              v-for="r in score.reasons"
              :key="r.headline"
              class="p-3 rounded-lg bg-surface-2 border border-white/5 text-left"
            >
              <p class="text-sm font-medium text-ink-primary">{{ r.headline }}</p>
              <p v-if="r.detail" class="text-ink-muted text-xs mt-0.5">{{ r.detail }}</p>
            </div>
          </div>

          <p v-if="!score.reasons.length" class="text-ink-muted text-sm text-center">
            All conditions within normal range.
          </p>
        </div>
      </div>
      </template>

      <template v-else-if="error">
        <div class="py-10 text-danger text-sm">{{ en.common.error }}</div>
      </template>
    </div>
  </Card>
</template>
