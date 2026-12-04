<script setup lang="ts">
// Resolves /hazards/:hazard to its config and mounts a fresh layout per
// hazard (keyed), so switching Earthquake → Flood re-runs every fetch.
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { getHazard } from './config'
import HazardHubLayout from './HazardHubLayout.vue'

const route = useRoute()
const hazard = computed(() => getHazard(String(route.params.hazard ?? '')))
</script>

<template>
  <HazardHubLayout v-if="hazard" :key="hazard.slug" :hazard="hazard" />
</template>
