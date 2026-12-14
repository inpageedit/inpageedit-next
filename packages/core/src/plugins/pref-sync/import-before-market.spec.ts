// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'
import { OFFICIAL_REGISTRY, pluginKey, PLUGINS_NAMESPACE } from '../market/prefs'

it('keeps official plugins and skips unknown sources when importing before the market loads', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    // No MarketService: the `market` namespace has no schema yet
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    expect(ipe.preferences.get('market', 'registries')).toBeUndefined()

    const official = `${PLUGINS_NAMESPACE}.${pluginKey(OFFICIAL_REGISTRY, 'official-plugin')}`
    const external = `${PLUGINS_NAMESPACE}.${pluginKey('https://evil.example/registry.v2.json', 'evil')}`
    const { imported, skipped } = await ipe.prefSync.importJSON(
      JSON.stringify({ [official]: {}, [external]: {} })
    )
    expect(imported).toEqual([official])
    expect(skipped).toEqual([external])
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
