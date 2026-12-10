import { Service } from '@cordisjs/core'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { Schema } from '../../schema.js'
import type { InPageEdit } from '../../InPageEdit.js'
import type { IWikiTitle } from '../../models/WikiTitle/index.js'
import type { WikiPageActionEditResult } from '../../models/WikiPage/types/WikiPageActionEdit.js'
import en from './locales/en.json'

export interface QuickRedirectOptions {
  /** The redirect page to create */
  from: string
  /** The page it points to */
  to: string
  /** Defaults to the `quickRedirect.reason` preference */
  reason?: string
  /** Replace `from` when it already exists; otherwise the API fails with `articleexists` */
  overwrite?: boolean
}

export class QuickRedirectAbortError extends Error {
  readonly name = 'QuickRedirectAbortError'
  constructor(readonly reason: unknown) {
    super(typeof reason === 'string' ? reason : 'Aborted by a listener')
  }
}

export class QuickRedirectSourceExistsError extends MediaWikiApiError {
  constructor(
    error: MediaWikiApiError,
    readonly options: Readonly<Required<QuickRedirectOptions>>
  ) {
    super(error.errors, error.cause)
  }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickRedirect: QuickRedirectService
  }
  interface Events {
    /** Before saving the redirect. Change `options` in place; return a reason to abort. */
    'quick-redirect/before-submit'(options: Required<QuickRedirectOptions>): unknown
    'quick-redirect/created'(
      options: Required<QuickRedirectOptions>,
      result: WikiPageActionEditResult,
      titles: { from: IWikiTitle; to: IWikiTitle }
    ): void
  }
}

export const QuickRedirectPreferences = Schema.object({
  reason: Schema.string().default('[IPE-NEXT] Quick redirect'),
})

/** Wikitext of a redirect to `target`. The leading colon keeps category/file targets links. */
export function redirectText(target: string) {
  return `#REDIRECT [[:${target}]]`
}

export class QuickRedirectService extends Service {
  static inject = ['wikiPage', 'wikiTitle', 'preferences', 'i18n']

  readonly prefs
  private readonly i18nReady: Promise<void>

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickRedirect', false)
    this.i18nReady = ctx.i18n.define('quickRedirect', {
      en,
      'zh-hans': () => import('./locales/zh-hans.json'),
      'zh-hant': () => import('./locales/zh-hant.json'),
      ja: () => import('./locales/ja.json'),
    })
    this.prefs = ctx.preferences.define('quickRedirect', {
      schema: QuickRedirectPreferences,
      form: {
        category: 'editor',
        title: '.prefs.title',
        index: 21,
        fields: [{ key: 'reason', type: 'text', label: '.prefs.reason' }],
      },
    })
  }

  protected async start() {
    await this.i18nReady
  }

  /**
   * Trim the titles, fill defaults from preferences and check the redirect makes sense.
   * Throws an error with a translated message when it does not.
   */
  normalize(options: QuickRedirectOptions): Required<QuickRedirectOptions> {
    const from = options.from?.trim() ?? ''
    const to = options.to?.trim() ?? ''
    if (!from || !to) throw new Error(this.ctx.$('quickRedirect.error.required'))
    if (this.ctx.wikiTitle.newTitle(from).equals(to)) {
      throw new Error(this.ctx.$('quickRedirect.error.same'))
    }
    return {
      from,
      to,
      reason: options.reason ?? this.prefs.get('reason'),
      overwrite: !!options.overwrite,
    }
  }

  /** Create the page `from` as a redirect to `to`. */
  async create(input: QuickRedirectOptions): Promise<WikiPageActionEditResult> {
    const options = this.normalize(input)
    const aborted = await this.ctx.serial('quick-redirect/before-submit', options)
    if (aborted !== undefined) throw new QuickRedirectAbortError(aborted)

    const attempted = { ...options }
    const { data } = await this.ctx.wikiPage
      .newBlankPage({ title: attempted.from })
      .edit({
        text: redirectText(attempted.to),
        summary: attempted.reason,
        createonly: !attempted.overwrite || undefined,
      })
      .catch((error) => {
        if (!attempted.overwrite && MediaWikiApiError.is(error) && error.code === 'articleexists') {
          throw new QuickRedirectSourceExistsError(error, attempted)
        }
        throw error
      })
    this.ctx.emit('quick-redirect/created', options, data.edit, {
      from: this.ctx.wikiTitle.newTitle(data.edit.title),
      to: this.ctx.wikiTitle.newTitle(options.to),
    })
    return data.edit
  }
}

export default QuickRedirectService
