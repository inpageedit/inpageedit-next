// @vitest-environment happy-dom
import { flush } from 'solid-js'
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it('reports an unsaved Minor edit preference and keeps the last saved value when storage is full', async () => {
  const fetch = window.fetch
  vi.stubGlobal('indexedDB', undefined)
  localStorage.clear()
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  const failure = new DOMException('Storage is full', 'QuotaExceededError')
  let fail = true
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const storage = ipe.preferences.database.store
    const setItem = storage.set.bind(storage)
    const write = vi.spyOn(storage, 'set').mockImplementation(async (key, value) => {
      if (fail && key === 'quickEdit.minor') throw failure
      await setItem(key, value)
    })
    const notices = vi.spyOn(ipe.modal, 'notify')
    const saved = vi.fn()
    ipe.on('preferences-ui/saved', saved)
    const modal = ipe.preferencesUI.open('editor')
    flush()
    const toggle = modal.get$window().querySelector<HTMLInputElement>('[data-key="minor"] input')!
    expect(toggle).toBeTruthy()
    expect(toggle.checked).toBe(false)
    toggle.checked = true
    toggle.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() =>
      expect(write.mock.calls.some(([key]) => key === 'quickEdit.minor')).toBe(true)
    )
    expect(ipe.preferences.get('quickEdit', 'minor')).toBe(false)
    expect(await ipe.preferences.database.get('quickEdit.minor')).toBeUndefined()
    await vi.waitFor(() =>
      expect(notices).toHaveBeenCalledWith('error', { content: failure.message })
    )
    expect(toggle.checked).toBe(false)
    expect(saved).not.toHaveBeenCalled()

    fail = false
    toggle.checked = true
    toggle.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() =>
      expect(saved).toHaveBeenCalledWith({ changes: { 'quickEdit.minor': true } })
    )
    expect(ipe.preferences.get('quickEdit', 'minor')).toBe(true)
    expect(await ipe.preferences.database.get('quickEdit.minor')).toBe(true)
    expect(toggle.checked).toBe(true)
  } finally {
    await ipe.stop()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    window.fetch = fetch
    localStorage.clear()
  }
})
