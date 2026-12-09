import { describe, expect, it } from 'vitest'
import {
  formatKeyCombo,
  IS_MAC,
  keyComboOf,
  normalizeKeyCombos,
  sharedKeyCombos,
  withoutKeyCombos,
} from './key-combo'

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

  it('分隔符本身作为按键时以名称记录，存储后仍能匹配', () => {
    for (const key of ['-', '+', ',', '|', ' ']) {
      const e = { ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, key }
      expect(normalizeKeyCombos(formatKeyCombo(e))).toEqual([keyComboOf(e)])
    }
    expect(press('-', { ctrlKey: true })).toBe('ctrl+minus')
    expect(normalizeKeyCombos('ctrl-plus | ctrl-comma')).toEqual(['ctrl+plus', 'ctrl+comma'])
  })
})

describe('recording and conflicts', () => {
  const primary = IS_MAC ? 'meta' : 'ctrl'

  it('records the platform primary modifier as mod', () => {
    const e = { ctrlKey: !IS_MAC, metaKey: IS_MAC, altKey: false, shiftKey: true, key: 'S' }
    expect(formatKeyCombo(e)).toBe('mod-shift-s')
    expect(normalizeKeyCombos(formatKeyCombo(e))).toEqual([keyComboOf(e)])
  })

  it('compares shortcuts after expanding mod and aliases', () => {
    expect(sharedKeyCombos('mod-s', `${primary}+s`)).toEqual([`${primary}+s`])
    expect(sharedKeyCombos('ctrl-s, ctrl-shift-s', 'Shift+Ctrl+S')).toEqual(['ctrl+shift+s'])
    expect(sharedKeyCombos('ctrl-s', '')).toEqual([])
  })

  it('removes only the conflicting alternatives', () => {
    expect(withoutKeyCombos('ctrl-s, Ctrl+Shift+S', ['ctrl+shift+s'])).toBe('ctrl-s')
    expect(withoutKeyCombos('ctrl-s', ['ctrl+s'])).toBe('')
  })
})
