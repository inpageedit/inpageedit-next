import { describe, expect, it } from 'vitest'
import { mapLegacyPreferences } from './migrate-0.19'

describe('0.19 偏好迁移', () => {
  it('改名的字段按映射表迁移，其余保持 ns.key', () => {
    expect(
      mapLegacyPreferences({
        'quickEdit.editSummary': 'my summary',
        'quickEdit.keyshortcut.save': 'ctrl-shift-s',
        toolboxAlwaysShow: true,
        'quickMove.reason': 'move',
      })
    ).toEqual({
      'quickEdit.summary': 'my summary',
      'quickEditUI.keyshortcutSave': 'ctrl-shift-s',
      'toolbox.alwaysShow': true,
      'quickMove.reason': 'move',
    })
  })

  it('丢弃内部字段与无法确定命名空间的旧键', () => {
    expect(mapLegacyPreferences({ _touched: 1, orphan: 'x' })).toEqual({})
  })

  it('官方 v1 registry 换成 v2 地址，第三方 v1 地址移到 legacyRegistries', () => {
    const v1 = 'https://registry.ipe.wiki/registry.v1.json'
    const out = mapLegacyPreferences({
      'pluginStore.registries': [v1, 'https://zh.example.org/registry.v1.json'],
      'pluginStore.plugins': [
        { source: 'online_manifest', registry: v1, id: 'quick-cat' },
        { source: 'online_manifest', registry: 'https://zh.example.org/registry.v1.json', id: 'x' },
      ],
    })
    expect(out['pluginStore.registries']).toEqual(['https://registry.ipe.wiki/registry.v2.json'])
    expect(out['pluginStore.legacyRegistries']).toEqual(['https://zh.example.org/registry.v1.json'])
    expect(out['pluginStore.plugins']).toEqual([
      { registry: 'https://registry.ipe.wiki/registry.v2.json', id: 'quick-cat' },
      { registry: 'https://zh.example.org/registry.v1.json', id: 'x' },
    ])
  })
})
