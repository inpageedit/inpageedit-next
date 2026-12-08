import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'

/** Parameters of `action=compare` (https://www.mediawiki.org/wiki/API:Compare) */
export interface CompareOptions {
  fromtitle: string
  fromid: number
  fromrev: number
  frompst: boolean
  totitle: string
  toid: number
  torev: number
  torelative: 'cur' | 'prev' | 'next'
  topst: boolean
  prop: string
  difftype: 'table' | 'unified' | 'inline'
  /** Deprecated by MediaWiki in favour of slots, but still works */
  fromtext: string
  fromsection: string | number
  fromcontentmodel: string
  totext: string
  tosection: string | number
  tocontentmodel: string
}

export interface CompareResult {
  fromid?: number
  fromrevid?: number
  fromns?: number
  fromtitle?: string
  fromsize?: number
  fromtimestamp?: string
  fromuser?: string
  fromuserid?: number
  fromcomment?: string
  fromparsedcomment?: string
  toid?: number
  torevid?: number
  tons?: number
  totitle?: string
  tosize?: number
  totimestamp?: string
  touser?: string
  touserid?: number
  tocomment?: string
  toparsedcomment?: string
  diffsize?: number
  /** Revision before `from` (same page), for navigating backwards */
  prev?: number
  /** Revision after `to` (same page), for navigating forwards */
  next?: number
  /** Table rows (`difftype=table`) of the diff; empty when there are no changes */
  body: string
}

declare module '../../InPageEdit.js' {
  interface InPageEdit {
    quickDiff: QuickDiffService
  }
  interface Events {
    /** Before the API is called. Change `options` in place; return a reason to abort. */
    'quick-diff/before-compare'(payload: { options: Partial<CompareOptions> }): unknown
    'quick-diff/compared'(payload: {
      options: Partial<CompareOptions>
      compare: CompareResult
    }): void
  }
}

export const COMPARE_DEFAULT_OPTIONS: Partial<CompareOptions> = {
  prop: [
    'comment',
    'diff',
    'diffsize',
    'ids',
    'parsedcomment',
    'size',
    'timestamp',
    'title',
    'user',
    'rel',
  ].join('|'),
  difftype: 'table',
}

/** Compares revisions or texts through `action=compare`. */
export class QuickDiffService extends Service {
  static inject = ['api']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickDiff', true)
  }

  /** Raw `action=compare` with sensible defaults (table diff, ids, users, comments, sizes). */
  async compare(input: Partial<CompareOptions>): Promise<CompareResult> {
    const payload = { options: { ...input } }
    const aborted = await this.ctx.serial('quick-diff/before-compare', payload)
    if (aborted !== undefined) {
      throw new Error(typeof aborted === 'string' ? aborted : 'Aborted by a listener')
    }
    const { data } = await this.ctx.api.post({
      ...COMPARE_DEFAULT_OPTIONS,
      ...payload.options,
      action: 'compare',
      format: 'json',
      formatversion: 2,
    })
    const compare = data?.compare as CompareResult | undefined
    if (!compare) throw new Error('No compare data received', { cause: data })
    compare.body ??= ''
    this.ctx.emit('quick-diff/compared', { options: payload.options, compare })
    return compare
  }

  /** Compare two revisions, or a revision with its previous / next / current one. */
  compareRevisions(fromrev: number, to: number | 'prev' | 'next' | 'cur') {
    return this.compare(
      typeof to === 'number' ? { fromrev, torev: to } : { fromrev, torelative: to }
    )
  }

  /** Compare two texts as contents of `title` (signatures etc. are expanded in `totext`). */
  compareText(fromtext: string, totext: string, title: string) {
    return this.compare({ fromtitle: title, fromtext, totitle: title, totext, topst: true })
  }

  /** Compare the latest revision of `title` with `text`. */
  compareWithCurrent(title: string, text: string) {
    return this.compare({ fromtitle: title, totitle: title, totext: text, topst: true })
  }
}

export default QuickDiffService
