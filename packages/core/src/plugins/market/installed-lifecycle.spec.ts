// @vitest-environment happy-dom
import { flush } from 'solid-js'
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'
import { renderFeatures } from './features'
import { MarketService } from './index'
import { MarketRegistrySchema } from './schema'

it('does not report a market editor plugin as active when Quick Edit is disabled in Features', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  const id = 'code-mirror'
  const registry = 'https://example.invalid/registry.v2.json'
  // CodeMirror's real activation contract: Core peer check succeeds, but its Cordis
  // plugin only mounts while quickEditUI exists. The test needs no editor CDN assets.
  vi.stubGlobal('CodeMirrorForLifecycleTest', {
    name: 'code-mirror-v6',
    inject: ['quickEditUI'],
    apply() {},
  })
  try {
    ipe.plugin(OfficialFeatures)
    ipe.plugin(MarketService)
    await ipe.start()
    await ipe.ready
    vi.spyOn(ipe.market, 'getRegistry').mockResolvedValue(
      MarketRegistrySchema({
        manifest_version: 2,
        name: 'Test market',
        repository: { type: 'git', url: 'https://example.invalid/repo' },
        packages: [
          {
            id,
            name: 'CodeMirror6',
            version: '1.0.1',
            source: {
              type: 'files',
              loader: {
                kind: 'umd',
                entry: 'unused.js',
                main_export: 'CodeMirrorForLifecycleTest',
              },
            },
          },
        ],
      })
    )
    await ipe.market.install(registry, id)
    await vi.waitFor(() => expect(ipe.market.getState(registry, id)?.status).toBe('active'))

    const view = document.createElement('div')
    const dispose = renderFeatures(ipe, ipe.market, view)
    try {
      flush()
      const toggle = view.querySelector<HTMLInputElement>('[data-feature="quickEdit"] input')!
      expect(toggle.checked).toBe(true)
      toggle.checked = false
      toggle.dispatchEvent(new Event('change', { bubbles: true }))
      await vi.waitFor(() => expect(ipe.get('quickEditUI')).toBeUndefined())
      expect(ipe.market.isInstalled(registry, id)).toBe(true)
      expect(ipe.market.getState(registry, id)?.status).toBe('blocked')

      await ipe.market.uninstall(registry, id)
      await expect(ipe.market.install(registry, id)).resolves.toMatchObject({ status: 'blocked' })

      toggle.checked = true
      toggle.dispatchEvent(new Event('change', { bubbles: true }))
      await vi.waitFor(() => expect(ipe.get('quickEditUI')).toBeDefined())
      await vi.waitFor(() => expect(ipe.market.getState(registry, id)?.status).toBe('active'))
    } finally {
      dispose()
    }
  } finally {
    await ipe.stop()
    vi.unstubAllGlobals()
    window.fetch = fetch
  }
})
