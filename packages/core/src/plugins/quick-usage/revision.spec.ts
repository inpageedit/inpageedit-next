// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it('loads old templates and images lazily from the same whole revision', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const oldid = wiki.pages.get('Example')!.revisions[0].revid
  const requests: URLSearchParams[] = []
  const fetchWiki = wiki.fetch
  wiki.fetch = async (input, init) => {
    const request = new Request(input, init)
    const query = new URL(request.url).searchParams
    if (request.method === 'POST') {
      const body = request.clone()
      const fields = body.headers.get('content-type')?.includes('multipart/form-data')
        ? await body.formData()
        : new URLSearchParams(await body.text())
      fields.forEach((value, key) => query.set(key, String(value)))
    }
    requests.push(query)
    if (query.get('action') === 'parse') {
      return Response.json({
        parse: { templates: [{ ns: 10, title: 'Template:Past' }], images: ['Past.png'] },
      })
    }
    if (query.get('prop') === 'imageinfo') {
      return Response.json({
        query: { pages: [{ ns: 6, title: 'File:Past.png', imageinfo: [{ url: '/past.png' }] }] },
      })
    }
    return fetchWiki(request)
  }
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    await ipe.i18n.setLanguage('en')
    const view = await ipe.quickEditUI.open({ revision: oldid, section: 0 })
    expect(view?.session.revision?.isOld).toBe(true)
    if (!view) throw new Error('Quick Edit did not open')
    const parses = () => requests.filter((r) => r.get('action') === 'parse')
    const images = () => requests.filter((r) => r.get('prop') === 'imageinfo')
    expect(parses()).toHaveLength(0)
    expect(images()).toHaveLength(0)
    view.activateTab('templates')
    await vi.waitFor(() => expect(view.modal.get$window().textContent).toContain('Template:Past'))
    expect(parses()).toHaveLength(1)
    expect(parses()[0].get('oldid')).toBe(String(oldid))
    expect(parses()[0].get('prop')).toBe('templates|images')
    expect(parses()[0].has('section')).toBe(false)
    expect(images()).toHaveLength(0)
    view.activateTab('images')
    await vi.waitFor(() => expect(images()).toHaveLength(1))
    await vi.waitFor(() => expect(view.modal.get$window().textContent).toContain('Past.png'))
    expect(images()[0].get('titles')).toBe('File:Past.png')
    expect(images()[0].has('generator')).toBe(false)
    expect(parses()).toHaveLength(1)

    view.activateTab('backlinks')
    await vi.waitFor(() =>
      expect(requests.some((r) => r.get('list') === 'backlinks|embeddedin')).toBe(true)
    )
    expect(parses()).toHaveLength(1)
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})

async function withOldEditor(
  run: (
    ipe: ReturnType<typeof createBrowserInPageEdit>,
    wiki: ReturnType<typeof setupMockWiki>
  ) => Promise<void>
) {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    await ipe.i18n.setLanguage('en')
    await run(ipe, wiki)
  } finally {
    vi.restoreAllMocks()
    await ipe.stop()
    window.fetch = fetch
  }
}

it('lets the other usage tab retry after a temporary parse failure', async () => {
  await withOldEditor(async (ipe, wiki) => {
    const oldid = wiki.pages.get('Example')!.revisions[0].revid
    const parse = vi
      .spyOn(ipe.quickUsage, 'revisionUsage')
      .mockRejectedValueOnce(new Error('Temporary parse failure'))
      .mockResolvedValue({ templates: [], images: [] })
    const view = (await ipe.quickEditUI.open({ revision: oldid }))!
    view.activateTab('templates')
    await vi.waitFor(() =>
      expect(view.modal.get$window().textContent).toContain('Temporary parse failure')
    )
    view.activateTab('images')
    await vi.waitFor(() => expect(parse.mock.calls).toEqual([[oldid], [oldid]]))
  })
})

it('discards rendered old usage panels without eagerly loading new ones after a save conflict', async () => {
  await withOldEditor(async (ipe, wiki) => {
    const oldid = wiki.pages.get('Example')!.revisions[0].revid
    vi.spyOn(ipe.quickUsage, 'revisionUsage').mockResolvedValue({
      templates: [{ ns: 10, title: 'Template:Past' }],
      images: ['Past.png'],
    })
    const currentTemplates = vi.spyOn(ipe.quickUsage, 'templates')
    const currentImages = vi.spyOn(ipe.quickUsage, 'files')
    const backlinks = vi.spyOn(ipe.quickUsage, 'backlinks')
    wiki.usage.set('Example', { templates: ['Template:Current'], images: ['File:Current.png'] })
    wiki.write('File:Current.png', 'current file')
    const view = (await ipe.quickEditUI.open({ revision: oldid, reloadAfterSave: false }))!
    const win = view.modal.get$window()

    view.activateTab('templates')
    await vi.waitFor(() => expect(win.textContent).toContain('Template:Past'))
    view.activateTab('backlinks')
    await vi.waitFor(() => expect(backlinks).toHaveBeenCalledTimes(1))
    view.activateTab('edit')
    view.setText('My change')
    const newer = wiki.write('Example', 'Someone else changed the page').revisions.at(-1)!.revid
    win.querySelector<HTMLButtonElement>('.ipe-quick-edit__submit')!.click()
    await vi.waitFor(() => {
      expect(view.session.revision?.id).toBe(newer)
      expect(win.querySelector('.ipe-quick-edit__panel--templates')).toBeNull()
    })
    expect(currentTemplates).not.toHaveBeenCalled()
    expect(currentImages).not.toHaveBeenCalled()

    view.activateTab('images')
    await vi.waitFor(() => expect(win.textContent).toContain('Current.png'))
    expect(currentImages).toHaveBeenCalledTimes(1)
    view.activateTab('templates')
    await vi.waitFor(() => expect(win.textContent).toContain('Template:Current'))
    expect(win.textContent).not.toContain('Template:Past')
    view.activateTab('backlinks')
    expect(backlinks).toHaveBeenCalledTimes(1)
  })
})
