import type { WikiBootstrap } from '@inpageedit/engine'

/**
 * The page facts MediaWiki inlines into every page as `window.RLCONF` (the initial
 * `mw.config` values). Read once at startup; IPE does not otherwise touch `mw`.
 */
export interface PageContext {
  wgServer: string
  wgScriptPath: string
  wgArticlePath: string
  wgPageName: string
  wgNamespaceNumber: number
  wgArticleId: number
  wgRevisionId: number
  wgCurRevisionId: number
  wgAction: string
  wgIsArticle: boolean
  wgIsMainPage?: boolean
  wgUserId: number | null
  wgUserName: string | null
  wgUserLanguage: string
  wgContentLanguage: string
  wgCanonicalSpecialPageName?: string | false
  [key: string]: unknown
}

declare global {
  interface Window {
    RLCONF?: Record<string, unknown>
  }
}

export class MissingPageContextError extends Error {
  readonly name = 'MissingPageContextError'
  constructor() {
    super('[InPageEdit] window.RLCONF not found: InPageEdit only runs on MediaWiki pages.')
  }
}

export function readPageContext(source = window.RLCONF): PageContext {
  if (!source || typeof source !== 'object' || typeof source.wgServer !== 'string') {
    throw new MissingPageContextError()
  }
  return Object.freeze({ ...source }) as PageContext
}

/** "//example.org" → "https://example.org" using the page protocol */
export function absoluteServer(server: string, protocol = location.protocol): string {
  return server.startsWith('//') ? `${protocol}${server}` : server
}

export function apiEndpointOf(page: PageContext): string {
  return `${absoluteServer(page.wgServer)}${page.wgScriptPath}/api.php`
}

export function bootstrapOf(page: PageContext): WikiBootstrap {
  return {
    user: { id: page.wgUserId ?? 0, name: page.wgUserName ?? null },
    userLanguage: page.wgUserLanguage,
  }
}
