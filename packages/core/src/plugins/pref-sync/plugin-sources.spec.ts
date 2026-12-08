import { describe, expect, it } from 'vitest'
import { withoutNewPluginSources } from './plugin-sources'

const OFFICIAL = 'https://registry.ipe.wiki/registry.v2.json'

describe('withoutNewPluginSources', () => {
  it('导入不能加入市场、换镜像，也不能装来自未添加市场或 npm 的插件', () => {
    const { record, skipped } = withoutNewPluginSources(
      {
        'pluginStore.registries': [OFFICIAL, 'https://evil.example/registry.v2.json'],
        'pluginStore.npmCdn': 'https://evil.example/{name}@{version}/{path}',
        'pluginStore.plugins': [
          { registry: OFFICIAL, id: 'a' },
          { registry: 'npm:', id: 'evil' },
          { registry: 'https://evil.example/registry.v2.json', id: 'b' },
        ],
        'quickEdit.minor': true,
      },
      { registries: [OFFICIAL], plugins: [] }
    )
    expect(record).toEqual({
      'pluginStore.plugins': [{ registry: OFFICIAL, id: 'a' }],
      'quickEdit.minor': true,
    })
    expect(skipped).toEqual([
      'pluginStore.registries',
      'pluginStore.npmCdn',
      'pluginStore.plugins: npm: evil',
      'pluginStore.plugins: https://evil.example/registry.v2.json b',
    ])
  })

  it('本机从其他来源装的插件在导入后保留', () => {
    const { record } = withoutNewPluginSources(
      { 'pluginStore.plugins': [{ registry: OFFICIAL, id: 'a' }] },
      {
        registries: [OFFICIAL],
        plugins: [
          { registry: OFFICIAL, id: 'old' },
          { registry: 'npm:', id: 'mine' },
        ],
      }
    )
    expect(record['pluginStore.plugins']).toEqual([
      { registry: 'npm:', id: 'mine' },
      { registry: OFFICIAL, id: 'a' },
    ])
  })
})
