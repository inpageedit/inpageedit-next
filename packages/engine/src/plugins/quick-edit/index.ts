import { Service } from '@cordisjs/core'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { emitAfterWrite } from '../../utils/events.js'
import { Schema } from '../../schema.js'
import type { InPageEdit } from '../../InPageEdit.js'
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

/** The page changed. `session` was refreshed unless `requiresReopen` is true. */
export class QuickEditConflictError extends Error {
  readonly name = 'QuickEditConflictError'
  constructor(
    readonly cause: MediaWikiApiError,
    readonly session: QuickEditSession,
    readonly requiresReopen = false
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
    /** Saving failed because the page changed meanwhile; the session now holds the latest version. */
    'quick-edit/conflict'(
      session: QuickEditSession,
      submission: QuickEditSubmission,
      error: MediaWikiApiError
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

export class QuickEditService extends Service {
  static inject = ['wikiPage', 'wikiTitle', 'preferences', 'i18n']

  readonly prefs
  private readonly i18nReady: Promise<void>
  /** Sessions saved successfully; their timestamps are stale until `refresh()` */
  private readonly saved = new WeakSet<QuickEditSession>()
  private readonly sectionConflicts = new WeakMap<QuickEditSession, QuickEditConflictError>()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickEdit', false)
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
    const { summary, minor, ...rest } = options
    const payload = { target: this.resolveTarget(rest) }
    const aborted = await this.ctx.serial('quick-edit/before-load', payload)
    if (aborted !== undefined) throw new QuickEditAbortError(aborted)

    const wikiPage = await this.fetchPage(payload.target)
    if (payload.target.revision) {
      const revision = wikiPage.revisions[0]
      if (revision?.revid !== payload.target.revision || typeof revision.content !== 'string') {
        throw new Error(this.ctx.$('quickEdit.error.revisionUnavailable'))
      }
    }
    if (wikiPage.pageInfo.special) {
      throw new Error(this.ctx.$('quickEdit.error.special'))
    }
    const session = {
      id: nextSessionId++,
      target: payload.target,
      wikiPage,
    } as QuickEditSession
    this.deriveFromPage(session)
    session.defaults = {
      summary: summary ?? this.renderSummary(session),
      minor: minor ?? this.prefs.get('minor'),
      watchlist: this.prefs.get('watchlist'),
    }
    this.ctx.emit('quick-edit/loaded', session)
    return session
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
    // Same variables as the template preview in the settings panel: globals, then the session.
    // renderTemplate trims, which drops the gap an empty variable leaves; whitespace the user typed
    // at either end of the template (`[IPE-NEXT] `) is kept, as move, redirect and upload keep it.
    const rendered = renderTemplate(template, { ...this.ctx.i18n.globals, ...session })
    const [lead] = /^\s*/.exec(template)!
    const [trail] = /\s*$/.exec(template)!
    return rendered && lead + rendered + trail
  }

  /**
   * Save the edit. Uses the timestamps from when the page was loaded, so MediaWiki
   * reports conflicts instead of overwriting newer changes.
   *
   * On a conflict, throw {@link QuickEditConflictError}. Existing numbered sections beyond
   * the lead require reopening because their ordinal can point at a different section.
   * Other edits keep the existing in-place refresh and retry flow.
   *
   * A session saves once. Submitting it again throws until it is `refresh()`ed or a new one
   * is loaded: its timestamps would report the session's own save as a conflict.
   */
  async submit(session: QuickEditSession, input: QuickEditSubmission) {
    const conflict = this.sectionConflicts.get(session)
    if (conflict) throw conflict
    if (this.saved.has(session)) {
      throw new Error('This session was already saved; refresh() it or load the page again')
    }
    const submission = { ...input }
    const aborted = await this.ctx.serial('quick-edit/before-submit', session, submission)
    if (aborted !== undefined) throw new QuickEditAbortError(aborted)

    const { wikiPage, target } = session
    const section = target.section
    let result: Awaited<ReturnType<typeof wikiPage.edit>>['data']['edit']
    try {
      const { data } = await wikiPage.edit({
        text: submission.text,
        summary: submission.summary,
        minor: submission.minor,
        watchlist: submission.watchlist,
        section,
        // Read at submit time: a conflict refresh may have changed whether the page exists
        createonly: wikiPage.pageid === 0 || undefined,
      })
      result = data.edit
    } catch (error) {
      if (MediaWikiApiError.is(error) && CONFLICT_CODES.includes(error.code)) {
        if (error.code === 'editconflict' && typeof section === 'number' && section > 0) {
          // An ordinal can now refer to a different section. Keep the original session
          // and draft rather than refreshing its edit baseline under that ordinal.
          const conflict = new QuickEditConflictError(error, session, true)
          this.sectionConflicts.set(session, conflict)
          throw conflict
        }
        await this.refresh(session)
        this.ctx.emit('quick-edit/conflict', session, submission, error)
        throw new QuickEditConflictError(error, session)
      }
      throw error
    }
    // Saved: from here on nothing may report the save as failed
    this.saved.add(session)
    emitAfterWrite(this.ctx, 'quick-edit/submitted', () =>
      this.ctx.emit('quick-edit/submitted', session, submission, result)
    )
    return result
  }

  /**
   * Load the latest version into `session.wikiPage` in place, so every holder of the
   * instance (diff, unsaved-changes check, next submit) works against it.
   */
  async refresh(session: QuickEditSession) {
    const conflict = this.sectionConflicts.get(session)
    if (conflict) throw conflict
    const { wikiPage, target } = session
    const section = typeof target.section === 'number' ? target.section : undefined
    const latest = await this.ctx.wikiPage.newFromTitle(wikiPage.title, false, section)
    wikiPage.pageInfo = latest.pageInfo
    wikiPage.fetchedAt = latest.fetchedAt
    this.deriveFromPage(session)
    this.saved.delete(session)
    return session
  }
}

export default QuickEditService
