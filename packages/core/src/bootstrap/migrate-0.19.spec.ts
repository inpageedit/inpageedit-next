import { describe, expect, it } from 'vitest'
import { renderTemplate } from '@inpageedit/engine'
import { mapLegacyPreferences } from './migrate-0.19'

describe('0.19 偏好迁移', () => {
  it('改名的字段按映射表迁移，其余保持 ns.key', () => {
    expect(
      mapLegacyPreferences({
        'quickEdit.editMinor': true,
        'quickEdit.keyshortcut.save': 'ctrl-shift-s',
        toolboxAlwaysShow: true,
        'quickMove.reason': 'move',
      })
    ).toEqual({
      'quickEdit.minor': true,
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
    expect(out['market.registries']).toEqual(['https://registry.ipe.wiki/registry.v2.json'])
    expect(out['market.legacyRegistries']).toEqual(['https://zh.example.org/registry.v1.json'])
    expect(out['market.plugins']).toBeUndefined()
    expect(out['marketPlugins.https://registry.ipe.wiki/registry.v2.json#quick-cat']).toEqual({})
    expect(out['marketPlugins.https://zh.example.org/registry.v1.json#x']).toEqual({})
  })

  it('ipe.wiki 和 jsDelivr 上的官方 v1 地址合并成一个官方市场，同一插件只留一份', () => {
    const v1 = 'https://registry.ipe.wiki/registry.v1.json'
    const jsd = 'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v1.json'
    const v2 = 'https://registry.ipe.wiki/registry.v2.json'
    const out = mapLegacyPreferences({
      'pluginStore.registries': [v1, jsd],
      'pluginStore.plugins': [
        { registry: v1, id: 'a' },
        { registry: jsd, id: 'a' },
        { registry: jsd, id: 'b' },
      ],
    })
    expect(out['market.registries']).toEqual([v2])
    expect(out['market.legacyRegistries']).toBeUndefined()
    expect(Object.keys(out).filter((k) => k.startsWith('marketPlugins.'))).toEqual([
      `marketPlugins.${v2}#a`,
      `marketPlugins.${v2}#b`,
    ])
  })

  it('旧摘要按字面转义后同时用于最新版本与历史版本的编辑', () => {
    for (const summary of ['Tag {{Delete}} via IPE', 'Fix {typo}', 'a \\{b}']) {
      const out = mapLegacyPreferences({ 'quickEdit.editSummary': summary })
      expect(renderTemplate(out['quickEdit.summary'] as string)).toBe(summary)
      expect(out['quickEdit.summaryOldRevision']).toBe(out['quickEdit.summary'])
    }
  })

  it('旧摘要为 0.19 默认值时不迁移，沿用 1.0 默认模板', () => {
    expect(mapLegacyPreferences({ 'quickEdit.editSummary': '[IPE-NEXT] Quick edit' })).toEqual({})
  })

  it('丢弃 1.0 不再使用的 i18n.index_url', () => {
    expect(mapLegacyPreferences({ 'i18n.index_url': 'https://example.org/i18n' })).toEqual({})
  })
})
