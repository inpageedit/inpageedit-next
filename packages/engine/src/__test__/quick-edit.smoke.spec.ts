import { describe, expect, it } from 'vitest'
import { InPageEdit } from '../InPageEdit.js'
import { LoggerLevel } from '@inpageedit/logger'
import { QuickEditConflictError, QuickEditService } from '../plugins/quick-edit/index.js'
import { MockWiki } from './utils/mockWiki.js'
import { MOCK_USER_INFO } from './utils/constants.js'

async function boot(wiki = new MockWiki()) {
  const ipe = new InPageEdit({
    api: { client: wiki.createClient() },
    bootstrap: { user: { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name } },
    logLevel: LoggerLevel.silent,
  })
  ipe.plugin(QuickEditService)
  await ipe.start()
  await ipe.ready
  return { ipe, wiki }
}

describe('quick-edit 全流程（Node + mock wiki）', () => {
  it('加载、渲染默认摘要、提交', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'lead\n== 历史 ==\nold\n')
    const { ipe } = await boot(wiki)

    const session = await ipe.quickEdit.load({ title: 'Foo', section: 1 })
    expect(session.originalText).toBe('== 历史 ==\nold\n')
    expect(session.defaults.summary).toBe('/* 历史 */ [IPE-NEXT] Quick edit')

    await ipe.quickEdit.submit(session, {
      ...session.defaults,
      text: '== 历史 ==\nnew\n',
    })
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('lead\n== 历史 ==\nnew\n')
  })

  it('uses an empty section marker only when editing the lead', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'lead\n== History ==\nbody\n')
    const { ipe } = await boot(wiki)

    const lead = await ipe.quickEdit.load({ title: 'Foo', section: 0 })
    expect(lead.originalText).toBe('lead\n')
    expect(lead.defaults.summary).toBe('/* */ [IPE-NEXT] Quick edit')

    const full = await ipe.quickEdit.load({ title: 'Foo' })
    expect(full.defaults.summary).toBe('[IPE-NEXT] Quick edit')
    const next = await ipe.quickEdit.load({ title: 'Foo', section: 'new' })
    expect(next.defaults.summary).toBe('[IPE-NEXT] Quick edit')

    await ipe.preferences.set('quickEdit', 'summary', 'Custom {section.autocomment}')
    expect(ipe.quickEdit.renderSummary(lead)).toBe('Custom /* */')
    const explicit = await ipe.quickEdit.load({ title: 'Foo', section: 0, summary: 'Explicit' })
    expect(explicit.defaults.summary).toBe('Explicit')
    await ipe.stop()
  })

  it('保存成功的会话不能再次提交，refresh 后可以继续', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })

    await ipe.quickEdit.submit(session, { ...session.defaults, text: 'one' })
    await expect(
      ipe.quickEdit.submit(session, { ...session.defaults, text: 'two' })
    ).rejects.toThrow(/already saved/)
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('one')

    await ipe.quickEdit.refresh(session)
    await ipe.quickEdit.submit(session, { ...session.defaults, text: 'two' })
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('two')
  })

  it('摘要模板可以使用 user.name 和 site.name', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'x')
    const { ipe } = await boot(wiki)
    await ipe.preferences.set('quickEdit', 'summary', '{user.name} @ {site.name}')
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    expect(session.defaults.summary).toBe(`${MOCK_USER_INFO.name} @ Example Wiki`)
  })

  it('编辑历史版本时使用 summaryOldRevision', async () => {
    const wiki = new MockWiki()
    const page = wiki.write('Foo', 'v1')
    const oldRev = page.revisions[0].revid
    wiki.write('Foo', 'v2')
    const { ipe } = await boot(wiki)

    const session = await ipe.quickEdit.load({ revision: oldRev })
    expect(session.revision?.isOld).toBe(true)
    expect(session.defaults.summary).toBe(
      `[IPE-NEXT] Quick edit (From [[Special:Permalink/${oldRev}|#${oldRev}]])`
    )
  })

  it('does not open a blank editor or fall back when a requested revision is unavailable', async () => {
    const wiki = new MockWiki()
    const page = wiki.write('Foo', 'hidden text')
    const oldRev = page.revisions[0].revid
    wiki.write('Foo', 'public latest')
    const fetch = wiki.fetch
    wiki.fetch = (input, init) => {
      const request = new Request(input, init)
      const revid = new URL(request.url).searchParams.get('revids')
      if (revid === String(oldRev)) {
        return Promise.resolve(
          Response.json({
            query: {
              pages: [
                {
                  title: 'Foo',
                  pageid: page.pageid,
                  revisions: [{ revid: oldRev, slots: { main: { texthidden: true } } }],
                },
              ],
            },
          })
        )
      }
      return fetch(request)
    }
    const { ipe } = await boot(wiki)
    await expect(ipe.quickEdit.load({ title: 'Foo', revision: oldRev })).rejects.toThrow(
      ipe.$('quickEdit.error.revisionUnavailable')
    )
    await expect(ipe.quickEdit.load({ title: 'Foo', revision: 9999 })).rejects.toThrow()
    const emptyRev = wiki.write('Empty', '').revisions[0].revid
    expect((await ipe.quickEdit.load({ revision: emptyRev })).originalText).toBe('')
    await ipe.stop()
  })

  it('他人抢先保存时报告冲突、原地刷新，再次提交覆盖最新版本', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)

    const session = await ipe.quickEdit.load({ title: 'Foo' })
    const wikiPage = session.wikiPage
    wiki.write('Foo', 'someone else')

    const submission = { ...session.defaults, text: 'mine' }
    const conflict = await ipe.quickEdit.submit(session, submission).catch((e) => e)
    expect(conflict).toBeInstanceOf(QuickEditConflictError)
    // Refreshed in place: holders of the same instance see the latest version
    expect(session.wikiPage).toBe(wikiPage)
    expect(session.originalText).toBe('someone else')

    await ipe.quickEdit.submit(session, submission)
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('mine')
  })

  it('已有页面被删除后不会改为创建页面', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    wiki.delete('Foo')
    const start = wiki.requests.length
    const error = await ipe.quickEdit
      .submit(session, { ...session.defaults, text: 'x' })
      .catch((e) => e)
    expect(error).toBeInstanceOf(QuickEditConflictError)
    expect(error.cause.code).toBe('nosuchpageid')
    expect(error.refreshError.message).toBe(ipe.$('quickEdit.error.targetChanged'))
    expect(wiki.requests.slice(start).some((entry) => entry.prop?.includes('revisions'))).toBe(false)
    expect(session.page.isNew).toBe(false)
    await expect(ipe.quickEdit.refresh(session)).rejects.toThrow(ipe.$('quickEdit.error.targetChanged'))
    await expect(ipe.quickEdit.submit(session, { ...session.defaults, text: 'mine' })).rejects.toThrow(
      ipe.$('quickEdit.error.refreshRequired')
    )
  })

  it('他人在编辑期间创建同名页面时报告 articleexists，不会把草稿改为覆盖新页面', async () => {
    const wiki = new MockWiki()
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    expect(session.page.isNew).toBe(true)
    wiki.write('Foo', 'someone else')
    const start = wiki.requests.length

    const submission = { ...session.defaults, text: 'mine' }
    const error = await ipe.quickEdit.submit(session, submission).catch((e) => e)
    expect(error).toBeInstanceOf(QuickEditConflictError)
    expect(error.cause.code).toBe('articleexists')
    expect(error.refreshError.message).toBe(ipe.$('quickEdit.error.targetChanged'))
    expect(wiki.requests.slice(start).some((entry) => entry.prop?.includes('revisions'))).toBe(false)
    expect(session.page.isNew).toBe(true)
    expect(session.originalText).toBe('')

    await expect(ipe.quickEdit.submit(session, submission)).rejects.toThrow(
      ipe.$('quickEdit.error.refreshRequired')
    )
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('someone else')
  })

  it('段落冲突后不会使用旧段落编号重新提交草稿', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'lead\n== A ==\na\n== B ==\nb\n')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo', section: 2 })
    wiki.write('Foo', 'lead\n== New ==\nn\n== A ==\na\n== B ==\nb\n')

    const submission = { ...session.defaults, text: '== B ==\nmine\n' }
    const error = await ipe.quickEdit.submit(session, submission).catch((e) => e)
    expect(error).toBeInstanceOf(QuickEditConflictError)
    expect(error.cause.code).toBe('editconflict')
    expect(error.refreshError.message).toBe(ipe.$('quickEdit.error.sectionChanged'))
    expect(session.originalText).toBe('== B ==\nb\n')
    expect(session.section?.heading).toBe('B')
    await expect(ipe.quickEdit.submit(session, submission)).rejects.toThrow(
      ipe.$('quickEdit.error.refreshRequired')
    )
  })

  it('preserves a deleted-section error from MediaWiki without trying the old section number', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'lead\n== A ==\na\n== B ==\nb\n')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo', section: 2 })
    wiki.write('Foo', 'lead\n== A ==\na\n')
    const start = wiki.requests.length
    ipe.on('quick-edit/conflict', () => { throw new Error('listener failure') })
    const error = await ipe.quickEdit
      .submit(session, { ...session.defaults, text: '== B ==\nmine\n' })
      .catch((e) => e)
    expect(error).toBeInstanceOf(QuickEditConflictError)
    expect(error.cause.code).toBe('nosuchsection')
    expect(error.refreshError.message).toBe(ipe.$('quickEdit.error.sectionChanged'))
    expect(wiki.requests.slice(start).some((entry) => entry.prop?.includes('revisions'))).toBe(false)
    expect(session.originalText).toBe('== B ==\nb\n')
  })

  it('rejects overlapping submit and refresh before a write can start', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    const request = { ...session.defaults, text: 'mine' }
    const { promise, resolve } = Promise.withResolvers<void>()
    ipe.on('quick-edit/before-submit', () => promise)
    const first = ipe.quickEdit.submit(session, request)
    await expect(ipe.quickEdit.submit(session, request)).rejects.toThrow(ipe.$('quickEdit.error.busy'))
    await expect(ipe.quickEdit.refresh(session)).rejects.toThrow(ipe.$('quickEdit.error.busy'))
    resolve()
    await first
    expect(wiki.requests.filter((entry) => entry.action === 'edit')).toHaveLength(1)
  })

  it('checks the original login even when local user metadata is stale', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    const user = ipe.wiki.userInfo
    wiki.userinfo = { ...wiki.userinfo, id: user.id + 100, name: 'Other' }
    await expect(ipe.quickEdit.submit(session, { ...session.defaults, text: 'mine' })).rejects.toMatchObject({
      code: 'assertnameduserfailed',
    })
    expect(wiki.requests.at(-1)!.assertuser).toBe(user.name)
    expect(wiki.pages.get('Foo')!.revisions).toHaveLength(1)
    ipe.emit('wiki/user-changed', { previous: user, current: wiki.userinfo })
    await expect(ipe.quickEdit.submit(session, { ...session.defaults, text: 'mine' })).rejects.toThrow(
      ipe.$('quickEdit.error.identityChanged')
    )
    expect(wiki.requests.filter((entry) => entry.action === 'edit')).toHaveLength(1)
  })

  it('a moved page never retargets to the replacement at its old title', async () => {
    const wiki = new MockWiki()
    const original = wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    wiki.pages.delete('Foo')
    wiki.pages.set('Bar', original)
    const replacement = wiki.write('Foo', 'replacement')
    await expect(ipe.quickEdit.refresh(session)).rejects.toThrow(ipe.$('quickEdit.error.targetChanged'))
    expect(session.wikiPage.pageid).toBe(original.pageid)
    await expect(ipe.quickEdit.submit(session, { ...session.defaults, text: 'mine' })).rejects.toThrow(
      ipe.$('quickEdit.error.refreshRequired')
    )
    expect(replacement.revisions).toHaveLength(1)
  })

  it('does not turn missing content into empty text when loading or refreshing existing pages', async () => {
    const wiki = new MockWiki()
    const page = wiki.write('Foo', 'base')
    let hiddenRevision: number | undefined
    const fetch = wiki.fetch
    wiki.fetch = (input, init) => {
      const request = new Request(input, init)
      const params = new URL(request.url).searchParams
      if (hiddenRevision && (params.get('titles') === 'Foo' || params.get('pageids') === String(page.pageid))) {
        return Promise.resolve(Response.json({ query: { pages: [{
          title: 'Foo', pageid: page.pageid, lastrevid: hiddenRevision,
          revisions: [{ revid: hiddenRevision, slots: { main: { texthidden: true } } }],
        }] } }))
      }
      return fetch(request)
    }
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    hiddenRevision = wiki.write('Foo', 'hidden').revisions.at(-1)!.revid
    const unavailable = ipe.$('quickEdit.error.revisionUnavailable')
    await expect(ipe.quickEdit.load({ title: 'Foo' })).rejects.toThrow(unavailable)
    const error = await ipe.quickEdit.submit(session, { ...session.defaults, text: 'mine' }).catch((e) => e)
    expect(error).toBeInstanceOf(QuickEditConflictError)
    expect(error.cause.code).toBe('editconflict')
    expect(error.refreshError.message).toBe(unavailable)
    expect(session.originalText).toBe('base')
    const edit = wiki.requests.find((entry) => entry.action === 'edit')!
    expect(edit.baserevid).toBe(session.revision?.id.toString())
    expect(edit.basetimestamp).toBeUndefined()
  })

  it('before-submit 监听器可以修改提交内容或中止', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })

    const off = ipe.on('quick-edit/before-submit', (_s, submission) => {
      submission.summary += ' #tag'
    })
    await ipe.quickEdit.submit(session, { ...session.defaults, text: 'a' })
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.summary).toBe('[IPE-NEXT] Quick edit #tag')
    off()

    ipe.on('quick-edit/before-submit', () => 'blocked')
    const next = await ipe.quickEdit.load({ title: 'Foo' })
    await expect(ipe.quickEdit.submit(next, { ...next.defaults, text: 'b' })).rejects.toThrow(
      'blocked'
    )
  })
})
