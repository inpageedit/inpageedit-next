import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import { createWikiPageModel, type WikiPageConstructor } from '../../models/WikiPage/index.js'
import type { PageInfo } from '../../models/WikiPage/types/PageInfo.js'
import type { IWikiTitle } from '../../models/WikiTitle/index.js'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    wikiPage: WikiPageService
  }
}

export class WikiPageService extends Service {
  static readonly inject = ['api']
  WikiPage: WikiPageConstructor

  constructor(public ctx: InPageEdit) {
    super(ctx, 'wikiPage', true)
    this.WikiPage = createWikiPageModel(this.ctx.api)
  }

  newFromTitle(title: string | IWikiTitle, converttitles = false, rvsection?: number | string) {
    return this.WikiPage.newFromApi({ titles: title.toString(), converttitles, rvsection })
  }
  newFromPageId(pageid: number, rvsection?: number | string) {
    return this.WikiPage.newFromApi({ pageids: pageid, rvsection })
  }
  newFromRevision(revid: number, rvsection?: number | string) {
    return this.WikiPage.newFromApi({ revids: revid, rvsection })
  }
  newBlankPage(init: Partial<PageInfo> = {}) {
    return this.WikiPage.newBlankPage(init)
  }
}
