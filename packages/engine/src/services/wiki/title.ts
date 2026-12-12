import { Service } from '@cordisjs/core'
import { MediaWikiApiError } from 'wiki-saikou/core'
import type { InPageEdit } from '../../InPageEdit.js'
import {
  createWikiTitleModel,
  type IWikiTitle,
  type WikiTitleConstructor,
} from '../../models/WikiTitle/index.js'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    wikiTitle: WikiTitleService
  }
}

export interface WikiLinkMetadata {
  title?: IWikiTitle
  pageId?: number
  revId?: number
  url: URL
  params: URLSearchParams
  hash: string
  action: 'view' | 'edit' | 'create' | 'diff' | string
}

export class WikiTitleService extends Service {
  static readonly inject = ['wiki', 'api']

  readonly Title: WikiTitleConstructor
  constructor(public ctx: InPageEdit) {
    super(ctx, 'wikiTitle', true)
    this.Title = createWikiTitleModel(this.ctx.wiki.siteInfo, this.ctx.wiki.baseUrl)
    this.ctx.on('clear-cache', () => this.pendingTitles.clear())
  }
  private get logger() {
    return this.ctx.logger('WikiTitleService')
  }

  newTitle(title: string | IWikiTitle, namespace?: number) {
    if (typeof title === 'string') {
      return new this.Title(title, namespace)
    } else {
      return title
    }
  }
  newMainPageTitle() {
    return this.newTitle(this.ctx.wiki.mainPageName)
  }
  async newTitleFromUrl(url: string | URL) {
    const linkInfo = this.parseWikiLink(url)
    if (linkInfo?.title) return linkInfo.title
    if (linkInfo?.revId && linkInfo.revId > 0) return this.newTitleFromRevision(linkInfo.revId)
    if (linkInfo?.pageId && linkInfo.pageId > 0) return this.newTitleFromPageId(linkInfo.pageId)
    return null
  }

  // Coalesce only in-flight resolutions. A page can move or be deleted after any lookup.
  private readonly pendingTitles = new Map<string, Promise<string | null>>()

  private async newTitleFromAnyId(kind: 'pageid' | 'revid', id: number) {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new Error('Invalid page or revision ID', { cause: { kind, id } })
    }
    const key = `${kind}:${id}`
    let request = this.pendingTitles.get(key)
    if (!request) {
      request = this.fetchTitleById(kind, id)
      this.pendingTitles.set(key, request)
    }

    try {
      const title = await request
      // WikiTitle has setters; freshly construct it for each caller.
      return title === null ? null : this.newTitle(title)
    } finally {
      if (this.pendingTitles.get(key) === request) this.pendingTitles.delete(key)
    }
  }

  private async fetchTitleById(kind: 'pageid' | 'revid', id: number): Promise<string | null> {
    const response = await this.ctx.api.get<{
      query?: {
        pages?: Array<{ pageid?: number; title?: string; missing?: boolean }>
        badrevids?: Record<string, { revid?: number; missing?: boolean }>
      }
    }>({
      action: 'query',
      formatversion: 2,
      [kind === 'pageid' ? 'pageids' : 'revids']: id,
    })
    const { data } = response
    // A caller may have chosen a WikiSaikou client without automatic API errors.
    const errors = data?.errors?.length ? data.errors : data?.error ? [data.error] : []
    if (errors.length) throw new MediaWikiApiError(errors, response)

    // The API may omit query.pages entirely when it cannot resolve a revision.
    const badRevision = data?.query?.badrevids?.[String(id)]
    if (kind === 'revid' && badRevision?.revid === id && badRevision.missing === true) return null

    const page = data?.query?.pages?.[0]
    if (kind === 'pageid' && page?.pageid === id && page.missing === true) return null
    if (
      page?.pageid &&
      Number.isSafeInteger(page.pageid) &&
      page.pageid > 0 &&
      (kind === 'revid' || page.pageid === id) &&
      !page.missing &&
      typeof page.title === 'string' &&
      page.title
    ) return page.title
    throw new Error('Invalid title lookup response', { cause: { kind, id } })
  }

  async newTitleFromPageId(pageId: number) {
    return this.newTitleFromAnyId('pageid', pageId)
  }
  async newTitleFromRevision(revId: number) {
    return this.newTitleFromAnyId('revid', revId)
  }

  /**
   * Resolve **special** special pages to it's real target
   *
   * If target is self or cannot be resolved, return null
   * @example
   * ```
   * Special:MyPage -> User:<username>
   * Special:Edit/Page_Title -> Page_Title
   * Special:NewSection/Page_Title -> Page_Title (section=new)
   * ```
   */
  resolveSpecialPageTarget(input: IWikiTitle | string): {
    title: IWikiTitle
    action?: string | undefined
    section?: number | 'new' | undefined
  } | null {
    const title = typeof input === 'string' ? this.newTitle(input) : input
    if (!title) {
      return null
    }
    if (title.getNamespaceId() !== -1) {
      return null
    }
    let titleText: string | undefined
    let section: number | 'new' | undefined = undefined
    let action = 'view'
    const sub = title.getMainDBKey().split('/').slice(1).join('/') || ''
    if (title.isSpecial('edit') && sub) {
      titleText = sub
      action = 'edit'
    } else if (title.isSpecial('talkpage') && sub) {
      const talkPage = title.newTitle(sub).getTalkPage()
      if (!talkPage) {
        return null
      }
      titleText = talkPage.getPrefixedDBKey()
    } else if (title.isSpecial('mypage')) {
      const userPage = title.newTitle(this.ctx.wiki.userInfo.name, 2)
      titleText = userPage.getPrefixedDBKey() + (sub ? `/${sub}` : '')
    } else if (title.isSpecial('mytalk')) {
      const userTalkPage = title.newTitle(this.ctx.wiki.userInfo.name, 3)
      titleText = userTalkPage.getPrefixedDBKey() + (sub ? `/${sub}` : '')
    } else if (title.isSpecial('newsection') && sub) {
      titleText = sub
      section = 'new'
      action = 'edit'
    } else {
      return null
    }

    return {
      title: new this.Title(titleText),
      section,
      action,
    }
  }

  // shortcuts
  private get wiki() {
    return this.ctx.wiki
  }
  /**
   * @example "https://example.com"
   */
  private get wikiBaseUrl() {
    return this.wiki.baseUrl
  }
  /**
   * Article path, with trailing slash
   * @example "/wiki/" (if wgArticlePath is "/wiki/$1")
   */
  private get wikiArticlePath() {
    return this.wiki.articlePath.replace('$1', '')
  }
  /**
   * Article base URL, with trailing slash
   * @example "https://example.com/wiki/" (if wgArticlePath is "/wiki/$1")
   */
  private get wikiArticleBaseUrl() {
    return this.wiki.articleBaseUrl.replace('$1', '')
  }
  private get wikiIndexUrl() {
    const url = new URL(this.wiki.getScriptUrl('index'))
    return url.origin + url.pathname
  }

  private wikiLinkPath(url: URL): string {
    // A mobile or alternate host can serve the same wiki. Only normalize for matching.
    const origin =
      url.origin === this.wiki.bootstrap?.pageOrigin ? new URL(this.wikiBaseUrl).origin : url.origin
    return origin + url.pathname
  }

  isWikiLink(link: string | URL): boolean {
    let url: URL
    try {
      url = typeof link === 'string' ? new URL(link) : link
    } catch {
      return false
    }
    const path = this.wikiLinkPath(url)
    const href = path + url.search + url.hash
    return (
      href.startsWith(this.wikiArticleBaseUrl) ||
      path === this.wikiIndexUrl ||
      // Some servers allow index.php to be omitted
      href.startsWith(`${this.wikiBaseUrl}/?`) ||
      href === this.wiki.landingPageUrl
    )
  }

  static readonly REG_SKIPPED_HREF = /^(#|javascript:|vbscript:|file:)/i
  validateHrefAttr(href: string | null): boolean {
    if (typeof href !== 'string') {
      return false
    }
    return !WikiTitleService.REG_SKIPPED_HREF.test(href)
  }

  parseWikiLink(link: string | URL): WikiLinkMetadata | null {
    if (!link) {
      return null
    }

    if (typeof link === 'string' && !this.validateHrefAttr(link)) {
      return null
    }

    let url: URL
    try {
      url = new URL(link, this.wikiBaseUrl)
    } catch (e) {
      this.logger.warn('parseWikiLink: invalid URL', link, e)
      return null
    }

    if (!this.isWikiLink(url)) {
      return null
    }
    const params = url.searchParams
    const hash = url.hash.replace('#', '')
    // VisualEditor’s source mode edits the same wikitext as action=edit.
    const action =
      params.get('action') || (params.get('veaction') === 'editsource' ? 'edit' : 'view')
    const titleParam = params.get('title') || ''
    const curid = parseInt(params.get('curid') || '0', 10)
    const oldid = parseInt(params.get('oldid') || '0', 10)
    const path = this.wikiLinkPath(url)
    let titleText = titleParam
    if (!titleText && path !== this.wikiIndexUrl && url.pathname.startsWith(this.wikiArticlePath)) {
      try {
        titleText = decodeURIComponent(url.pathname.substring(this.wikiArticlePath.length))
      } catch (e) {
        this.logger.error('parseLink', url, e)
      }
    }

    let title: IWikiTitle | undefined = undefined
    let pageId: number | undefined = undefined
    let revId: number | undefined = undefined
    // 此处的优先级遵循 MediaWiki 对 url 参数处理的优先级
    if (oldid) {
      revId = oldid
    } else if (curid) {
      pageId = curid
    } else if (titleText) {
      // An invalid title (e.g. `/wiki/Talk:`) is not a page link; callers parse every anchor
      // and every navigation, so this returns null rather than throwing
      try {
        title = this.newTitle(titleText)
      } catch {
        return null
      }
    } else {
      // 无任何有效参数
      if (path === this.ctx.wiki.landingPageUrl) {
        // 但 url 是 landingPageUrl，则认为是主页
        title = this.newMainPageTitle()
      } else {
        return null
      }
    }

    return {
      title,
      pageId,
      revId,
      url,
      params,
      hash,
      action,
    }
  }
}
