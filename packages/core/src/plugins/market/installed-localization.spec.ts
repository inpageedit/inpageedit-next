// @vitest-environment happy-dom
import { flush } from 'solid-js'
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'
import { renderFeatures } from './features'
import { loaderIdOf, MarketService } from './index'
import { MarketRegistrySchema } from './schema'

it('localizes installed plugin metadata and updates it when the language changes', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  const id = 'localized'
  const registry = 'https://example.invalid/registry.v2.json'
  vi.stubGlobal('LocalizedPluginForTest', { name: 'localized-test', apply() {} })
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
            name: 'Default name',
            description: 'Default description',
            version: '1.0.0',
            i18n: {
              'zh-hans': { name: '插件名称', description: '插件说明' },
              'zh-hant': { name: '外掛名稱', description: undefined },
            },
            source: {
              type: 'files',
              loader: {
                kind: 'umd',
                entry: 'unused.js',
                main_export: 'LocalizedPluginForTest',
              },
            },
          },
        ],
      })
    )
    await ipe.market.install(registry, id)
    await vi.waitFor(() => expect(ipe.market.getState(registry, id)?.status).toBe('active'))
    await ipe.i18n.setLanguage('zh-hans')

    const view = document.createElement('div')
    const dispose = renderFeatures(ipe, ipe.market, view)
    const row = () => view.querySelector(`[data-feature="${loaderIdOf(registry, id)}"]`)!
    const metadata = () => [
      row().querySelector('.ipeps-item-name')?.textContent,
      row().querySelector('.ipeps-plugin-desc')?.textContent,
    ]
    try {
      flush()
      expect(metadata()).toEqual(['插件名称', '插件说明'])
      await ipe.i18n.setLanguage('zh-tw')
      flush()
      expect(metadata()).toEqual(['外掛名稱', '插件说明'])
      await ipe.i18n.setLanguage('ja')
      flush()
      expect(metadata()).toEqual(['Default name', 'Default description'])
    } finally {
      dispose()
    }
  } finally {
    await ipe.stop()
    vi.unstubAllGlobals()
    window.fetch = fetch
  }
})
