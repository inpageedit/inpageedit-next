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
