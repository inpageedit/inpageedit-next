import { describe, expect, it } from 'vitest'
import { withoutNewPluginSources } from './plugin-sources'

const OFFICIAL = 'https://registry.ipe.wiki/registry.v2.json'
const EVIL = 'https://evil.example/registry.v2.json'

describe('withoutNewPluginSources', () => {
  it('adds no registry, mirror or plugin from a source the user does not have', () => {
    const { record, skipped } = withoutNewPluginSources(
      {
        'market.registries': [OFFICIAL, EVIL],
        'market.npmCdn': 'https://evil.example/{name}@{version}/{path}',
        [`marketPlugins.${OFFICIAL}#a`]: {},
        'marketPlugins.npm:#evil': {},
        [`marketPlugins.${EVIL}#b`]: {},
        'quickEdit.minor': true,
      },
      { registries: [OFFICIAL] }
    )
    expect(record).toEqual({ [`marketPlugins.${OFFICIAL}#a`]: {}, 'quickEdit.minor': true })
    expect(skipped).toEqual([
      'market.registries',
      'market.npmCdn',
      'marketPlugins.npm:#evil',
      `marketPlugins.${EVIL}#b`,
    ])
  })

  it('reads the plugin array of 1.0 alpha backups as one key per plugin', () => {
    const { record } = withoutNewPluginSources(
      {
        'market.plugins': [
          { registry: OFFICIAL, id: 'a', range: '^1.2.0' },
          { registry: EVIL, id: 'b' },
        ],
      },
      { registries: [OFFICIAL] }
    )
    expect(record).toEqual({ [`marketPlugins.${OFFICIAL}#a`]: { range: '^1.2.0' } })
  })
})
