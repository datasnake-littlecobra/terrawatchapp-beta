// TerraWatch — Phase 3 (honesty-UI promotion): generalized "live anchor
// query" composable.
//
// Generalizes the onMounted → fetch pattern used by the (now-retired)
// Weather Intelligence FlashFloodView.vue: on creation, run an async
// fetcher (e.g. a Supabase RPC or a NOAA NWS fetch), track loading /
// error state, and — the piece that makes a page's live data visibly
// "alive" — record *when* the fetch last succeeded so the page can
// render "fetched Xs ago" instead of just a static number.
//
// Usage:
//   const { data, loading, error, fetchedAt, refetch } =
//     useLiveAnchorQuery(() => fetchFlashFloodScore(sensorId.value))
//
//   // re-run on a picker change, same as FlashFloodView's
//   // `watch(selectedId, loadAll)`:
//   watch(sensorId, () => refetch())
//
// Deliberately generic — no knowledge of flash floods, sensors, or any
// specific RPC. Any page across any vertical (Tornado hub, Insurance,
// homepage synthetic-scroll ticker) can anchor a "this is real, live
// data" claim on the same composable.

import { ref, watch, type Ref, type WatchSource } from 'vue'

export interface UseLiveAnchorQueryOptions {
  /**
   * Run the fetcher as soon as the composable is created. Default:
   * true. Set to false when the caller wants to control the first
   * fetch explicitly (e.g. wait for a required parameter to resolve)
   * and call `refetch()` itself.
   */
  immediate?: boolean
  /** Refetch whenever this source changes (e.g. a range picker). */
  watchSource?: WatchSource<unknown>
}

export interface UseLiveAnchorQueryResult<T> {
  /** The most recent successfully-fetched value, or null before the first success. */
  data: Ref<T | null>
  /** True while a fetch is in flight. */
  loading: Ref<boolean>
  /** The error from the most recent failed fetch, or null. Cleared on the next attempt. */
  error: Ref<Error | null>
  /**
   * When the most recent successful fetch completed. Stays at its
   * previous value across a failed refetch, so a page can keep
   * showing "last known good: Xs ago" even if the latest attempt
   * failed.
   */
  fetchedAt: Ref<Date | null>
  /** Re-run the fetcher on demand (e.g. after a sensor-picker change, or a manual refresh button). */
  refetch: () => Promise<void>
}

export function useLiveAnchorQuery<T>(
  fetcher: () => Promise<T>,
  options: UseLiveAnchorQueryOptions = {},
): UseLiveAnchorQueryResult<T> {
  const data      = ref<T | null>(null) as Ref<T | null>
  const loading   = ref(false)
  const error     = ref<Error | null>(null)
  const fetchedAt = ref<Date | null>(null)

  // Only the latest call may write state, so a slow earlier response
  // can't overwrite a newer one when inputs change quickly.
  let seq = 0

  async function refetch(): Promise<void> {
    const mine = ++seq
    loading.value = true
    error.value = null
    try {
      const result = await fetcher()
      if (mine !== seq) return
      data.value = result
      fetchedAt.value = new Date()
    } catch (e) {
      if (mine !== seq) return
      error.value = e instanceof Error ? e : new Error(String(e))
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  if (options.watchSource) {
    watch(options.watchSource, () => { void refetch() }, { deep: true })
  }

  if (options.immediate !== false) {
    // Fire-and-forget: intentionally not awaited so the composable
    // returns synchronously (matching every other data-fetching
    // composable in this codebase, e.g. useEvents.ts). Calling this
    // directly rather than inside onMounted also means it behaves the
    // same whether used from a component's setup() or from a plain
    // function (e.g. in a unit test).
    void refetch()
  }

  return { data, loading, error, fetchedAt, refetch }
}
