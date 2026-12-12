import { describe, expect, it, vi } from 'vitest'
import { InPageEdit } from '../InPageEdit.js'
import { LoggerLevel } from '@inpageedit/logger'
import { QuickMoveAbortError, QuickMoveService } from '../plugins/quick-move/index.js'
import { QuickRedirectService } from '../plugins/quick-redirect/index.js'
import { QuickUsageService } from '../plugins/quick-usage/index.js'
import { MockWikiPageTools } from './utils/mockWikiPageTools.js'
import { MOCK_USER_INFO } from './utils/constants.js'

async function boot(wiki = new MockWikiPageTools()) {
  const ipe = new InPageEdit({
    api: { client: wiki.createClient() },
    bootstrap: { user: { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name } },
    logLevel: LoggerLevel.silent,
  })
  ipe.plugin(QuickMoveService)
  ipe.plugin(QuickRedirectService)
  ipe.plugin(QuickUsageService)
  await ipe.start()
  await ipe.ready
  return { ipe, wiki }
}

describe('quick-move（Node + mock wiki）', () => {
  it('移动页面，关闭的选项不发送，理由与移动讨论页默认取偏好', async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'content')
    const { ipe } = await boot(wiki)

    let titles:
      | { from: { getPrefixedText(): string }; to: { getPrefixedText(): string } }
      | undefined
    ipe.on('quick-move/moved', (_options, _result, t) => void (titles = t))
    const result = await ipe.quickMove.move({ from: ' Foo ', to: 'Bar', movesubpages: false })
    expect(titles?.from.getPrefixedText()).toBe('Foo')
    expect(titles?.to.getPrefixedText()).toBe('Bar')
    expect(result).toMatchObject({ from: 'Foo', to: 'Bar', redirectcreated: true })
    expect(wiki.pages.get('Bar')!.revisions[0].content).toBe('content')
    const sent = wiki.moves[0]
    expect(sent.movetalk).toBe('1')
    expect(sent.movesubpages).toBeUndefined()
    expect(sent.noredirect).toBeUndefined()
    expect(sent.reason).toBe('[IPE-NEXT] Quick move')
  })

  it('does not report a committed move as failed when a moved observer throws', async () => {
    const { ipe, wiki } = await boot()
    wiki.write('Foo', 'content')
    ipe.on('quick-move/moved', () => { throw new Error('observer failed') })
    await expect(ipe.quickMove.move({ from: 'Foo', to: 'Bar' }))
      .resolves.toMatchObject({ from: 'Foo', to: 'Bar' })
    expect(wiki.moves).toHaveLength(1)
    expect(wiki.pages.get('Bar')!.revisions[0].content).toBe('content')
  })

  it('来源与目标为同一标题（仅下划线/首字母大小写不同）时拒绝', async () => {
    const { ipe, wiki } = await boot()
    expect(() => ipe.quickMove.normalize({ from: 'foo_bar', to: 'Foo bar' })).toThrow()
    expect(() => ipe.quickMove.normalize({ from: 'Foo', to: '  ' })).toThrow()
    await expect(ipe.quickMove.move({ from: 'Foo', to: 'Foo' })).rejects.toThrow()
    expect(wiki.moves).toHaveLength(0)
  })

  it('checks the final move titles after before-submit changes them', async () => {
    const { ipe, wiki } = await boot()
    wiki.write('Foo', 'content')
    const stop = ipe.on('quick-move/before-submit', (options) => { options.to = ' foo ' })
    await expect(ipe.quickMove.move({ from: 'Foo', to: 'Bar' })).rejects.toThrow()
    expect(wiki.moves).toHaveLength(0)
    stop()
    ipe.on('quick-move/before-submit', (options) => { options.to = '  Bar  ' })
    await expect(ipe.quickMove.move({ from: 'Foo', to: 'Other' }))
      .resolves.toMatchObject({ from: 'Foo', to: 'Bar' })
  })

  it('before-submit 监听器可以中止移动', async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'x')
    const { ipe } = await boot(wiki)
    ipe.on('quick-move/before-submit', () => 'nope')
    const error = await ipe.quickMove.move({ from: 'Foo', to: 'Bar' }).catch((e) => e)
    expect(error).toBeInstanceOf(QuickMoveAbortError)
    expect(error.reason).toBe('nope')
    expect(wiki.moves).toHaveLength(0)
  })
})

describe('quick-redirect（Node + mock wiki）', () => {
  it('does not report a committed redirect as failed when a created observer throws', async () => {
    const { ipe, wiki } = await boot()
    ipe.on('quick-redirect/created', () => { throw new Error('observer failed') })
    await expect(ipe.quickRedirect.create({ from: 'Alias', to: 'Target' }))
      .resolves.toMatchObject({ result: 'Success' })
    expect(wiki.pages.get('Alias')!.revisions).toHaveLength(1)
  })

  it('checks the final redirect titles after before-submit changes them', async () => {
    const { ipe, wiki } = await boot()
    const stop = ipe.on('quick-redirect/before-submit', (options) => { options.to = ' alias ' })
    await expect(ipe.quickRedirect.create({ from: 'Alias', to: 'Bar' })).rejects.toThrow()
    expect(wiki.pages.has('Alias')).toBe(false)
    stop()
    ipe.on('quick-redirect/before-submit', (options) => { options.to = '  Bar  ' })
    await ipe.quickRedirect.create({ from: 'Alias', to: 'Other' })
    expect(wiki.pages.get('Alias')!.revisions[0].content).toBe('#REDIRECT [[:Bar]]')
  })

  it('创建重定向；来源已存在时默认不覆盖', async () => {
    const wiki = new MockWikiPageTools()
    const { ipe } = await boot(wiki)

    let titles:
      | { from: { getPrefixedText(): string }; to: { getNamespaceId(): number } }
      | undefined
    ipe.on('quick-redirect/created', (_options, _result, t) => void (titles = t))
    await ipe.quickRedirect.create({ from: 'Alias', to: 'Category:Foo' })
    expect(titles?.from.getPrefixedText()).toBe('Alias')
    expect(titles?.to.getNamespaceId()).toBe(14)
    const rev = wiki.pages.get('Alias')!.revisions.at(-1)!
    expect(rev.content).toBe('#REDIRECT [[:Category:Foo]]')
    expect(rev.summary).toBe('[IPE-NEXT] Quick redirect')

    await expect(ipe.quickRedirect.create({ from: 'Alias', to: 'Bar' })).rejects.toThrow()
    await ipe.quickRedirect.create({ from: 'Alias', to: 'Bar', overwrite: true, reason: 'r' })
    expect(wiki.pages.get('Alias')!.revisions.at(-1)!.content).toBe('#REDIRECT [[:Bar]]')
  })
})

describe('quick-usage（Node + mock wiki）', () => {
  it('跟随 continue 取完整列表；页面不存在时为空', async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'x')
    wiki.usage.set('Foo', { templates: ['T:A', 'T:B', 'T:C'], images: ['File:X.png'] })
    const { ipe } = await boot(wiki)

    const templates = await ipe.quickUsage.templates({ title: 'Foo' })
    expect(templates.map((t) => t.title)).toEqual(['T:A', 'T:B', 'T:C'])
    const images = await ipe.quickUsage.images({ title: 'Foo' })
    expect(images.map((t) => t.title)).toEqual(['File:X.png'])
    expect(await ipe.quickUsage.templates({ title: 'Missing' })).toEqual([])
  })

  it('files lists each file once with its current version, missing only without imageinfo', async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'x')
    for (const name of ['A', 'B', 'D', 'E']) wiki.write(`File:${name}.png`, name)
    const images = ['File:E.png', 'File:C.png', 'File:D.png', 'File:B.png', 'File:A.png']
    wiki.usage.set('Foo', { templates: [], images })
    const { ipe } = await boot(wiki)

    // One batch of five, its imageinfo two at a time: every response lists all five
    const files = await ipe.quickUsage.files({ title: 'Foo' })
    expect(files.map((f) => [f.filename, f.missing])).toEqual([
      ['A.png', false],
      ['B.png', false],
      ['C.png', true],
      ['D.png', false],
      ['E.png', false],
    ])
    expect(files[0].fileUrl).toBe('https://example.com/images/A.png')
    expect(files[2].fileUrl).toBeUndefined()
  })

  it("filesPage pages with a cursor and stops at a lone file's older versions", async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'x')
    for (const name of ['A', 'B', 'C']) wiki.write(`File:${name}.png`, name)
    wiki.usage.set('Foo', { templates: [], images: ['File:A.png', 'File:B.png', 'File:C.png'] })
    const { ipe } = await boot(wiki)

    const first = await ipe.quickUsage.filesPage({ title: 'Foo' }, undefined, 2)
    expect(first.files.map((f) => f.filename)).toEqual(['A.png', 'B.png'])
    expect(first.cursor).toBeDefined()
    // The last page holds one file: MediaWiki answers with iistart, which is not followed
    const last = await ipe.quickUsage.filesPage({ title: 'Foo' }, first.cursor, 2)
    expect(last.files.map((f) => [f.filename, f.missing])).toEqual([['C.png', false]])
    expect(last.cursor).toBeUndefined()
  })

  it('quick-usage/load lets a listener replace, wrap or abort the request', async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'x')
    wiki.usage.set('Foo', { templates: ['T:A', 'T:B'], images: ['File:X.png'] })
    const { ipe } = await boot(wiki)

    // Replace: an old revision's templates come from the listener, nothing is requested
    ipe.on('quick-usage/load', (payload) => {
      if (payload.kind === 'templates' && payload.target.revision) {
        payload.load = async () => [{ ns: 10, title: 'T:Old' }]
      }
    })
    // Wrap: the official result, filtered
    ipe.on('quick-usage/load', (payload) => {
      if (payload.kind !== 'templates' || payload.target.revision) return
      const original = payload.load
      payload.load = async () => (await original()).filter((t) => t.title !== 'T:B')
    })
    ipe.on('quick-usage/load', (payload) =>
      payload.kind === 'images' ? 'No images here' : undefined
    )

    const get = vi.spyOn(ipe.api, 'get')
    expect(await ipe.quickUsage.templates({ title: 'Foo', revision: 1 })).toEqual([
      { ns: 10, title: 'T:Old' },
    ])
    expect(get).not.toHaveBeenCalled()
    expect((await ipe.quickUsage.templates({ title: 'Foo' })).map((t) => t.title)).toEqual(['T:A'])
    await expect(ipe.quickUsage.images({ title: 'Foo' })).rejects.toThrow('No images here')

    // A revision passed along for listeners costs no lookup when the title is known
    get.mockClear()
    await ipe.quickUsage.backlinks({ title: 'Foo', revision: 1 })
    expect(get.mock.calls.some(([params]) => 'revids' in params)).toBe(false)
  })

  it('backlinks merges links and transclusions by page, with redirects and more', async () => {
    const wiki = new MockWikiPageTools()
    wiki.backlinks.set('Foo', [
      { title: 'A' },
      { title: 'Old Foo', redirlinks: ['B'] },
      { title: 'D' },
    ])
    wiki.embeddedin.set('Foo', ['A', 'E'])
    const { ipe } = await boot(wiki)

    const { links, more } = await ipe.quickUsage.backlinks({ title: 'Foo' }, 2)
    expect(links).toEqual([
      { ns: 0, title: 'A', link: true, transclusion: true, redirect: false, redirectLinks: [] },
      {
        ns: 0,
        title: 'Old Foo',
        link: true,
        transclusion: false,
        redirect: true,
        redirectLinks: [{ ns: 0, title: 'B' }],
      },
      { ns: 0, title: 'E', link: false, transclusion: true, redirect: false, redirectLinks: [] },
    ])
    expect(more).toBe(true)
    expect((await ipe.quickUsage.backlinks({ title: 'Foo' })).more).toBe(false)
  })
})
