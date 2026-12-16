// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../dev/mock'
import { createBrowserInPageEdit, readPageContext } from '../browser'
import { installRemotePreferences } from './remote-preferences'

it('reads and locks safe remote settings after core startup without changing stored values', async () => {
  const originalFetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    await ipe.start()
    await ipe.ready
    await ipe.preferences.set('theme', 'theme', 'light')
    const fetchRemote = vi.fn(async (_url: URL, _init: RequestInit) => Response.json({
      query: { pages: [{ revisions: [{ slots: { main: {
        contentmodel: 'json',
        content: JSON.stringify({ 'theme.theme': 'dark', 'market.registryMirror': 'https://example.com' }),
      } } }] }] },
    }))
    window.fetch = fetchRemote as typeof fetch
    const source = { apiUrl: 'https://meta.wikimedia.org/w/api.php', title: 'User:Example/ipe-prefs.json' }
    await installRemotePreferences(ipe, source)
    await installRemotePreferences(ipe, source)

    expect(fetchRemote).toHaveBeenCalledTimes(1)
    const [url, init] = fetchRemote.mock.calls[0]
    expect(url.searchParams.get('titles')).toBe(source.title)
    expect(url.searchParams.get('origin')).toBe('*')
    expect(init.credentials).toBe('omit')
    expect(ipe.preferences.get('theme', 'theme')).toBe('dark')
    expect(ipe.preferences.getLock('market', 'registryMirror')).toBeUndefined()
    expect(ipe.preferences.exportStored()['theme.theme']).toBe('light')
  } finally {
    await ipe.stop()
    window.fetch = originalFetch
  }
})
