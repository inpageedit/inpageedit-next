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
  const ctx = await ipe.withInject(['quickMove', 'quickRedirect', 'quickUsage'])
  return { ipe: ctx, wiki }
}

describe('quick-move（Node + mock wiki）', () => {
  it('移动页面，未勾选的选项不发送，理由默认取偏好', async () => {
    const wiki = new MockWikiPageTools()
    wiki.write('Foo', 'content')
    const { ipe } = await boot(wiki)

    const result = await ipe.quickMove.move({ from: ' Foo ', to: 'Bar', movetalk: true })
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

    await ipe.quickRedirect.create({ from: 'Alias', to: 'Category:Foo' })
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
})
