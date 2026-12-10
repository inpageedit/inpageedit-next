import { describe, expect, it } from 'vitest'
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

  it('files follows continue, sorts by title and marks files without imageinfo missing', async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'x')
    wiki.write('File:B.png', 'b')
    wiki.write('File:A.png', 'a')
    wiki.usage.set('Foo', { templates: [], images: ['File:C.png', 'File:B.png', 'File:A.png'] })
    const { ipe } = await boot(wiki)

    const files = await ipe.quickUsage.files({ title: 'Foo' })
    expect(files.map((f) => [f.filename, f.missing])).toEqual([
      ['A.png', false],
      ['B.png', false],
      ['C.png', true],
    ])
    expect(files[0].fileUrl).toBe('https://example.com/images/A.png')
    expect(files[2].fileUrl).toBeUndefined()
  })

  function mockGallery(...batches: object[]) {
    const wiki = new MockWikiPageTools()
    const params: URLSearchParams[] = []
    const fetch = wiki.fetch
    wiki.fetch = async (input, init) => {
      const request = new Request(input, init)
      const query = new URL(request.url).searchParams
      if (query.get('generator') !== 'images') return fetch(request)
      expect(request.method).toBe('GET')
      const batch = batches[params.length]
      if (!batch) throw new Error('Unexpected gallery continuation')
      params.push(query)
      return Response.json(batch)
    }
    return { wiki, params }
  }

  it('merges repeated generator titles and waits for properties before marking files missing', async () => {
    const { wiki, params } = mockGallery(
      {
        continue: { continue: 'iicontinue||', iicontinue: 'B.png|' },
        query: {
          pages: [
            { title: 'File:A.png', imageinfo: [{ url: '/current-a', thumburl: '/thumb-a' }] },
            { title: 'File:B.png' },
            { title: 'File:Missing.png', missing: true },
          ],
        },
      },
      {
        continue: { continue: 'gimcontinue||', gimcontinue: 'C.png' },
        query: {
          pages: [
            { title: 'File:A.png', imageinfo: [{ url: '/old-a' }] },
            { title: 'File:B.png', imageinfo: [{ url: '/current-b' }] },
            { title: 'File:Missing.png', missing: true },
          ],
        },
      },
      {
        query: {
          pages: [
            { title: 'File:A.png' },
            { title: 'File:C.png', missing: true, imageinfo: [{ url: '/shared-c' }] },
          ],
        },
      }
    )
    const { ipe } = await boot(wiki)
    const files = await ipe.quickUsage.files({ title: 'Foo' })
    expect(files.map(({ title, missing, fileUrl }) => [title, missing, fileUrl])).toEqual([
      ['File:A.png', false, '/current-a'],
      ['File:B.png', false, '/current-b'],
      ['File:C.png', false, '/shared-c'],
      ['File:Missing.png', true, undefined],
    ])
    expect(files[0].thumbUrl).toBe('/thumb-a')
    expect(params[0].get('iilimit')).toBe('1')
    expect(params[1].get('iicontinue')).toBe('B.png|')
    expect(params[2].get('gimcontinue')).toBe('C.png')
  })

  it('does not fetch single-file upload history after obtaining the current version', async () => {
    const { wiki, params } = mockGallery({
      continue: { continue: 'iistart||', iistart: '2020-01-01T00:00:00Z' },
      query: { pages: [{ title: 'File:A.png', imageinfo: [{ url: '/current-a' }] }] },
    })
    const { ipe } = await boot(wiki)
    const files = await ipe.quickUsage.files({ title: 'Foo' })
    expect(files.map((file) => file.fileUrl)).toEqual(['/current-a'])
    expect(params).toHaveLength(1)
  })

  it('follows iistart when current metadata has not arrived', async () => {
    const start = '2020-01-01T00:00:00Z'
    const { wiki, params } = mockGallery(
      {
        continue: { continue: 'iistart||', iistart: start },
        query: { pages: [{ title: 'File:A.png' }] },
      },
      { query: { pages: [{ title: 'File:A.png', imageinfo: [{ url: '/current-a' }] }] } }
    )
    const { ipe } = await boot(wiki)
    const files = await ipe.quickUsage.files({ title: 'Foo' })
    expect(files.map((file) => file.fileUrl)).toEqual(['/current-a'])
    expect(params).toHaveLength(2)
    expect(params[1].get('iistart')).toBe(start)
  })

  it('keeps current metadata through history continuation before the next generator batch', async () => {
    const start = '2020-01-01T00:00:00Z'
    const { wiki, params } = mockGallery(
      {
        continue: { continue: 'iistart||gimcontinue', iistart: start, gimcontinue: 'B.png' },
        query: { pages: [{ title: 'File:A.png', imageinfo: [{ url: '/current-a' }] }] },
      },
      {
        continue: { continue: 'gimcontinue||', gimcontinue: 'B.png' },
        query: { pages: [{ title: 'File:A.png', imageinfo: [{ url: '/old-a' }] }] },
      },
      { query: { pages: [{ title: 'File:B.png', imageinfo: [{ url: '/current-b' }] }] } }
    )
    const { ipe } = await boot(wiki)
    const files = await ipe.quickUsage.files({ title: 'Foo' })
    expect(files.map((file) => file.fileUrl)).toEqual(['/current-a', '/current-b'])
    expect(params).toHaveLength(3)
    expect(params[1].get('iistart')).toBe(start)
    expect(params[1].get('gimcontinue')).toBe('B.png')
    expect(params[2].get('iistart')).toBeNull()
    expect(params[2].get('gimcontinue')).toBe('B.png')
  })

  it('posts capped Unicode file-name batches and their continuation without an edit token', async () => {
    const wiki = new MockWikiPageTools()
    const fetch = wiki.fetch
    const names = Array.from(
      { length: 51 },
      (_, i) => `${String(i).padStart(2, '0')}-${'圖像'.repeat(22)}.png`
    )
    const next = { continue: 'iicontinue||', iicontinue: `${names[49]}|` }
    const batches: string[][] = []
    wiki.fetch = async (input, init) => {
      const request = new Request(input, init)
      if (request.method !== 'POST') return fetch(request)
      const body = request.clone()
      const params = body.headers.get('content-type')?.includes('multipart/form-data')
        ? await body.formData()
        : new URLSearchParams(await body.text())
      if (params.get('prop') !== 'imageinfo') return fetch(request)

      const url = new URL(request.url)
      expect(url.searchParams.has('titles')).toBe(false)
      expect(url.searchParams.has('token')).toBe(false)
      expect(params.get('action')).toBe('query')
      expect(params.has('token')).toBe(false)
      const titles = String(params.get('titles')).split('|')
      batches.push(titles)
      const page = (title: string) => ({
        title: title.replace('File:', '文件:'),
        imageinfo: [{ url: '/current' }],
      })
      if (batches.length === 1) {
        expect(encodeURIComponent(String(params.get('titles'))).length).toBeGreaterThan(8000)
        return Response.json({ query: { pages: titles.slice(0, -1).map(page) }, continue: next })
      }
      if (batches.length === 2) {
        expect(params.get('continue')).toBe(next.continue)
        expect(params.get('iicontinue')).toBe(next.iicontinue)
        return Response.json({ query: { pages: titles.slice(-1).map(page) } })
      }
      expect(params.has('iicontinue')).toBe(false)
      return Response.json({ query: { pages: titles.map(page) } })
    }
    const { ipe } = await boot(wiki)
    expect(await ipe.quickUsage.filesByName([])).toEqual([])
    expect(batches).toHaveLength(0)
    const files = await ipe.quickUsage.filesByName([...names, names[0]])
    expect(batches).toEqual([
      names.slice(0, 50).map((name) => `File:${name}`),
      names.slice(0, 50).map((name) => `File:${name}`),
      [`File:${names[50]}`],
    ])
    expect(files).toHaveLength(51)
    expect(files[0]).toMatchObject({
      title: `文件:${names[0]}`,
      fileUrl: '/current',
      missing: false,
    })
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
