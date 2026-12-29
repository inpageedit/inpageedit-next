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
    // Whitespace the user typed at either end stays; the gap of an empty variable does not
    await ipe.preferences.set('quickEdit', 'summary', ' [IPE-NEXT] ')
    expect(ipe.quickEdit.renderSummary(full)).toBe(' [IPE-NEXT] ')
    await ipe.preferences.set('quickEdit', 'summary', '{section.autocomment} [IPE-NEXT] ')
    expect(ipe.quickEdit.renderSummary(full)).toBe('[IPE-NEXT] ')
    const explicit = await ipe.quickEdit.load({ title: 'Foo', section: 0, summary: 'Explicit' })
    expect(explicit.defaults.summary).toBe('Explicit')
    await ipe.stop()
  })

  it('reports a save as saved even when a submitted listener throws', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    ipe.on('quick-edit/submitted', () => {
      throw new Error('listener bug')
    })
    const session = await ipe.quickEdit.load({ title: 'Foo' })

    const result = await ipe.quickEdit.submit(session, { ...session.defaults, text: 'saved' })
    expect(result.result).toBe('Success')
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('saved')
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

  it('saves an old revision over the latest one without a conflict', async () => {
    const wiki = new MockWiki()
    const oldRev = wiki.write('Foo', 'v1').revisions[0].revid
    wiki.write('Foo', 'v2')
    const { ipe } = await boot(wiki)

    const session = await ipe.quickEdit.load({ revision: oldRev })
    await ipe.quickEdit.submit(session, { ...session.defaults, text: 'v1 again' })
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('v1 again')
  })

  it('still reports a conflict when someone saves after an old revision was opened', async () => {
    const wiki = new MockWiki()
    const oldRev = wiki.write('Foo', 'v1').revisions[0].revid
    wiki.write('Foo', 'v2')
    const { ipe } = await boot(wiki)

    const session = await ipe.quickEdit.load({ revision: oldRev })
    wiki.write('Foo', 'someone else')
    const conflict = await ipe.quickEdit
      .submit(session, { ...session.defaults, text: 'v1 again' })
      .catch((e) => e)
    expect(conflict).toBeInstanceOf(QuickEditConflictError)
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('someone else')
    expect(session.revision?.isOld).toBe(false)
  })

  it('页面在加载后被删除时报告 pagedeleted 冲突', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'base')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    wiki.delete('Foo')
    const error = await ipe.quickEdit
      .submit(session, { ...session.defaults, text: 'x' })
      .catch((e) => e)
    expect(error).toBeInstanceOf(QuickEditConflictError)
    expect(error.cause.code).toBe('pagedeleted')
    expect(session.page.isNew).toBe(true)
  })

  it('他人在编辑期间创建同名页面时报告 articleexists，再次提交成为普通编辑', async () => {
    const wiki = new MockWiki()
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo' })
    expect(session.page.isNew).toBe(true)
    wiki.write('Foo', 'someone else')

    const submission = { ...session.defaults, text: 'mine' }
    const error = await ipe.quickEdit.submit(session, submission).catch((e) => e)
    expect(error).toBeInstanceOf(QuickEditConflictError)
    expect(error.cause.code).toBe('articleexists')
    expect(session.page.isNew).toBe(false)
    expect(session.originalText).toBe('someone else')

    await ipe.quickEdit.submit(session, submission)
    expect(wiki.requests.at(-1)!.createonly).toBeUndefined()
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe('mine')
  })

  it('does not submit the old section number again after an inserted section causes a conflict', async () => {
    const wiki = new MockWiki()
    wiki.write('Foo', 'lead\n== A ==\na\n== B ==\nb\n')
    const { ipe } = await boot(wiki)
    const session = await ipe.quickEdit.load({ title: 'Foo', section: 2 })
    const newer = 'lead\n== A ==\na\n== X ==\nx\n== B ==\nb\n'
    wiki.write('Foo', newer)

    const submission = { ...session.defaults, text: '== B ==\nb edited\n' }
    const first = await ipe.quickEdit.submit(session, submission).catch((e) => e)
    const second = await ipe.quickEdit.submit(session, submission).catch((e) => e)
    expect(wiki.pages.get('Foo')!.revisions.at(-1)!.content).toBe(newer)
    expect(wiki.requests.filter(({ action }) => action === 'edit')).toHaveLength(1)
    expect(first).toBeInstanceOf(QuickEditConflictError)
    expect(first.cause.code).toBe('editconflict')
    expect(first.requiresReopen).toBe(true)
    expect(second).toBe(first)
    const requestCount = wiki.requests.length
    await expect(ipe.quickEdit.refresh(session)).rejects.toBe(first)
    expect(wiki.requests).toHaveLength(requestCount)
    expect(session.section?.heading).toBe('B')
    expect(session.originalText).toBe('== B ==\nb\n')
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
