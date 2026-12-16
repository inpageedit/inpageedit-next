import type { InPageEdit } from '@inpageedit/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { installRemotePreferences } from './remote-preferences'

const source = {
  apiUrl: 'https://meta.wikimedia.org/w/api.php',
  title: 'User:Example/ipe-prefs.json',
}
const cached = { 'theme.theme': 'dark' }

function setupCache(userId = 12, userName = 'Example') {
  const getEntry = vi.fn<(
    key: string
  ) => Promise<{ value: Record<string, unknown>; time: number } | undefined>>()
  const set = vi.fn(async () => {})
  const getRetry = vi.fn<(key: string) => Promise<boolean | undefined>>()
  getRetry.mockResolvedValue(undefined)
  const setRetry = vi.fn(async () => {})
  const lock = vi.fn<InPageEdit['preferences']['lock']>()
  const ctx = {
    wiki: { userInfo: { id: userId, name: userName } },
    storage: {
      createDatabase: (name: string) =>
        name === 'remote-preferences-retry' ? { get: getRetry, set: setRetry } : { getEntry, set },
    },
  } as unknown as InPageEdit
  return { ctx, getEntry, set, lock, getRetry, setRetry }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('uses a fresh cache entry without making a network request', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const { ctx, getEntry, set, lock } = setupCache()
  getEntry.mockResolvedValue({ value: cached, time: Date.now() })

  await installRemotePreferences(ctx, { lock }, source)
  expect(lock).toHaveBeenCalledExactlyOnceWith('theme', { theme: 'dark' })
  expect(fetch).not.toHaveBeenCalled()
  expect(set).not.toHaveBeenCalled()
})

it.each(['network error', 'invalid setting'])(
  'retains stale cache after %s without replacing it',
  async (failure) => {
    const { ctx, getEntry, set, lock } = setupCache()
    getEntry.mockResolvedValue({ value: cached, time: Date.now() - 16 * 60 * 1000 })
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    if (failure === 'network error') {
      fetch.mockRejectedValue(new TypeError('Network unavailable'))
    } else {
      fetch.mockResolvedValue(Response.json({
        query: {
          pages: [{
            revisions: [{
              slots: {
                main: {
                  contentmodel: 'json',
                  content: JSON.stringify({ 'theme.theme': 'light', 'quickEdit.minor': 'yes' }),
                },
              },
            }],
          }],
        },
      }))
    }

    await installRemotePreferences(ctx, { lock }, source)
    expect(fetch).toHaveBeenCalledOnce()
    expect(lock).toHaveBeenCalledExactlyOnceWith('theme', { theme: 'dark' })
    expect(set).not.toHaveBeenCalled()
  }
)

it('adds no locks or writes when fetching fails without a cache entry', async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError('Network unavailable'))
  vi.stubGlobal('fetch', fetch)
  const { ctx, getEntry, set, lock } = setupCache()
  getEntry.mockResolvedValue(undefined)

  await installRemotePreferences(ctx, { lock }, source)
  expect(fetch).toHaveBeenCalledOnce()
  expect(lock).not.toHaveBeenCalled()
  expect(set).not.toHaveBeenCalled()
})

it('separates cache entries across local users, API endpoints and page titles', async () => {
  const primary = setupCache()
  const other = setupCache(13, 'Other')
  for (const { getEntry } of [primary, other]) {
    getEntry.mockResolvedValue({ value: cached, time: Date.now() })
  }

  await installRemotePreferences(primary.ctx, { lock: primary.lock }, source)
  await installRemotePreferences(other.ctx, { lock: other.lock }, source)
  await installRemotePreferences(primary.ctx, { lock: primary.lock }, {
    ...source,
    title: 'User:Example/other.json',
  })
  await installRemotePreferences(primary.ctx, { lock: primary.lock }, {
    ...source,
    apiUrl: 'https://commons.wikimedia.org/w/api.php',
  })
  const keys = [...primary.getEntry.mock.calls, ...other.getEntry.mock.calls].map(([key]) => key)
  expect(new Set(keys).size).toBe(4)
})

it('accepts a direct JSON response without requiring a JSON MIME type', async () => {
  const fetch = vi.fn(async () =>
    new Response(JSON.stringify(cached), { headers: { 'content-type': 'text/plain' } })
  )
  vi.stubGlobal('fetch', fetch)
  const { ctx, getEntry, set, lock } = setupCache()
  getEntry.mockResolvedValue(undefined)

  await installRemotePreferences(ctx, { lock }, { url: 'https://example.org/raw?file=prefs.json' })
  expect(fetch).toHaveBeenCalledWith(
    new URL('https://example.org/raw?file=prefs.json'),
    expect.objectContaining({ credentials: 'omit', redirect: 'error' })
  )
  expect(set).toHaveBeenCalledWith(expect.any(String), cached)
  expect(lock).toHaveBeenCalledExactlyOnceWith('theme', { theme: 'dark' })
})

it('does not reuse the MediaWiki cache for an identical URL in direct mode', async () => {
  const fetch = vi.fn(async (_url: URL) =>
    new Response(JSON.stringify({
      query: { pages: [{ revisions: [{ slots: { main: {
        contentmodel: 'json', content: JSON.stringify(cached),
      } } }] }] },
    }))
  )
  vi.stubGlobal('fetch', fetch)
  const { ctx, getEntry, lock } = setupCache()
  getEntry.mockResolvedValue(undefined)
  await installRemotePreferences(ctx, { lock }, source)
  const [[apiUrl]] = fetch.mock.calls
  await installRemotePreferences(ctx, { lock }, { url: apiUrl.href })
  expect(getEntry.mock.calls[0][0]).not.toBe(getEntry.mock.calls[1][0])
})

it('rejects conflicting source options before making a request', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const { ctx, lock } = setupCache()
  const conflicting = { ...source, url: 'https://example.org/prefs.json' }
  // @ts-expect-error Also check the runtime for plain JavaScript callers.
  await installRemotePreferences(ctx, { lock }, conflicting)
  expect(fetch).not.toHaveBeenCalled()
  expect(lock).not.toHaveBeenCalled()
})

it('rejects an oversized direct response and keeps the previous cache', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({
    'quickEdit.summary': 'a'.repeat(256 * 1024),
  })))
  vi.stubGlobal('fetch', fetch)
  const { ctx, getEntry, set, lock } = setupCache()
  getEntry.mockResolvedValue({ value: cached, time: Date.now() - 16 * 60 * 1000 })

  await installRemotePreferences(ctx, { lock }, { url: 'https://example.org/prefs.json' })
  expect(fetch).toHaveBeenCalledOnce()
  expect(set).not.toHaveBeenCalled()
  expect(lock).toHaveBeenCalledExactlyOnceWith('theme', { theme: 'dark' })
})

it('refreshes a fresh cache entry if its payload fails validation', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(cached)))
  vi.stubGlobal('fetch', fetch)
  const { ctx, getEntry, set, lock } = setupCache()
  getEntry.mockResolvedValue({ value: { 'theme.theme': 23 }, time: Date.now() })

  await installRemotePreferences(ctx, { lock }, { url: 'https://example.org/prefs.json' })
  expect(fetch).toHaveBeenCalledOnce()
  expect(set).toHaveBeenCalledWith(expect.any(String), cached)
  expect(lock).toHaveBeenCalledExactlyOnceWith('theme', { theme: 'dark' })
})

it.each([true, false])(
  'throttles repeated failed requests with stale cache = %s',
  async (hasStale) => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Network unavailable'))
    vi.stubGlobal('fetch', fetch)
    const { ctx, getEntry, getRetry, setRetry, set, lock } = setupCache()
    getEntry.mockResolvedValue(hasStale ? { value: cached, time: Date.now() - 16 * 60 * 1000 } : undefined)
    getRetry.mockResolvedValueOnce(undefined).mockResolvedValueOnce(true)

    await installRemotePreferences(ctx, { lock }, source)
    await installRemotePreferences(ctx, { lock }, source)
    expect(fetch).toHaveBeenCalledOnce()
    expect(setRetry).toHaveBeenCalledExactlyOnceWith(getEntry.mock.calls[0][0], true)
    expect(set).not.toHaveBeenCalled()
    expect(lock).toHaveBeenCalledTimes(hasStale ? 2 : 0)
  }
)
