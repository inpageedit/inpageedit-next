import { Service, type InPageEdit, type IWikiTitle } from '@inpageedit/engine'
import type { PageContext } from '../bootstrap/page-context'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    /** The page the browser shows */
    currentPage: CurrentPageService
  }
  interface Events {
    /** The URL changed to another page without a reload (history.pushState etc.) */
    'current-page/changed'(): void
  }
}

const HISTORY_EVENT = 'inpageedit:historychange'
const HISTORY_PATCHED = Symbol.for('InPageEdit.historyPatched')
const REVISION_PARAMS = ['oldid', 'diff', 'direction', 'diffonly']

function revisionId(value: unknown): number | undefined {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

/**
 * Do not listen to `popstate` alone: SPA routers (vue-router…) call pushState directly,
 * which fires nothing. Patch pushState/replaceState once per window to emit our own event.
 */
function patchHistory() {
  const w = window as any
  if (w[HISTORY_PATCHED]) return
  w[HISTORY_PATCHED] = true
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = history[method]
    history[method] = function (this: History, ...args: Parameters<History['pushState']>) {
      original.apply(this, args)
      window.dispatchEvent(new CustomEvent(HISTORY_EVENT))
    }
  }
  window.addEventListener('popstate', () => window.dispatchEvent(new CustomEvent(HISTORY_EVENT)))
}

export class CurrentPageService extends Service<{ page: PageContext }> {
  static inject = ['wikiTitle', 'wiki', 'api']

  url = new URL(location.href)
  wikiTitle: IWikiTitle | null = null
  /** Facts MediaWiki rendered this page with (mw.config at startup). Not updated by SPA navigation. */
  readonly pageContext: PageContext
  /**
   * Set once the URL shows another page than the one MediaWiki rendered. From then on `pageContext`
   * describes the wrong page: never fall back to `pageContext` for per-page facts.
   */
  private navigated = false
  private revisionChanged = false
  private titleRequest?: object

  constructor(
    public ctx: InPageEdit,
    config: { page: PageContext }
  ) {
    super(ctx, 'currentPage', true)
    this.pageContext = config.page
    this.wikiTitle = this.titleFromContext()
    patchHistory()
    ctx.effect(() => {
      const onChange = () => this.onLocationChange()
      window.addEventListener(HISTORY_EVENT, onChange)
      return () => window.removeEventListener(HISTORY_EVENT, onChange)
    })
  }

  private titleFromContext(): IWikiTitle | null {
    const { wgPageName } = this.pageContext
    return wgPageName ? this.ctx.wikiTitle.newTitle(wgPageName) : null
  }

  private onLocationChange() {
    const prev = this.url
    const next = new URL(location.href)
    this.url = next
    // Bare script links may identify a different page by revision alone.
    const revisionOnlyLink =
      !next.searchParams.get('title') &&
      !next.searchParams.get('curid') &&
      (next.pathname === '/' || next.pathname === new URL(this.ctx.wiki.getScriptUrl()).pathname)
    const samePage =
      prev.pathname === next.pathname &&
      prev.searchParams.get('title') === next.searchParams.get('title') &&
      prev.searchParams.get('curid') === next.searchParams.get('curid') &&
      (!revisionOnlyLink ||
        (prev.searchParams.get('oldid') === next.searchParams.get('oldid') &&
          prev.searchParams.get('diff') === next.searchParams.get('diff')))
    this.revisionChanged ||=
      !samePage ||
      REVISION_PARAMS.some((key) => prev.searchParams.get(key) !== next.searchParams.get(key))
    if (samePage) return
    this.navigated = true
    const request = (this.titleRequest = {})
    const link = this.ctx.wikiTitle.parseWikiLink(next)
    // A bare numeric diff identifies the page by its right-hand revision, not the script path.
    const bareDiffId = revisionOnlyLink ? revisionId(next.searchParams.get('diff')) : undefined
    this.wikiTitle = bareDiffId ? null : (link?.title ?? null)
    this.ctx.emit('current-page/changed')

    if (!this.wikiTitle && (bareDiffId || link)) {
      const { wikiTitle } = this.ctx
      const id = revisionId(next.searchParams.get('diff')) ?? link?.revId
      const title = id
        ? wikiTitle.newTitleFromRevision(id)
        : link?.pageId
          ? wikiTitle.newTitleFromPageId(link.pageId)
          : undefined
      void title?.then(
        (resolved) => {
          if (!resolved || this.titleRequest !== request) return
          this.wikiTitle = resolved
          this.ctx.emit('current-page/changed')
        },
        (error) => {
          if (this.titleRequest === request)
            this.ctx.logger('CURRENT_PAGE').warn('resolve title', error)
        }
      )
    }
  }

  get params() {
    return this.url.searchParams
  }

  /** `action=` of the current URL, "view" by default */
  get action() {
    return this.params.get('action') || (!this.navigated && this.pageContext.wgAction) || 'view'
  }

  /** The revision shown when it is not the latest one (`?oldid=`), else undefined */
  get oldRevisionId(): number | undefined {
    const oldid = revisionId(this.params.get('oldid'))
    if (oldid) return oldid
    if (this.revisionChanged) return undefined
    const { wgRevisionId, wgCurRevisionId } = this.pageContext
    return wgRevisionId && wgCurRevisionId && wgRevisionId !== wgCurRevisionId
      ? wgRevisionId
      : undefined
  }

  /** Revision to edit: on a comparison, use the right-hand side, not oldid. */
  async resolveEditRevision(): Promise<number | undefined> {
    const renderedDiff = !this.revisionChanged && revisionId(this.pageContext.wgDiffNewId)
    if (renderedDiff) return renderedDiff
    const diff = this.params.get('diff')
    if (!diff) return this.oldRevisionId

    const numeric = revisionId(diff)
    if (numeric) return numeric
    if (!this.revisionChanged) {
      const rendered = revisionId(this.pageContext.wgRevisionId)
      if (rendered) return rendered
    }
    // With a direction override the URL's oldid may not be the comparison base.
    const oldid = this.params.get('direction') ? undefined : revisionId(this.params.get('oldid'))
    if (diff === 'prev' && oldid) return oldid
    if (diff === 'cur' || diff === '0') return undefined
    if (diff === 'next' && oldid) {
      const { data } = await this.ctx.api.get<{ compare?: { torevid?: number } }>({
        action: 'compare',
        fromrev: oldid,
        torelative: 'next',
        prop: 'ids',
        formatversion: 2,
      })
      const compared = revisionId(data?.compare?.torevid)
      if (compared) return compared
    }
    // Do not silently open the latest revision if the right side cannot be identified.
    throw new Error(this.ctx.$('quickEditUI.unresolvedDiffRevision'))
  }

  get isMainPage(): boolean {
    // pageContext describes the page loaded first, not one reached by in-page navigation
    if (!this.navigated) return !!this.pageContext.wgIsMainPage
    return !!this.wikiTitle?.equals(this.ctx.wikiTitle.newMainPageTitle())
  }

  /** Whether the page can hold wikitext to edit (not special, not a virtual namespace) */
  get isEditable(): boolean {
    return !!this.wikiTitle && this.wikiTitle.getNamespaceId() >= 0
  }
}
