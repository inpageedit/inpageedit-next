import { Service } from '@cordisjs/core'
import { Schema } from '../../schema.js'
import { afterWikiWrite } from '../../utils/afterWikiWrite.js'
import type { InPageEdit } from '../../InPageEdit.js'
import type { IWikiTitle } from '../../models/WikiTitle/index.js'
import en from './locales/en.json'

export interface QuickMoveOptions {
  from: string
  to: string
  /** Defaults to the `quickMove.reason` preference */
  reason?: string
  /** Defaults to the `quickMove.movetalk` preference (on) */
  movetalk?: boolean
  /** Defaults to the `quickMove.movesubpages` preference (on). MediaWiki moves at most 100 */
  movesubpages?: boolean
  /** Needs the `suppressredirect` right */
  noredirect?: boolean
}

/**
 * Result of `action=move`
 * @see https://www.mediawiki.org/wiki/API:Move
 */
export interface QuickMoveResult {
  from: string
  to: string
  reason: string
  redirectcreated?: boolean
  moveoverredirect?: boolean
  talkfrom?: string
  talkto?: string
  'talkmove-errors'?: unknown[]
  subpages?: { from: string; to: string }[] | { errors: unknown[] }[]
  'subpages-talk'?: { from: string; to: string }[] | { errors: unknown[] }[]
}

export class QuickMoveAbortError extends Error {
  readonly name = 'QuickMoveAbortError'
  constructor(readonly reason: unknown) {
    super(typeof reason === 'string' ? reason : 'Aborted by a listener')
  }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickMove: QuickMoveService
  }
  interface Events {
    /** Before moving. Change `options` in place; return a reason to abort. */
    'quick-move/before-submit'(options: Required<QuickMoveOptions>): unknown
    /** `titles` are the titles MediaWiki reports in `result` */
    'quick-move/moved'(
      options: Required<QuickMoveOptions>,
      result: QuickMoveResult,
      titles: { from: IWikiTitle; to: IWikiTitle }
    ): void
  }
}

export const QuickMovePreferences = Schema.object({
  reason: Schema.string().default('[IPE-NEXT] Quick move'),
  // Checked by default, as on Special:MovePage
  movetalk: Schema.boolean().default(true),
  movesubpages: Schema.boolean().default(true),
})

export class QuickMoveService extends Service {
  static inject = ['wikiPage', 'wikiTitle', 'preferences', 'i18n']

  readonly prefs
  private readonly i18nReady: Promise<void>

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickMove', false)
    this.i18nReady = ctx.i18n.define('quickMove', {
      en,
      'zh-hans': () => import('./locales/zh-hans.json'),
      'zh-hant': () => import('./locales/zh-hant.json'),
      ja: () => import('./locales/ja.json'),
    })
    this.prefs = ctx.preferences.define('quickMove', {
      schema: QuickMovePreferences,
      form: {
        category: 'editor',
        title: '.prefs.title',
        index: 20,
        fields: [
          { key: 'reason', type: 'text', label: '.prefs.reason' },
          { key: 'movetalk', type: 'boolean', label: '.prefs.movetalk' },
          { key: 'movesubpages', type: 'boolean', label: '.prefs.movesubpages' },
        ],
      },
    })
  }

  protected async start() {
    await this.i18nReady
  }

  /**
   * Trim the titles, fill defaults from preferences and check the move makes sense.
   * Throws an error with a translated message when it does not.
   */
  normalize(options: QuickMoveOptions): Required<QuickMoveOptions> {
    const from = options.from?.trim() ?? ''
    const to = options.to?.trim() ?? ''
    if (!from || !to) throw new Error(this.ctx.$('quickMove.error.required'))
    if (this.ctx.wikiTitle.newTitle(from).equals(to)) {
      throw new Error(this.ctx.$('quickMove.error.same'))
    }
    return {
      from,
      to,
      reason: options.reason ?? this.prefs.get('reason'),
      movetalk: options.movetalk ?? this.prefs.get('movetalk'),
      movesubpages: options.movesubpages ?? this.prefs.get('movesubpages'),
      noredirect: !!options.noredirect,
    }
  }

  /**
   * Move a page. The reason, `movetalk` and `movesubpages` default to the preferences; the other
   * options left out are off.
   */
  async move(input: QuickMoveOptions): Promise<QuickMoveResult> {
    const options = this.normalize(input)
    const aborted = await this.ctx.serial('quick-move/before-submit', options)
    if (aborted !== undefined) throw new QuickMoveAbortError(aborted)

    const { from, to, reason, ...flags } = options
    // moveTo() turns movetalk/movesubpages on unless told otherwise: pass every flag explicitly
    const { data } = await this.ctx.wikiPage.newBlankPage({ title: from }).moveTo(to, reason, flags)
    const result = (data as unknown as { move?: QuickMoveResult } | undefined)?.move
    if (!result || typeof result.from !== 'string' || typeof result.to !== 'string') {
      throw new Error('Missing or malformed MediaWiki move result', { cause: data })
    }
    afterWikiWrite(this.ctx, 'Move', () => {
      this.ctx.emit('quick-move/moved', options, result, {
        from: this.ctx.wikiTitle.newTitle(result.from),
        to: this.ctx.wikiTitle.newTitle(result.to),
      })
    }, undefined)
    return result
  }
}

export default QuickMoveService
