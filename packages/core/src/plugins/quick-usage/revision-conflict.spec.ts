// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it('reloads only revision-sensitive usage panels when a conflict switches to the latest revision', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const revision = wiki.pages.get('Example')!.revisions[0]!.revid
    const loads = vi.fn()
    ipe.on('quick-usage/load', (payload) => {
      loads(payload.kind, payload.target.revision)
      if (payload.kind === 'templates' && payload.target.revision === revision) {
        payload.load = async () => [{ ns: 10, title: 'Template:Old revision only' }]
      }
    })
    const view = await ipe.quickEditUI.open({ title: 'Example', revision, reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    const panel = (tab: string) => view.root.querySelector(`.ipe-quick-edit__panel--${tab}`)
    expect(loads).not.toHaveBeenCalled()
    view.activateTab('templates')
    await vi.waitFor(() => expect(panel('templates')?.textContent).toContain('Old revision only'))
    view.activateTab('backlinks')
    await vi.waitFor(() => expect(loads).toHaveBeenCalledWith('backlinks', revision))
    const backlinks = panel('backlinks')

    view.activateTab('edit')
    view.setText('Unsaved edit')
    wiki.write('Example', 'A newer edit')
    view.textarea.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    )
    await vi.waitFor(() => expect(view.session.revision?.isOld).toBe(false))
    expect(panel('templates')).toBeNull()
    expect(panel('backlinks')).toBe(backlinks)
    expect(loads.mock.calls).toEqual([
      ['templates', revision],
      ['backlinks', revision],
    ])

    view.activateTab('images')
    await vi.waitFor(() => expect(loads).toHaveBeenCalledWith('files', undefined))
    view.activateTab('templates')
    await vi.waitFor(() => expect(panel('templates')?.textContent).toContain('Notice'))
    expect(panel('templates')?.textContent).not.toContain('Old revision only')
    expect(loads.mock.calls).toEqual([
      ['templates', revision],
      ['backlinks', revision],
      ['files', undefined],
      ['templates', undefined],
    ])
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
