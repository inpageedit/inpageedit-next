// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it('follows the layout preference, or the one of MediaWiki, for revisions and unsaved edits', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    vi.spyOn(ipe.resourceLoader, 'loadStyle').mockResolvedValue(undefined as never)

    const [from, to] = wiki.pages.get('Example')!.revisions
    const open = () => ipe.quickDiffUI.open({ fromrev: from!.revid, torev: to!.revid }).get$window()
    const table = open()
    await vi.waitFor(() =>
      expect(table.querySelector('.ipe-diff-body .diff-addedline')).not.toBeNull()
    )

    await ipe.quickDiffUI.prefs.set('layout', 'inline')
    const inline = open()
    await vi.waitFor(() => {
      expect(inline.querySelector('.ipe-diff-inline ins')?.textContent).toContain('{{Notice}}')
      expect(inline.querySelector('.ipe-diff-inline td')?.getAttribute('colspan')).toBe('4')
    })

    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    view.setText('An unsaved draft')
    view.activateTab('diff')
    await vi.waitFor(() =>
      expect(view.root.querySelector('.ipe-diff-inline ins')?.textContent).toBe('An unsaved draft')
    )
    await ipe.quickDiffUI.prefs.set('layout', 'table')
    view.activateTab('edit')
    view.activateTab('diff')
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
    const followed = open()
    await vi.waitFor(() => expect(followed.querySelector('.ipe-diff-inline ins')).not.toBeNull())
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})

it('lets a plugin replace the fallback before rendering a revision or an unsaved edit', async () => {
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
    const revisions = { fromrev: from!.revid, torev: to!.revid }
    const initial = ipe.quickDiffUI.open(revisions).get$window()
    await vi.waitFor(() => {
      expect(initial.querySelector('.ipe-diff-body .diff-addedline')).not.toBeNull()
      expect(initial.querySelector('.ipe-diff-notice')).not.toBeNull()
    })

    const calls: string[] = []
    ipe.on('quick-diff-ui/before-render', async (payload) => {
      expect(payload.requestedLayout).toBe('inline')
      expect(payload.result.layout).toBe('table')
      expect(payload.result.inlineUnavailable).toBe(true)
      expect(payload.result.data.body).toContain('diff-addedline')
      await Promise.resolve()
      calls.push('before')
      payload.result = {
        ...payload.result,
        data: {
          ...payload.result.data,
          body: '<div class="mw-diff-inline-added">Plugin inline</div>',
        },
        layout: 'inline',
        inlineUnavailable: false,
      }
    })
    ipe.on('quick-diff-ui/loaded', ({ compare }) => {
      expect(compare.body).toContain('Plugin inline')
      calls.push('loaded')
    })

    const popup = ipe.quickDiffUI.open(revisions).get$window()
    await vi.waitFor(() =>
      expect(popup.querySelector('.ipe-diff-inline')?.textContent).toBe('Plugin inline')
    )
    expect(popup.querySelector('.ipe-diff-notice')).toBeNull()

    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    view.setText('Preview without saving')
    view.activateTab('diff')
    await vi.waitFor(() =>
      expect(view.root.querySelector('.ipe-diff-inline')?.textContent).toBe('Plugin inline')
    )
    expect(calls).toEqual(['before', 'loaded', 'before', 'loaded'])
    expect(compare.mock.calls.map(([options]) => options.difftype)).toEqual([
      'inline',
      'table',
      'table',
      'table',
    ])
    expect(view.getText()).toBe('Preview without saving')
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
