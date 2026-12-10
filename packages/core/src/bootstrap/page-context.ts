import type { WikiBootstrap } from '@inpageedit/engine'

/**
 * A snapshot of `mw.config`, read once at startup. Page facts (wgPageName, wgUserName…) come
 * from the inline `RLCONF`, but site facts (wgServer, wgScriptPath, wgArticlePath,
 * wgUserLanguage…) from the startup module, or from mediawiki.base on MediaWiki 1.45+, so
 * `window.RLCONF` alone is not enough: the autoloader reads `mw.config` once they are set.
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
  /** Right-hand revision on a diff, including diff-only pages. */
  wgDiffNewId?: number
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

export class MissingPageContextError extends Error {
  readonly name = 'MissingPageContextError'
  constructor() {
    super('[InPageEdit] mw.config has no wgServer: InPageEdit only runs on MediaWiki pages.')
  }
}

export function readPageContext(
  source: Record<string, unknown> | undefined = (window as any).mw?.config?.get()
): PageContext {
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
