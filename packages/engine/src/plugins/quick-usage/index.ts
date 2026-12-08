import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import type { MwApiParams } from '../../services/api.js'

/** A page to inspect; priority revision > pageId > title. */
export interface QuickUsageTarget {
  title?: string
  pageId?: number
  /** Usage is tracked per page: a revision only selects its page */
  revision?: number
}

export interface QuickUsageEntry {
  ns: number
  title: string
}

declare module '../../InPageEdit.js' {
  interface InPageEdit {
    quickUsage: QuickUsageService
  }
}

const LIST_PROPS = { templates: 'tl', images: 'im' } as const

/** What a page uses: transcluded templates and embedded files. */
export class QuickUsageService extends Service {
  static inject = ['api']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickUsage', false)
  }

  /** Templates (any transcluded page) the page uses. Empty for a missing page. */
  templates(target: QuickUsageTarget): Promise<QuickUsageEntry[]> {
    return this.list(target, 'templates')
  }

  /** Files the page embeds or links with [[File:…]]. Empty for a missing page. */
  images(target: QuickUsageTarget): Promise<QuickUsageEntry[]> {
    return this.list(target, 'images')
  }

  private async list(target: QuickUsageTarget, prop: keyof typeof LIST_PROPS) {
    const params: MwApiParams = {
      action: 'query',
      prop,
      [`${LIST_PROPS[prop]}limit`]: 'max',
      ...targetParams(target),
    }
    const entries: QuickUsageEntry[] = []
    let next: Record<string, string> | undefined = {}
    while (next) {
      const { data }: { data: any } = await this.ctx.api.get({ ...params, ...next })
      for (const page of data?.query?.pages ?? []) entries.push(...(page[prop] ?? []))
      next = data?.continue
    }
    return entries
  }
}

function targetParams(target: QuickUsageTarget): MwApiParams {
  if (target.revision) return { revids: target.revision }
  if (target.pageId) return { pageids: target.pageId }
  if (target.title) return { titles: target.title }
  throw new Error('[InPageEdit] quickUsage: give a title, page ID or revision')
}

export default QuickUsageService
