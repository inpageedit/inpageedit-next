// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { onKeyCombo } from '../../utils/key-combo'
import { bindSaveShortcuts } from './save-shortcuts'

function press(target: HTMLElement, shiftKey = false) {
  const event = new KeyboardEvent('keydown', {
    key: shiftKey ? 'S' : 's',
    ctrlKey: true,
    shiftKey,
    bubbles: true,
    cancelable: true,
  })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

describe('quick edit save shortcuts', () => {
  it('keeps normal save and leaves minor save unbound by default', () => {
    const editor = document.createElement('textarea')
    const submit = vi.fn()
    bindSaveShortcuts(editor, 'ctrl-s', '', submit)

    expect(press(editor, true)).toBe(false)
    expect(press(editor)).toBe(true)
    expect(submit.mock.calls).toEqual([[false]])
  })

  it('marks just the matching submission as minor in its own window', () => {
    const dialog = document.createElement('section')
    const editor = dialog.appendChild(document.createElement('textarea'))
    const outside = document.createElement('textarea')
    const submit = vi.fn()
    const unbind = bindSaveShortcuts(dialog, 'ctrl-s', 'ctrl-shift-s', submit)

    expect(press(outside, true)).toBe(false)
    expect(press(editor, true)).toBe(true)
    expect(press(editor)).toBe(true)
    unbind()
    expect(press(editor, true)).toBe(false)
    expect(press(editor)).toBe(false)
    expect(submit.mock.calls).toEqual([[true], [false]])
  })

  it('keeps ordinary save on overlapping combinations without disabling distinct ones', () => {
    const editor = document.createElement('textarea')
    const submit = vi.fn()
    bindSaveShortcuts(editor, 'ctrl-s', 'Control+S, Shift+Ctrl+S', submit)

    press(editor)
    press(editor, true)
    expect(submit.mock.calls).toEqual([[false], [true]])
  })

  it('does not submit when preview or diff claims the key, even if attached later', () => {
    for (const [key, shortcut] of [
      ['i', 'ctrl-i'],
      ['d', 'ctrl-d'],
    ]) {
      const editor = document.createElement('textarea')
      const submit = vi.fn()
      const switchTab = vi.fn()
      bindSaveShortcuts(editor, 'ctrl-s', shortcut, submit)
      const unbindTab = onKeyCombo(editor, shortcut, switchTab)
      const pressTabKey = () =>
        editor.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, cancelable: true }))

      pressTabKey()
      expect(switchTab).toHaveBeenCalledOnce()
      expect(submit).not.toHaveBeenCalled()

      unbindTab()
      pressTabKey()
      expect(submit).toHaveBeenCalledExactlyOnceWith(true)
    }
  })
})
