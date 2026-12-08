import { describe, expect, it } from 'vitest'
import { keyComboOf, normalizeKeyCombos } from './key-combo'

const press = (
  key: string,
  mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}
) => keyComboOf({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, key, ...mods })

describe('快捷键匹配', () => {
  it('偏好面板记录的 "ctrl-d" 与按键事件一致', () => {
    expect(normalizeKeyCombos('ctrl-d')).toEqual([press('d', { ctrlKey: true })])
  })

  it('修饰键顺序与大小写无关', () => {
    expect(normalizeKeyCombos('Shift+Ctrl+I')).toEqual([
      press('I', { ctrlKey: true, shiftKey: true }),
    ])
  })

  it('支持多个备选与别名', () => {
    expect(normalizeKeyCombos('cmd-s, control+s')).toEqual(['meta+s', 'ctrl+s'])
  })

  it('空值不产生任何组合', () => {
    expect(normalizeKeyCombos('')).toEqual([])
    expect(normalizeKeyCombos('ctrl')).toEqual([])
  })
})
