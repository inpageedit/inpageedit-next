import { describe, expect, it } from 'vitest'
import { bootEngine } from './utils/boot.js'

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
