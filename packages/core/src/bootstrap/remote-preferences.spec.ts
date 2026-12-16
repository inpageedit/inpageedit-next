// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../dev/mock'
import { createBrowserInPageEdit, readPageContext } from '../browser'

it('locks safe remote settings before consumers of preferences start', async () => {
  const originalFetch = window.fetch
  setupMockWiki()
  const wikiFetch = window.fetch
  const remotePreferences = {
    apiUrl: 'https://meta.wikimedia.org/w/api.php',
    title: 'User:Example/ipe-prefs.json',
  }
  const fetchRemote = vi.fn(async (url: URL, init: RequestInit) => {
    expect(url.searchParams.get('titles')).toBe(remotePreferences.title)
    expect(url.searchParams.get('origin')).toBe('*')
    expect(init.credentials).toBe('omit')
    return Response.json({
      query: {
        pages: [{
          revisions: [{
            slots: {
              main: {
                contentmodel: 'json',
                content: JSON.stringify({ 'theme.theme': 'dark', 'market.registryMirror': 'https://example.com' }),
              },
            },
          }],
        }],
      },
    })
  })
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input.toString(), location.href)
    return url.host === 'meta.wikimedia.org' ? fetchRemote(url, init ?? {}) : wikiFetch(input, init)
  }
  const ipe = createBrowserInPageEdit({ page: readPageContext(), remotePreferences })
  const readAtStart = vi.fn()
  ipe.inject(['preferences'], (ctx) => {
    readAtStart(ctx.preferences.get('theme', 'theme'))
  })
  try {
    await ipe.start()
    await ipe.ready
    expect(fetchRemote).toHaveBeenCalledOnce()
    expect(readAtStart).toHaveBeenCalledWith('dark')
    expect(ipe.preferences.get('theme', 'theme')).toBe('dark')
    expect(ipe.preferences.getLock('market', 'registryMirror')).toBeUndefined()
    expect(ipe.preferences.exportStored()).not.toHaveProperty(['theme.theme'])
  } finally {
    await ipe.stop()
    window.fetch = originalFetch
  }
})
