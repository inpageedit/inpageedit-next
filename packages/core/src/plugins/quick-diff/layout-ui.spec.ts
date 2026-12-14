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

    const choose = (root: ParentNode, inline: boolean) => {
      const toggle = root.querySelector<HTMLInputElement>('.ipe-diff-layout [role="switch"]')!
      toggle.checked = inline
      toggle.dispatchEvent(new Event('change', { bubbles: true }))
    }
    choose(window, true)
    await vi.waitFor(() => {
      expect(window.querySelector('.ipe-diff-inline ins')?.textContent).toContain('{{Notice}}')
      expect(window.querySelector<HTMLInputElement>('.ipe-diff-layout input')?.checked).toBe(true)
      expect(window.querySelector('.ipe-diff-inline td')?.getAttribute('colspan')).toBe('4')
      expect(ipe.quickDiffUI.prefs.get('layout')).toBe('inline')
    })

    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    view.setText('An unsaved draft')
    view.activateTab('diff')
    await vi.waitFor(() =>
      expect(view.root.querySelector('.ipe-diff-inline ins')?.textContent).toBe('An unsaved draft')
    )
    choose(view.root, false)
    await vi.waitFor(() => {
      expect(view.root.querySelector('.ipe-diff-body .diff-addedline')?.textContent).toBe(
        'An unsaved draft'
      )
      expect(view.root.querySelector('.ipe-diff-inline')).toBeNull()
    })
    expect(view.getText()).toBe('An unsaved draft')
    expect(wiki.pages.get('Example')!.revisions.at(-1)!.content).not.toBe('An unsaved draft')

    const wikiOptions = { ...ipe.wiki.userOptions, 'diff-type': 'inline' }
    vi.spyOn(ipe.wiki, 'userOptions', 'get').mockReturnValue(wikiOptions)
    await ipe.quickDiffUI.prefs.set('layout', 'preferences')
    const followed = ipe.quickDiffUI.open({ fromrev: from!.revid, torev: to!.revid }).get$window()
    await vi.waitFor(() => expect(followed.querySelector('.ipe-diff-inline ins')).not.toBeNull())
    choose(followed, false)
    await vi.waitFor(() => {
      expect(followed.querySelector('.ipe-diff-body .diff-addedline')).not.toBeNull()
      expect(ipe.quickDiffUI.prefs.get('layout')).toBe('table')
    })
    expect(ipe.wiki.userOptions?.['diff-type']).toBe('inline')
    expect(wiki.requests.some(({ action }) => action === 'options')).toBe(false)
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})

it('shows single-column source diffs when the MediaWiki API rejects native inline', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    vi.spyOn(ipe.resourceLoader, 'loadStyle').mockResolvedValue(undefined as never)
    await ipe.quickDiffUI.prefs.set('layout', 'inline')
    const request = ipe.quickDiff.compare.bind(ipe.quickDiff)
    const compare = vi.spyOn(ipe.quickDiff, 'compare').mockImplementation(async (options) => {
      if (options.difftype === 'inline') {
        throw Object.assign(new Error('Unrecognized value for parameter "difftype": inline.'), {
          code: 'badvalue',
        })
      }
      return request(options)
    })
    const [from, to] = wiki.pages.get('Example')!.revisions
    const popup = ipe.quickDiffUI.open({ fromrev: from!.revid, torev: to!.revid })
    await vi.waitFor(() =>
      expect(
        popup.get$window().querySelector('.ipe-inline-fallback .mw-diff-inline-added')?.textContent
      ).toContain('{{Notice}}')
    )
    expect(
      popup.get$window().querySelector<HTMLInputElement>('.ipe-diff-layout input')?.checked
    ).toBe(true)

    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    view.setText('Preview without saving')
    view.activateTab('diff')
    await vi.waitFor(() =>
      expect(
        view.root.querySelector('.ipe-inline-fallback .mw-diff-inline-added')?.textContent
      ).toContain('Preview without saving')
    )
    expect(compare.mock.calls.map(([options]) => options.difftype)).toEqual([
      'inline',
      'table',
      'table',
    ])
    expect(view.getText()).toBe('Preview without saving')
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
