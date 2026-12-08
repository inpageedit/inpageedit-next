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
})
