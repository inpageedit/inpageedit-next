import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import type { IWikiTitle } from '../../models/WikiTitle/index.js'
import type { MwApiParams } from '../../services/api.js'
import type { PageParseData } from '../../models/WikiPage/types/PageParseData.js'

export type { PageParseData }

export interface QuickPreviewOptions {
  /** Page the text is parsed as (affects {{PAGENAME}}, relative links…). Default "API". */
  title?: string
  /** Extra `action=parse` parameters */
  params?: MwApiParams
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickPreview: QuickPreviewService
  }
  interface Events {
    'quick-preview/parsed'(payload: {
      title: string
      wikiTitle: IWikiTitle
      text: string
      parse: PageParseData
    }): void
  }
}

/** Renders wikitext to HTML through `action=parse`, without saving anything. */
export class QuickPreviewService extends Service {
  static inject = ['wikiPage', 'wikiTitle']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickPreview', true)
  }

  /**
   * Parse `text` as if it were the content of `options.title`.
   * The result holds the HTML (`text`), categories, links, templates, sections, warnings etc.
   */
  async parseWikitext(text: string, options: QuickPreviewOptions = {}): Promise<PageParseData> {
    const title = options.title || 'API'
    const page = this.ctx.wikiPage.newBlankPage({ title })
    const { data } = await page.preview(text, options.params)
    if (!data?.parse) throw new Error('Invalid parse result', { cause: data })
    this.ctx.emit('quick-preview/parsed', {
      title,
      wikiTitle: this.ctx.wikiTitle.newTitle(title),
      text,
      parse: data.parse,
    })
    return data.parse
  }
}

export default QuickPreviewService
