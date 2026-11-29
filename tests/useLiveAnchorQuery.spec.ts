import { describe, it, expect, vi } from 'vitest'
import { useLiveAnchorQuery } from '@/composables/useLiveAnchorQuery'

// Let any pending microtasks (the fire-and-forget fetch) settle.
function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe('useLiveAnchorQuery', () => {
  it('fetches immediately, resolves data, and sets fetchedAt', async () => {
    const fetcher = vi.fn().mockResolvedValue({ value: 42 })
    const { data, loading, error, fetchedAt } = useLiveAnchorQuery(fetcher)

    expect(loading.value).toBe(true)
    await flush()

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(data.value).toEqual({ value: 42 })
    expect(error.value).toBeNull()
    expect(loading.value).toBe(false)
    expect(fetchedAt.value).toBeInstanceOf(Date)
  })

  it('exposes an error when the fetcher rejects, and leaves fetchedAt unset', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('network down'))
    const { data, error, fetchedAt, loading } = useLiveAnchorQuery(fetcher)

    await flush()

    expect(loading.value).toBe(false)
    expect(error.value).toBeInstanceOf(Error)
    expect(error.value?.message).toBe('network down')
    expect(data.value).toBeNull()
    expect(fetchedAt.value).toBeNull()
  })

  it('does not auto-fetch when immediate is false, and refetch() runs it on demand', async () => {
    const fetcher = vi.fn().mockResolvedValue('ok')
    const { data, fetchedAt, refetch } = useLiveAnchorQuery(fetcher, { immediate: false })

    await flush()
    expect(fetcher).not.toHaveBeenCalled()
    expect(fetchedAt.value).toBeNull()

    await refetch()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(data.value).toBe('ok')
    expect(fetchedAt.value).toBeInstanceOf(Date)
  })
})
