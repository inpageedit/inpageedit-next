// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

function pressSave(target: HTMLElement, shiftKey = false) {
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: shiftKey ? 'S' : 's',
      ctrlKey: true,
      shiftKey,
      bubbles: true,
      cancelable: true,
    })
  )
}

it('keeps minor edit checked after a failed shortcut submission and uses it on normal retry', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    await ipe.preferences.set('quickEditUI', 'keyshortcutSaveMinor', 'ctrl-shift-s')
    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    expect(view).toBeDefined()
    if (!view) throw new Error('Quick Edit did not open')
    view.setText('Retried minor edit')

    const checkbox = view.root.querySelector<HTMLInputElement>('input[name="minor"]')!
    expect(checkbox.checked).toBe(false)
    const submit = vi.spyOn(ipe.quickEdit, 'submit').mockRejectedValueOnce(new Error('Save failed'))

    pressSave(view.textarea, true)
    await vi.waitFor(() => {
      expect(submit).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        expect.objectContaining({ minor: true })
      )
      expect(checkbox.checked).toBe(true)
    })

    pressSave(view.textarea)
    await vi.waitFor(() => {
      expect(submit).toHaveBeenNthCalledWith(
        2,
        expect.anything(),
        expect.objectContaining({ minor: true })
      )
      expect(wiki.pages.get('Example')?.revisions.at(-1)?.content).toBe('Retried minor edit')
    })
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})

it('keeps an unsafe section conflict draft open without refreshing or sending another edit', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const view = await ipe.quickEditUI.open({ title: 'Example', section: 2, reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    const originalText = view.session.originalText
    const originalRevision = view.session.revision
    const safeRefresh = vi.fn()
    ipe.on('quick-edit-ui/conflict', safeRefresh)
    view.setText('Unsaved section draft')
    wiki.write('Example', 'lead\n== History ==\nOnly one section now.\n')

    pressSave(view.textarea)
    await vi.waitFor(() => expect(document.body.textContent).toContain(ipe.$('quickEdit.error.sectionChanged')))
    expect(view.getText()).toBe('Unsaved section draft')
    expect(view.session.originalText).toBe(originalText)
    expect(view.session.revision).toBe(originalRevision)
    expect(safeRefresh).not.toHaveBeenCalled()

    pressSave(view.textarea)
    await vi.waitFor(() => expect(document.body.textContent).toContain(ipe.$('quickEdit.error.refreshRequired')))
    expect(wiki.requests.filter(({ action }) => action === 'edit')).toHaveLength(1)
    expect(view.getText()).toBe('Unsaved section draft')
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
