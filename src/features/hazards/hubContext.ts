// Phase 12c — state shared by a Hazard Hub's layout and its tabs. The
// layout fetches KPIs once; tabs read them and publish a small summary of
// what they're showing so the hub's Ask Terra chat can answer about it.
import { inject, type InjectionKey, type Ref } from 'vue'
import type { HazardKpis } from '@/services/events'
import type { HazardConfig } from './config'

export interface HubContext {
  hazard: HazardConfig
  kpis: Ref<HazardKpis | null>
  kpisError: Ref<boolean>
  kpisFetchedAt: Ref<Date | null>
  refreshToken: Ref<number>          // bumps on Refresh; tabs watch it
  setTabContext: (tab: string, ctx: Record<string, unknown>) => void
}

export const HUB_CONTEXT: InjectionKey<HubContext> = Symbol('hazard-hub')

export function useHub(): HubContext {
  const hub = inject(HUB_CONTEXT)
  if (!hub) throw new Error('useHub() must be used inside HazardHubLayout')
  return hub
}
