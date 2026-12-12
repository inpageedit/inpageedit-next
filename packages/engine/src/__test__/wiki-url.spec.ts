import { describe, expect, it } from 'vitest'
import { bootEngine } from './utils/boot.js'
import { MockWiki } from './utils/mockWiki.js'

describe('ctx.getUrl', () => {
  it('标题按 MediaWiki 的方式编码，不被当作替换模式或查询串', async () => {
    const { ipe } = await bootEngine()
    const base = ipe.wiki.articleBaseUrl.replace('$1', '')
    expect(ipe.getUrl('Help:Foo bar')).toBe(`${base}Help:Foo_bar`)
    expect(ipe.getUrl('C#')).toBe(`${base}C%23`)
    expect(ipe.getUrl('What?')).toBe(`${base}What%3F`)
    expect(ipe.getUrl("$&$'$1")).toBe(`${base}$%26$%27$1`)
    expect(ipe.getUrl('A/B', { action: 'edit' })).toBe(`${base}A/B?action=edit`)
    expect(ipe.wikiTitle.newTitle('C#').getURL().toString()).toBe(`${base}C%23`)
  })
})

describe('ctx.wikiTitle.parseWikiLink', () => {
  it('标题无效的链接返回 null，不抛异常', async () => {
    const { ipe } = await bootEngine()
    const base = ipe.wiki.articleBaseUrl.replace('$1', '')
    expect(ipe.wikiTitle.parseWikiLink(`${base}Talk:`)).toBeNull()
    expect(ipe.wikiTitle.parseWikiLink(`${base}Foo`)?.title?.getPrefixedText()).toBe('Foo')
  })
})

describe('MediaWiki script entry points', () => {
  async function bootScript(script: string, pageOrigin?: string) {
    const wiki = new MockWiki()
    wiki.siteInfo = {
      ...wiki.siteInfo,
      general: { ...wiki.siteInfo.general, scriptpath: '/w', script },
    }
    return (await bootEngine({ wiki, pageOrigin })).ipe
  }

  it('uses the configured entry for diff and section links without matching other scripts', async () => {
    const ipe = await bootScript('/w/i.php')
    const base = ipe.wiki.baseUrl
    const parse = (href: string) => ipe.wikiTitle.parseWikiLink(href)
    expect(ipe.wiki.getScriptUrl()).toBe(`${base}/w/i.php`)
    expect(ipe.wiki.getScriptUrl('load')).toBe(`${base}/w/load.php`)
    expect(ipe.getUrl(12)).toBe(`${base}/w/i.php?curid=12`)
    const diff = parse('/w/i.php?title=Foo&curid=12&diff=106&oldid=104')
    expect([diff?.revId, diff?.params.get('diff')]).toEqual([104, '106'])
    const edit = parse('/w/i.php?title=Foo&action=edit&section=2#heading')
    expect([edit?.title?.getPrefixedText(), edit?.action, edit?.params.get('section')]).toEqual([
      'Foo',
      'edit',
      '2',
    ])
    expect(parse('/w/i.php')).toBeNull()
    expect(parse('/w/i.php.bak?title=Foo')).toBeNull()
    expect(parse('/w/api.php?title=Foo')).toBeNull()
    expect(parse('/w/load.php?title=Foo')).toBeNull()
    expect(parse('/wiki/Foo/index.php')?.title?.getPrefixedText()).toBe('Foo/index.php')
  })

  it('matches links on the current host without changing their original URL', async () => {
    const ipe = await bootScript('/w/i.php', 'https://mobile.example')
    const url = 'https://mobile.example/w/i.php?title=Foo&diff=106&oldid=104#heading'
    expect(ipe.wikiTitle.parseWikiLink(url)?.url.href).toBe(url)
    expect(ipe.wikiTitle.parseWikiLink(url.replace('mobile.example', 'other.example'))).toBeNull()
  })

  it('recognizes source-mode section links while preserving VisualEditor and explicit actions', async () => {
    const ipe = await bootScript('/w/index.php')
    const parse = (action: string) =>
      ipe.wikiTitle.parseWikiLink(`/w/index.php?title=Foo&section=3&${action}`)
    const edit = parse('veaction=editsource')
    expect([edit?.action, edit?.params.get('section')]).toEqual(['edit', '3'])
    expect(parse('veaction=edit')?.action).toBe('view')
    expect(parse('action=history&veaction=editsource')?.action).toBe('history')
  })
})

describe('ctx.wikiTitle resolves ID links', () => {
  it('uses oldid ahead of a title parameter', async () => {
    const wiki = new MockWiki()
    const page = wiki.write('Actual title', 'text')
    const revid = page.revisions[0].revid
    const { ipe } = await bootEngine({ wiki })
    const url = ipe.getUrl('', { oldid: revid, title: 'Other' })
    expect((await ipe.wikiTitle.newTitleFromUrl(url))?.getPrefixedText()).toBe('Actual title')
    await ipe.stop()
  })

  it('returns null for missing IDs without falling back to the URL title', async () => {
    const wiki = new MockWiki()
    const { ipe } = await bootEngine({ wiki })
    expect(await ipe.wikiTitle.newTitleFromPageId(1000)).toBeNull()
    expect(await ipe.wikiTitle.newTitleFromRevision(1001)).toBeNull()
    const url = ipe.getUrl('', { oldid: 1001, title: 'Not the requested revision' })
    expect(await ipe.wikiTitle.newTitleFromUrl(url)).toBeNull()
    const lookups = wiki.requests.filter((params) => params.revids || params.pageids)
    expect(lookups).toHaveLength(3)
    expect(lookups.every(({ prop }) => prop === undefined)).toBe(true)
    await ipe.stop()
  })

  it('preserves API errors and rejects malformed ID lookup responses', async () => {
    const wiki = new MockWiki()
    const originalFetch = wiki.fetch
    wiki.fetch = async (input, init) => {
      const params = new URL(new Request(input, init).url).searchParams
      if (params.get('pageids') === '1000') {
        return Response.json({ errors: [{ code: 'readapidenied', text: 'Permission denied' }] })
      }
      if (params.get('pageids') === '1001') return Response.json({ query: {} })
      return originalFetch(input, init)
    }
    const { ipe } = await bootEngine({ wiki })
    await expect(ipe.wikiTitle.newTitleFromPageId(1000)).rejects.toMatchObject({
      code: 'readapidenied',
    })
    ipe.api.config.throwOnApiError = false
    await expect(ipe.wikiTitle.newTitleFromPageId(1000)).rejects.toMatchObject({
      code: 'readapidenied',
    })
    await expect(ipe.wikiTitle.newTitleFromPageId(1001)).rejects.toThrow(
      'Invalid title lookup response'
    )
    await ipe.stop()
  })

  it('coalesces requests without sharing mutable titles or keeping stale names', async () => {
    const wiki = new MockWiki()
    const page = wiki.write('Original', 'text')
    const { ipe } = await bootEngine({ wiki })
    const lookup = () => ipe.wikiTitle.newTitleFromPageId(page.pageid)
    const [first, second] = await Promise.all([lookup(), lookup()])
    expect(wiki.requests.filter((params) => params.pageids === String(page.pageid))).toHaveLength(1)
    first?.setTitle('Local change')
    expect(second?.getPrefixedText()).toBe('Original')

    wiki.pages.delete('Original')
    wiki.pages.set('Moved', page)
    expect((await lookup())?.getPrefixedText()).toBe('Moved')
    wiki.pages.delete('Moved')
    expect(await lookup()).toBeNull()
    await ipe.stop()
  })
})
