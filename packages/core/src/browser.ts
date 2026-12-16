/**
 * Browser layer of InPageEdit: services and plugins for MediaWiki pages, and a factory that
 * assembles them. `index.ts` (the autoloader) uses it; other hosts (userscripts, embedded
 * webviews) can assemble their own instance from these parts.
 */
import { InPageEdit, LoggerLevel } from '@inpageedit/engine'
import { apiEndpointOf, bootstrapOf, type PageContext } from './bootstrap/page-context'
import { installRemotePreferences, type RemotePreferencesSource } from './bootstrap/remote-preferences'
import { legacyPreferencesMigration } from './bootstrap/migrate-0.19'
import { browserApiClientProvider, createPageApiClient } from './providers/api'
import { createBrowserStorageDriver } from './providers/storage'
import { DomService } from './services/mount'
import { ResourceLoaderService } from './services/resource-loader'
import { ModalService } from './services/modal'
import { ThemeService } from './services/theme'
import { CurrentPageService } from './services/current-page'
import './styles/index.scss'

export * from '@inpageedit/engine'
export * from './bootstrap/page-context'
export { installModuleQueue, type IPEModule } from './bootstrap/modules'
export { installRemotePreferences, type RemotePreferencesSource } from './bootstrap/remote-preferences'
export { installHmrRuntime } from './bootstrap/hmr'
export { Endpoints } from './constants/endpoints'
export { compareVersions, parseVersion } from './plugins/market/peer-deps'
export * from './providers/api'
export * from './providers/storage'
export * from './services/mount'
export * from './services/resource-loader'
export * from './services/modal'
export * from './services/theme'
export * from './services/current-page'
export * from './features'
export { OfficialFeatures } from './features/official'
export { withLocales } from './utils/locales'
export type * from './plugins/toolbox'
export type * from './plugins/quick-edit'
export type * from './plugins/preferences-ui'
export type * from './plugins/quick-preview'
export type * from './plugins/quick-diff'
export type * from './plugins/quick-move'
export type * from './plugins/quick-redirect'
export type * from './plugins/quick-usage'
export type * from './plugins/quick-upload'
export type * from './plugins/market'
export type * from './plugins/pref-sync'
export type * from './plugins/analytics'
// Type-only: a value export would pull the lazily loaded plugin into the main chunk
export type { InArticleLinksService, InArticleLink } from './plugins/in-article-links'

export const BROWSER_BUILTIN_SERVICES = ['dom', 'resourceLoader', 'modal', 'theme', 'currentPage']

export interface BrowserInPageEditOptions {
  page: PageContext
  remotePreferences?: RemotePreferencesSource
  logLevel?: LoggerLevel
  /** See {@link InPageEdit.previousVersion} */
  previousVersion?: string
}

/**
 * The market: `ipe.plugin(Market)`. Small; its runtime and UI load only once a plugin is
 * installed, the seasonal plugin is due, or a market tab opens.
 */
export { Market } from './plugins/market/entry'

/**
 * An instance with the browser services and nothing else. Install features and the store on it:
 * the autoloader installs `OfficialFeatures` and `Market`.
 */
export function createBrowserInPageEdit(options: BrowserInPageEditOptions): InPageEdit {
  const { page, remotePreferences } = options
  const ipe = new InPageEdit({
    api: {
      client: createPageApiClient(apiEndpointOf(page), InPageEdit.version),
      createClient: browserApiClientProvider,
    },
    storage: { driver: createBrowserStorageDriver(), namespace: 'InPageEdit' },
    bootstrap: { ...bootstrapOf(page), pageOrigin: location.origin },
    logLevel: options.logLevel ?? (import.meta.env.DEV ? LoggerLevel.debug : LoggerLevel.info),
    previousVersion: options.previousVersion,
    initializePreferences: remotePreferences
      ? (ctx, preferences) => installRemotePreferences(ctx, preferences, remotePreferences)
      : undefined,
  })
  ipe.plugin(DomService)
  ipe.plugin(ResourceLoaderService)
  ipe.plugin(ModalService)
  ipe.plugin(ThemeService)
  ipe.plugin(CurrentPageService, { page })
  ipe.markBuiltin(BROWSER_BUILTIN_SERVICES)
  ipe.inject(['preferences', 'storage', 'wiki'], legacyPreferencesMigration)
  return ipe
}
