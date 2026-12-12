import { Service } from '@cordisjs/core'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { Schema } from '../../schema.js'
import type { InPageEdit } from '../../InPageEdit.js'
import type { WikiUserInfo } from '../../types/WikiMetadata.js'
import type { IWikiPage } from '../../models/WikiPage/index.js'
import { WatchlistAction } from '../../models/WikiPage/types/WatchlistAction.js'
import type { WikiPageActionEditResult } from '../../models/WikiPage/types/WikiPageActionEdit.js'
import { renderTemplate } from '../../template/index.js'
import { extractSectionHeading, sectionAutocomment } from '../../utils/wikitext.js'
import en from './locales/en.json'

export interface QuickEditTarget {
  title?: string
  pageId?: number
  revision?: number
  /**
   * - `undefined`: the whole page
   * - a number: that section (`0` is the lead)
   * - `"new"`: a new section
   */
  section?: number | 'new'
}

/**
 * One editing flow, from loading to saving. The same object travels through every
 * quick-edit event; its plain-data parts are also the variables of summary templates.
 */
export interface QuickEditSession {
  readonly id: number
  target: QuickEditTarget
  wikiPage: IWikiPage
  /** Text the editor starts from (section text for section edits, empty for a new section) */
  originalText: string
  page: { title: string; isNew: boolean }
  /** Present when a numbered section is edited */
  section?: { number: number; heading?: string; autocomment: string }
  /** Present when the page exists */
  revision?: { id: number; isOld: boolean; permalink: string }
  /** Initial form values, from preferences unless the caller overrides them */
  defaults: { summary: string; minor: boolean; watchlist: WatchlistAction }
}

export interface QuickEditSubmission {
  text: string
  summary: string
  minor: boolean
  watchlist: WatchlistAction
}

export type QuickEditLoadOptions = QuickEditTarget & {
  summary?: string
  minor?: boolean
}

export class QuickEditAbortError extends Error {
  readonly name = 'QuickEditAbortError'
  constructor(readonly reason: unknown) {
    super(typeof reason === 'string' ? reason : 'Aborted by a listener')
  }
}

/** The page changed. The session was refreshed unless `refreshError` is present. */
export class QuickEditConflictError extends Error {
  readonly name = 'QuickEditConflictError'
  constructor(
    readonly cause: MediaWikiApiError,
    readonly session: QuickEditSession,
    readonly refreshError?: Error
  ) {
    super(cause.message)
  }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickEdit: QuickEditService
  }
  interface Events {
    /** Before the page is fetched. Change `target` in place; return a reason to abort. */
    'quick-edit/before-load'(payload: { target: QuickEditTarget }): unknown
    'quick-edit/loaded'(session: QuickEditSession): void
    /** Before saving. Change `submission` in place; return a reason to abort. */
    'quick-edit/before-submit'(session: QuickEditSession, submission: QuickEditSubmission): unknown
    'quick-edit/submitted'(
      session: QuickEditSession,
      submission: QuickEditSubmission,
      result: WikiPageActionEditResult
    ): void
    /** Saving failed because the page changed; the session holds the latest version on safe refresh. */
    'quick-edit/conflict'(
      session: QuickEditSession,
      submission: QuickEditSubmission,
      error: MediaWikiApiError,
      refreshError?: Error
    ): void
  }
}

/** Variables summary templates may use. */
export const QUICK_EDIT_TEMPLATE_VARIABLES = ['page', 'section', 'revision', 'user', 'site']

/** Sample session for previewing summary templates in the settings panel */
const PREVIEW_SECTION = {
  page: { title: 'Example', isNew: false },
  section: { number: 2, heading: 'History', autocomment: '/* History */' },
  revision: { id: 12345, isOld: false, permalink: '[[Special:Permalink/12345|#12345]]' },
}
const PREVIEW_OLD_REVISION = {
  ...PREVIEW_SECTION,
  revision: { ...PREVIEW_SECTION.revision, isOld: true },
}

export const QuickEditPreferences = Schema.object({
  summary: Schema.string().default('{section.autocomment} [IPE-NEXT] Quick edit'),
  summaryOldRevision: Schema.string().default(
    '{section.autocomment} [IPE-NEXT] Quick edit (From {revision.permalink})'
  ),
  minor: Schema.boolean().default(false),
  watchlist: Schema.union(Object.values(WatchlistAction)).default(WatchlistAction.preferences),
})

/**
 * MediaWiki errors meaning the page changed after it was loaded:
 * edited (editconflict), created (articleexists) or deleted (pagedeleted).
 */
export const CONFLICT_CODES = ['editconflict', 'articleexists', 'pagedeleted']

let nextSessionId = 1

interface EditIdentity {
  id: number
  name: WikiUserInfo['name']
  epoch: number
}

interface EditState {
  identity: EditIdentity
  pageId: number
  title: string
  section?: QuickEditTarget['section']
  baseRevId: number
  fetchedAt?: string
  busy: boolean
  saved: boolean
  needsRefresh: boolean
}

export class QuickEditService extends Service {
  static inject = ['wiki', 'wikiPage', 'wikiTitle', 'preferences', 'i18n']

  readonly prefs
  private readonly i18nReady: Promise<void>
  private readonly sessions = new WeakMap<QuickEditSession, EditState>()
  private userEpoch = 0

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickEdit', false)
    ctx.on('wiki/user-changed', () => { this.userEpoch++ })
    this.i18nReady = ctx.i18n.define('quickEdit', {
      en,
      'zh-hans': () => import('./locales/zh-hans.json'),
      'zh-hant': () => import('./locales/zh-hant.json'),
      ja: () => import('./locales/ja.json'),
    })
    this.prefs = ctx.preferences.define('quickEdit', {
      schema: QuickEditPreferences,
      form: {
        category: 'editor',
        title: '.prefs.title',
        index: 0,
        fields: [
          {
            key: 'summary',
            type: 'template',
            label: '.prefs.summary',
            help: '.prefs.summaryHelp',
            variables: QUICK_EDIT_TEMPLATE_VARIABLES,
            preview: PREVIEW_SECTION,
          },
          {
            key: 'summaryOldRevision',
            type: 'template',
            label: '.prefs.summaryOldRevision',
            variables: QUICK_EDIT_TEMPLATE_VARIABLES,
            preview: PREVIEW_OLD_REVISION,
          },
          { key: 'minor', type: 'boolean', label: '.prefs.minor' },
          {
            key: 'watchlist',
            type: 'select',
            label: 'std.watchlist',
            optionLabels: Object.fromEntries(
              Object.values(WatchlistAction).map((v) => [v, `std.watchlistAction.${v}`])
            ),
          },
        ],
      },
    })
  }

  protected async start() {
    await this.i18nReady
  }

  /** Normalise a user-facing target: resolve special pages like Special:Edit/Foo. */
  resolveTarget(target: QuickEditTarget): QuickEditTarget {
    const resolved = { ...target }
    if (!resolved.revision && !resolved.pageId && resolved.title) {
      const real = this.ctx.wikiTitle.resolveSpecialPageTarget(resolved.title)
      if (real && real.title.getNamespaceId() >= 0) {
        resolved.title = real.title.getPrefixedDBKey()
        resolved.section ??= real.section
      }
    }
    return resolved
  }

  private async fetchPage(target: QuickEditTarget): Promise<IWikiPage> {
    const section = typeof target.section === 'number' ? target.section : undefined
    if (target.revision) return this.ctx.wikiPage.newFromRevision(target.revision, section)
    if (target.pageId) return this.ctx.wikiPage.newFromPageId(target.pageId, section)
    if (target.title) return this.ctx.wikiPage.newFromTitle(target.title, false, section)
    throw new Error(this.ctx.$('quickEdit.error.noTarget'))
  }

  async load(options: QuickEditLoadOptions): Promise<QuickEditSession> {
    const identity = this.getIdentity()
    const { summary, minor, ...rest } = options
    const payload = { target: this.resolveTarget(rest) }
    const aborted = await this.ctx.serial('quick-edit/before-load', payload)
    if (aborted !== undefined) throw new QuickEditAbortError(aborted)

    const wikiPage = await this.fetchPage(payload.target)
    this.assertIdentity(identity)
    if (payload.target.revision && wikiPage.revisions[0]?.revid !== payload.target.revision) {
      throw new Error(this.ctx.$('quickEdit.error.revisionUnavailable'))
    }
    this.assertReadable(wikiPage, payload.target.section, !!payload.target.revision)
    if (wikiPage.pageInfo.special) {
      throw new Error(this.ctx.$('quickEdit.error.special'))
    }
    const session = {
      id: nextSessionId++,
      target: payload.target,
      wikiPage,
    } as QuickEditSession
    const section = payload.target.section
    if (typeof section === 'number' && section > 0 &&
        wikiPage.revisions[0]?.revid !== wikiPage.lastrevid) {
      throw new Error(this.ctx.$('quickEdit.error.sectionChanged'))
    }
    this.sessions.set(session, {
      identity,
      pageId: wikiPage.pageid,
      title: wikiPage.title,
      section,
      baseRevId: wikiPage.lastrevid,
      fetchedAt: wikiPage.fetchedAt,
      busy: false,
      saved: false,
      needsRefresh: false,
    })
    this.deriveFromPage(session)
    session.defaults = {
      summary: summary ?? this.renderSummary(session),
      minor: minor ?? this.prefs.get('minor'),
      watchlist: this.prefs.get('watchlist'),
    }
    this.ctx.emit('quick-edit/loaded', session)
    return session
  }

  private getIdentity(): EditIdentity {
    const { id, name } = this.ctx.wiki.userInfo
    if (!Number.isSafeInteger(id) || id < 0 || (id > 0 && !name)) {
      throw new Error(this.ctx.$('quickEdit.error.identityUnavailable'))
    }
    return { id, name, epoch: this.userEpoch }
  }

  private assertIdentity(identity: EditIdentity) {
    const current = this.getIdentity()
    if (identity.id !== current.id || identity.name !== current.name || identity.epoch !== current.epoch) {
      throw new Error(this.ctx.$('quickEdit.error.identityChanged'))
    }
  }

  private assertReadable(wikiPage: IWikiPage, section: QuickEditTarget['section'], explicitRevision = false) {
    if ((wikiPage.pageid && !wikiPage.lastrevid) ||
        ((explicitRevision || (wikiPage.pageid && section !== 'new')) &&
          typeof wikiPage.revisions[0]?.content !== 'string')) {
      throw new Error(this.ctx.$('quickEdit.error.revisionUnavailable'))
    }
  }

  private getState(session: QuickEditSession): EditState {
    const state = this.sessions.get(session)
    if (!state || session.target.section !== state.section ||
        session.wikiPage.pageid !== state.pageId || session.wikiPage.title !== state.title) {
      throw new Error(this.ctx.$('quickEdit.error.targetChanged'))
    }
    this.assertIdentity(state.identity)
    return state
  }

  /** Fill the template-facing fields from `session.wikiPage`. */
  private deriveFromPage(session: QuickEditSession) {
    const { wikiPage, target } = session
    const rev = wikiPage.revisions[0]
    const isNewSection = target.section === 'new'
    session.originalText = isNewSection ? '' : rev?.content || ''
    session.page = { title: wikiPage.title, isNew: wikiPage.pageid === 0 }
    session.section = undefined
    if (typeof target.section === 'number') {
      const heading = target.section > 0 ? extractSectionHeading(rev?.content || '') : undefined
      session.section = {
        number: target.section,
        heading,
        autocomment: target.section === 0 ? '/* */' : sectionAutocomment(heading),
      }
    }
    session.revision = rev?.revid
      ? {
          id: rev.revid,
          isOld: rev.revid !== wikiPage.lastrevid,
          permalink: `[[Special:Permalink/${rev.revid}|#${rev.revid}]]`,
        }
      : undefined
  }

  /** Default summary for the session, from the matching preference template. */
  renderSummary(session: QuickEditSession): string {
    const template = session.revision?.isOld
      ? this.prefs.get('summaryOldRevision')
      : this.prefs.get('summary')
    // Same variables as the template preview in the settings panel: globals, then the session
    return renderTemplate(template, { ...this.ctx.i18n.globals, ...session })
  }

  /**
   * Save against the observed base revision, page and account, never a title replacement.
   * A conflict may refresh the same target in place; a failed/unsafe refresh does not allow retry.
   */
  async submit(session: QuickEditSession, input: QuickEditSubmission) {
    const state = this.getState(session)
    if (state.busy) throw new Error(this.ctx.$('quickEdit.error.busy'))
    if (state.saved) {
      throw new Error('This session was already saved; refresh() it or load the page again')
    }
    if (state.needsRefresh) throw new Error(this.ctx.$('quickEdit.error.refreshRequired'))
    state.busy = true
    try {
      const submission = { ...input }
      const aborted = await this.ctx.serial('quick-edit/before-submit', session, submission)
      if (aborted !== undefined) throw new QuickEditAbortError(aborted)
      this.getState(session)

      let result: WikiPageActionEditResult
      try {
        const { data } = await session.wikiPage.edit({
          text: submission.text,
          summary: submission.summary,
          minor: submission.minor,
          watchlist: submission.watchlist,
          section: state.section,
          title: state.pageId ? undefined : state.title,
          pageid: state.pageId || undefined,
          createonly: state.pageId === 0 || undefined,
          nocreate: !!state.pageId || undefined,
          // MediaWiki suppresses same-account conflicts when basetimestamp is also sent.
          basetimestamp: undefined,
          baserevid: state.baseRevId || undefined,
          starttimestamp: state.fetchedAt,
          assert: state.identity.id ? 'user' : 'anon',
          assertuser: state.identity.id ? state.identity.name : undefined,
        })
        result = data.edit
      } catch (error) {
        if (!MediaWikiApiError.is(error)) throw error
        const targetChanged = error.code === 'pagedeleted' ||
          (state.pageId ? ['nosuchpageid', 'missingtitle'].includes(error.code) : error.code === 'articleexists')
        const sectionChanged = typeof state.section === 'number' && state.section > 0 &&
          error.code === 'nosuchsection'
        if (!targetChanged && !sectionChanged && !CONFLICT_CODES.includes(error.code)) throw error
        state.needsRefresh = true
        let refreshError: Error | undefined
        if (targetChanged || sectionChanged) {
          // The server already established that the original target no longer exists.
          refreshError = new Error(this.ctx.$(targetChanged
            ? 'quickEdit.error.targetChanged'
            : 'quickEdit.error.sectionChanged'))
        } else {
          try {
            await this.refreshState(session, state)
          } catch (e) {
            refreshError = e instanceof Error ? e : new Error(String(e))
          }
        }
        const conflict = new QuickEditConflictError(error, session, refreshError)
        // Listener failures must not replace the original MediaWiki conflict.
        void this.ctx.parallel('quick-edit/conflict', session, submission, error, refreshError).catch(
          (e) => this.ctx.logger('QUICK_EDIT').warn('Quick edit conflict listener failed', e)
        )
        throw conflict
      }

      state.saved = true
      this.ctx.emit('quick-edit/submitted', session, submission, result)
      return result
    } finally {
      state.busy = false
    }
  }

  /** Load the latest version into the same session only if the edit still targets the same page. */
  async refresh(session: QuickEditSession) {
    const state = this.getState(session)
    if (state.busy) throw new Error(this.ctx.$('quickEdit.error.busy'))
    state.busy = true
    try {
      return await this.refreshState(session, state)
    } finally {
      state.busy = false
    }
  }

  private async refreshState(session: QuickEditSession, state: EditState) {
    this.getState(session)
    const section = typeof state.section === 'number' ? state.section : undefined
    let latest: IWikiPage
    try {
      latest = state.pageId
        ? await this.ctx.wikiPage.newFromPageId(state.pageId, section)
        : await this.ctx.wikiPage.newFromTitle(state.title, false, section)
    } catch (error) {
      // MediaWiki returns a missing page ID without a title; WikiPage preserves that response as the cause.
      const data = error instanceof Error
        ? error.cause as { query?: { pages?: { pageid?: number; missing?: boolean }[] } } | undefined
        : undefined
      const pages = data?.query?.pages
      if (state.pageId && Array.isArray(pages) &&
          pages.some((page) => page?.pageid === state.pageId && page.missing === true)) {
        state.needsRefresh = true
        throw new Error(this.ctx.$('quickEdit.error.targetChanged'), { cause: error })
      }
      throw error
    }
    this.getState(session)
    if (latest.pageid !== state.pageId || latest.title !== state.title) {
      state.needsRefresh = true
      throw new Error(this.ctx.$('quickEdit.error.targetChanged'))
    }
    // A heading/number match alone cannot prove identity (headings can be duplicated).
    if (section !== undefined && section > 0 && latest.lastrevid !== state.baseRevId) {
      state.needsRefresh = true
      throw new Error(this.ctx.$('quickEdit.error.sectionChanged'))
    }
    try {
      this.assertReadable(latest, state.section)
    } catch (error) {
      state.needsRefresh = true
      throw error
    }
    session.wikiPage.pageInfo = latest.pageInfo
    session.wikiPage.fetchedAt = latest.fetchedAt
    state.baseRevId = latest.lastrevid
    state.fetchedAt = latest.fetchedAt
    this.deriveFromPage(session)
    state.saved = false
    state.needsRefresh = false
    return session
  }
}

export default QuickEditService
