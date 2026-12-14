// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it('switches the history diff and remembers the choice for unsaved edits', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    vi.spyOn(ipe.resourceLoader, 'loadStyle').mockResolvedValue(undefined as never)

    const [from, to] = wiki.pages.get('Example')!.revisions
    const modal = ipe.quickDiffUI.open({ fromrev: from!.revid, torev: to!.revid })
    const window = modal.get$window()
    await vi.waitFor(() =>
      expect(window.querySelector('.ipe-diff-body .diff-addedline')).not.toBeNull()
    )

    const choose = (root: ParentNode, value: string) => {
      const select = root.querySelector<HTMLSelectElement>('.ipe-diff-layout select')!
      select.value = value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    choose(window, 'inline')
    await vi.waitFor(() => {
      expect(window.querySelector('.ipe-diff-inline ins')?.textContent).toContain('{{Notice}}')
      expect(window.querySelector<HTMLSelectElement>('.ipe-diff-layout select')?.value).toBe(
        'inline'
      )
      expect(ipe.quickDiffUI.prefs.get('layout')).toBe('inline')
    })

    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    view.setText('An unsaved draft')
    view.activateTab('diff')
    await vi.waitFor(() =>
      expect(view.root.querySelector('.ipe-diff-inline ins')?.textContent).toBe('An unsaved draft')
    )
    choose(view.root, 'table')
    await vi.waitFor(() => {
      expect(view.root.querySelector('.ipe-diff-body .diff-addedline')?.textContent).toBe(
        'An unsaved draft'
      )
      expect(view.root.querySelector('.ipe-diff-inline')).toBeNull()
    })
    expect(view.getText()).toBe('An unsaved draft')
    expect(wiki.pages.get('Example')!.revisions.at(-1)!.content).not.toBe('An unsaved draft')
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
