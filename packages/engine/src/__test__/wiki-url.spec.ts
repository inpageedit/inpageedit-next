import { describe, expect, it } from 'vitest'
import { makeURL } from '../utils/url.js'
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

  it('preserves query-style article and script parameters', async () => {
    const wiki = new MockWiki()
    wiki.siteInfo = {
      ...wiki.siteInfo,
      general: {
        ...wiki.siteInfo.general,
        articlepath: '/w/index.php?title=$1&mode=default&tag=original&lang=zh',
        script: '/w/index.php?tenant=example',
      },
    }
    const { ipe } = await bootEngine({ wiki })
    const params = { action: 'edit', tag: ['a', 'b'], mode: 'new' }
    const view = new URL(ipe.getUrl('Help:Foo bar'))
    expect(view.searchParams.get('title')).toBe('Help:Foo_bar')
    const edit = new URL(ipe.getUrl('Help:Foo bar', params))
    expect(edit.searchParams.get('title')).toBe('Help:Foo_bar')
    expect(edit.searchParams.get('mode')).toBe('new')
    expect(edit.searchParams.get('lang')).toBe('zh')
    expect(edit.searchParams.get('action')).toBe('edit')
    expect(edit.searchParams.getAll('tag')).toEqual(['a', 'b'])
    const script = new URL(ipe.getUrl(12, { action: 'edit' }))
    expect(script.searchParams.get('tenant')).toBe('example')
    expect(script.searchParams.get('curid')).toBe('12')
    const titleUrl = ipe.wikiTitle.newTitle('Help:Foo bar').getURL(
      new URLSearchParams([['tag', 'a'], ['tag', 'b']])
    )
    expect(titleUrl.searchParams.get('title')).toBe('Help:Foo_bar')
    expect(titleUrl.searchParams.getAll('tag')).toEqual(['a', 'b'])
    await ipe.stop()
  })

  it('replaces supplied keys without dropping repeated URL parameters', () => {
    const u = makeURL('https://example.org/?tag=old&keep=a&keep=b', {
      tag: ['first', 'second'],
      action: 'edit',
    })
    expect(u.searchParams.getAll('tag')).toEqual(['first', 'second'])
    expect(u.searchParams.getAll('keep')).toEqual(['a', 'b'])
    expect(u.searchParams.get('action')).toBe('edit')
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
