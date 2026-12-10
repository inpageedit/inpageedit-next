import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InPageEdit, IWikiTitle } from '@inpageedit/engine'
import { bootEngine, MockWiki } from '@inpageedit/engine/testing'
import type { PageContext } from '../bootstrap/page-context'
import { CurrentPageService } from './current-page'

let active: InPageEdit | undefined

async function mount(query: string, facts: Partial<PageContext>, wiki?: MockWiki) {
  history.replaceState(null, '', `/?title=Example&${query}`)
  const { ipe } = await bootEngine({ wiki })
  active = ipe
  ipe.plugin(CurrentPageService, {
    page: {
      wgPageName: 'Example',
      wgRevisionId: 0,
      wgCurRevisionId: 102,
      ...facts,
    } as PageContext,
  })
  return ipe
}

afterEach(async () => {
  await active?.stop()
  active = undefined
  history.replaceState(null, '', '/')
})

describe('current-page quick-edit target', () => {
  it.each([
    ['oldid=100', { wgRevisionId: 100 }, 100],
    ['oldid=100&diff=101', { wgRevisionId: 101, wgDiffNewId: 101 }, 101],
    ['diff=101&diffonly=1', { wgRevisionId: 0, wgDiffNewId: 101 }, 101],
    ['diff=101&diffonly=1', { wgRevisionId: 0 }, 101],
    ['oldid=101&diff=prev', {}, 101],
    ['oldid=101&diff=cur', {}, undefined],
    ['oldid=101&diff=0', {}, undefined],
    ['oldid=100&direction=next&diff=103', {}, 103],
  ] as const)('resolves %s without a canonical link', async (query, facts, expected) => {
    const ipe = await mount(query, facts)
    expect(ipe.currentPage.isEditable).toBe(true)
    expect(await ipe.currentPage.resolveEditRevision()).toBe(expected)
  })

  it('discards the rendered revision after a same-page diff change and resolves relative next by IDs', async () => {
    const wiki = new MockWiki()
    const fetch = wiki.fetch
    const compare = vi.fn((url: URL) => {
      expect(url.searchParams.get('fromrev')).toBe('101')
      expect(url.searchParams.get('torelative')).toBe('next')
      expect(url.searchParams.get('prop')).toBe('ids')
      return Response.json({ compare: { torevid: 102 } })
    })
    wiki.fetch = (input, init) => {
      const request = new Request(input, init)
      const url = new URL(request.url)
      return url.searchParams.get('action') === 'compare'
        ? Promise.resolve(compare(url))
        : fetch(request)
    }
    const ipe = await mount('oldid=100&diff=101', { wgRevisionId: 101, wgDiffNewId: 101 }, wiki)
    history.pushState(null, '', '/?title=Example&oldid=101&diff=next')
    expect(await ipe.currentPage.resolveEditRevision()).toBe(102)
    history.replaceState(null, '', '/?title=Example&oldid=102&diff=prev')
    expect(await ipe.currentPage.resolveEditRevision()).toBe(102)
    history.replaceState(null, '', '/?title=Example')
    expect(await ipe.currentPage.resolveEditRevision()).toBeUndefined()
    expect(compare).toHaveBeenCalledTimes(1)
  })

  it('restores history titles after navigation and ignores an older lookup finishing late', async () => {
    const ipe = await mount('', {})
    let finishFirst!: (title: IWikiTitle) => void
    const first = new Promise<IWikiTitle>((resolve) => (finishFirst = resolve))
    const other = ipe.wikiTitle.newTitle('Other')
    vi.spyOn(ipe.wikiTitle, 'parseWikiLink').mockImplementation((link) => {
      const url = new URL(link)
      return {
        url,
        hash: '',
        params: url.searchParams,
        action: 'view',
        revId: Number(url.searchParams.get('oldid')),
      }
    })
    const resolveTitle = vi.spyOn(ipe.wikiTitle, 'newTitleFromRevision')
    resolveTitle.mockReturnValueOnce(first).mockResolvedValueOnce(other)
    history.pushState(null, '', '/?oldid=105')
    history.pushState(null, '', '/?oldid=106')
    await vi.waitFor(() => expect(ipe.currentPage.wikiTitle).toBe(other))
    finishFirst(ipe.wikiTitle.newTitle('Earlier'))
    await first
    expect(ipe.currentPage.wikiTitle).toBe(other)
    expect(ipe.currentPage.isEditable).toBe(true)
    expect(await ipe.currentPage.resolveEditRevision()).toBe(106)
  })

  it.each(['/', '/w/index.php'])(
    'resolves a bare numeric diff at %s with the real parser',
    async (path) => {
      const ipe = await mount('', {})
      vi.spyOn(ipe.wiki, 'baseUrl', 'get').mockReturnValue(location.origin)
      vi.spyOn(ipe.wiki, 'landingPageUrl', 'get').mockReturnValue(location.origin + '/')
      vi.spyOn(ipe.wiki, 'articlePath', 'get').mockReturnValue('/wiki/$1')
      vi.spyOn(ipe.wiki, 'scriptPath', 'get').mockReturnValue('/w')
      // The index entry comes from siteinfo's general.script: keep it consistent with scriptPath
      vi.spyOn(ipe.wiki, 'general', 'get').mockReturnValue({
        ...ipe.wiki.siteInfo.general,
        script: '/w/index.php',
      })
      const lookup = vi
        .spyOn(ipe.wikiTitle, 'newTitleFromRevision')
        .mockResolvedValue(ipe.wikiTitle.newTitle('Other'))

      history.pushState(null, '', path + '?diff=106&diffonly=1')
      expect(ipe.currentPage.isEditable).toBe(false)
      expect(lookup).toHaveBeenCalledWith(106)
      await vi.waitFor(() => expect(ipe.currentPage.wikiTitle?.getPrefixedText()).toBe('Other'))
      expect(await ipe.currentPage.resolveEditRevision()).toBe(106)

      history.replaceState(null, '', '/?title=Other&oldid=100&diff=0')
      expect(await ipe.currentPage.resolveEditRevision()).toBeUndefined()
    }
  )

  it('does not fall back to latest for an unresolved diff', async () => {
    const ipe = await mount('oldid=101&diff=next', {})
    await expect(ipe.currentPage.resolveEditRevision()).rejects.toThrow()
  })
})
