import { render } from '@solidjs/web'
import { flush } from 'solid-js'
import { expect, it, vi } from 'vitest'
import { KeyCombo } from './KeyCombo'

it('starts recording when a click does not natively focus the button', () => {
  const host = document.body.appendChild(document.createElement('div'))
  const onChange = vi.fn()
  const dispose = render(
    () => (
      <KeyCombo
        value=""
        onChange={onChange}
        labels={{
          idle: 'Record',
          recording: 'Press a key combination',
          hint: 'Esc',
          clear: 'Clear',
        }}
      />
    ),
    host
  )

  try {
    const capture = host.querySelector('button')!
    const focus = vi.spyOn(capture, 'focus')
    expect(document.activeElement).not.toBe(capture)

    // HTMLElement.click() fires click without the pointer's default focus behavior, as in Safari.
    capture.click()
    flush()
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(document.activeElement).toBe(capture)
    expect(capture.getAttribute('aria-label')).toBe('Press a key combination')

    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'K', shiftKey: true, bubbles: true, cancelable: true })
    )
    flush()
    expect(onChange).toHaveBeenCalledExactlyOnceWith('shift-k')
    expect(document.activeElement).not.toBe(capture)
    expect(capture.getAttribute('aria-label')).toBe('Record')
  } finally {
    dispose()
    host.remove()
  }
})
