/**
 * Browser layer of InPageEdit: services and plugins for MediaWiki pages, and a factory that
 * assembles them. `index.ts` (the autoloader) uses it; other hosts (userscripts, embedded
 * webviews) can assemble their own instance from these parts.
 */
import { InPageEdit, lazy, LoggerLevel } from '@inpageedit/engine'
import { apiEndpointOf, bootstrapOf, type PageContext } from './bootstrap/page-context'
import { legacyPreferencesMigration } from './bootstrap/migrate-0.19'
import { browserApiClientProvider, createPageApiClient } from './providers/api'
import { createBrowserStorageDriver } from './providers/storage'
import { DomService } from './services/mount'
import { ResourceLoaderService } from './services/resource-loader'
import { ModalService } from './services/modal'
import { ThemeService } from './services/theme'
import { CurrentPageService } from './services/current-page'
import { debugFeature, features } from './features'
import { withLocales } from './utils/locales'
import featuresEn from './features/locales/en.json'
import './styles/index.scss'

export * from '@inpageedit/engine'
export * from './bootstrap/page-context'
export { installModuleQueue, type IPEModule } from './bootstrap/modules'
export { installHmrRuntime } from './bootstrap/hmr'
export { Endpoints } from './constants/endpoints'
export { compareVersions, parseVersion } from './plugins/plugin-store/peer-deps'
export * from './providers/api'
export * from './providers/storage'
export * from './services/mount'
export * from './services/resource-loader'
export * from './services/modal'
export * from './services/theme'
export * from './services/current-page'
export * from './features'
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
export type * from './plugins/plugin-store'
export type * from './plugins/pref-sync'
export type * from './plugins/analytics'
// Type-only: a value export would pull the lazily loaded plugin into the main chunk
export type { InArticleLinksService, InArticleLink } from './plugins/in-article-links'

export const BROWSER_BUILTIN_SERVICES = ['dom', 'resourceLoader', 'modal', 'theme', 'currentPage']

export interface BrowserInPageEditOptions {
  page: PageContext
  logLevel?: LoggerLevel
  /** See {@link InPageEdit.previousVersion} */
  previousVersion?: string
  /**
   * Register the official features as switches, each installed while it is on. Default true.
   * Pass false to install only the features you pick: `ipe.plugin(features.quickEdit)`.
   */
  features?: boolean
  /** Install the plugin store. Default true. */
  pluginStore?: boolean
}

export function createBrowserInPageEdit(options: BrowserInPageEditOptions): InPageEdit {
  const { page } = options
  const ipe = new InPageEdit({
    api: {
      client: createPageApiClient(apiEndpointOf(page), InPageEdit.version),
      createClient: browserApiClientProvider,
    },
    storage: { driver: createBrowserStorageDriver(), namespace: 'InPageEdit' },
    bootstrap: bootstrapOf(page),
    logLevel: options.logLevel ?? (import.meta.env.DEV ? LoggerLevel.debug : LoggerLevel.info),
    previousVersion: options.previousVersion,
  })
  ipe.plugin(DomService)
  ipe.plugin(ResourceLoaderService)
  ipe.plugin(ModalService)
  ipe.plugin(ThemeService)
  ipe.plugin(CurrentPageService, { page })
  ipe.markBuiltin(BROWSER_BUILTIN_SERVICES)
  // Its own scope: a failed import must not cancel the root
  if (options.pluginStore !== false) ipe.plugin(lazy(() => import('./plugins/plugin-store')))
  ipe.inject(['preferences', 'storage', 'wiki'], legacyPreferencesMigration)
  ipe.inject(['i18n'], (ctx) => {
    ctx.i18n.define(
      'features',
      withLocales(
        featuresEn,
        import.meta.glob(['./features/locales/*.json', '!./features/locales/en.json'], {
          import: 'default',
        })
      )
    )
  })
  if (options.features !== false) {
    ipe.inject(['features'], (ctx) => {
      for (const feature of Object.values(features)) ctx.features.register(feature)
      if (import.meta.env.DEV) ctx.features.register(debugFeature)
    })
  }
  return ipe
}
