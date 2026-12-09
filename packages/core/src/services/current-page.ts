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
  static inject = ['wikiTitle']

  url = new URL(location.href)
  wikiTitle: IWikiTitle | null = null
  /** Facts MediaWiki rendered this page with (mw.config at startup). Not updated by SPA navigation. */
  readonly pageContext: PageContext
  /**
   * Set once the URL shows another page than the one MediaWiki rendered. From then on `pageContext`
   * describes the wrong page: never fall back to `pageContext` for per-page facts.
   */
  private navigated = false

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
    const samePage =
      prev.pathname === next.pathname &&
      prev.searchParams.get('title') === next.searchParams.get('title') &&
      prev.searchParams.get('curid') === next.searchParams.get('curid')
    if (samePage) return
    this.navigated = true
    this.wikiTitle = this.ctx.wikiTitle.parseWikiLink(next)?.title ?? null
    this.ctx.emit('current-page/changed')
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
    const oldid = Number(this.params.get('oldid'))
    if (oldid > 0) return oldid
    if (this.navigated) return undefined
    const { wgRevisionId, wgCurRevisionId } = this.pageContext
    return wgRevisionId && wgCurRevisionId && wgRevisionId !== wgCurRevisionId
      ? wgRevisionId
      : undefined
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
