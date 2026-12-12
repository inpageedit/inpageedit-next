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

  it('来源与目标为同一标题（仅下划线/首字母大小写不同）时拒绝', async () => {
    const { ipe, wiki } = await boot()
    expect(() => ipe.quickMove.normalize({ from: 'foo_bar', to: 'Foo bar' })).toThrow()
    expect(() => ipe.quickMove.normalize({ from: 'Foo', to: '  ' })).toThrow()
    await expect(ipe.quickMove.move({ from: 'Foo', to: 'Foo' })).rejects.toThrow()
    expect(wiki.moves).toHaveLength(0)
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

  it('only fetches the generator again when a trailing file echoes the current cursor', async () => {
    const { ipe, wiki } = await boot()
    wiki.thumbLimit = 50
    const images = Array.from({ length: 51 }, (_, i) => `File:Image-${String(i + 1).padStart(2, '0')}.png`)
    for (const title of images) wiki.write(title, 'file')
    wiki.usage.set('Foo', { templates: [], images })
    const spy = vi.spyOn(ipe.api, 'get')

    const first = await ipe.quickUsage.filesPage({ title: 'Foo' })
    expect(first.files.map((file) => file.title)).toEqual(images.slice(0, 50))
    expect(first.cursor).toBeDefined()
    expect(spy.mock.calls).toHaveLength(1)

    const last = await ipe.quickUsage.filesPage({ title: 'Foo' }, first.cursor)
    expect(last.files.map((file) => file.title)).toEqual(images.slice(50))
    expect(last.cursor).toBeUndefined()
    expect(spy.mock.calls).toHaveLength(3)
    expect(spy.mock.calls[1][0]).toMatchObject({ gimcontinue: first.cursor, prop: 'imageinfo' })
    expect(spy.mock.calls[2][0]).toMatchObject({ gimcontinue: first.cursor, generator: 'images' })
    expect(spy.mock.calls[2][0]).not.toHaveProperty('prop')
    expect(spy.mock.calls.some(([params]) => 'iistart' in params)).toBe(false)
  })

  it('does not refetch the generator for an initial lone file with history', async () => {
    const { ipe, wiki } = await boot()
    wiki.write('File:Solo.png', 'file')
    wiki.usage.set('Foo', { templates: [], images: ['File:Solo.png'] })
    const spy = vi.spyOn(ipe.api, 'get')
    const page = await ipe.quickUsage.filesPage({ title: 'Foo' })
    expect(page.files.map((file) => file.title)).toEqual(['File:Solo.png'])
    expect(page.cursor).toBeUndefined()
    expect(spy.mock.calls).toHaveLength(1)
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
