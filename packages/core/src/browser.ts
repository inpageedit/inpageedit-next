/**
 * Browser layer of InPageEdit: services and plugins for MediaWiki pages, and a factory that
 * assembles them. `index.ts` (the autoloader) uses it; other hosts (userscripts, embedded
 * webviews) can assemble their own instance from these parts.
 */
import { InPageEdit, LoggerLevel } from '@inpageedit/engine'
import { apiEndpointOf, bootstrapOf, type PageContext } from './bootstrap/page-context'
import { legacyPreferencesMigration } from './bootstrap/migrate-0.19'
import { browserApiClientProvider, createPageApiClient } from './providers/api'
import { createBrowserStorageDriver } from './providers/storage'
import { DomService } from './services/mount'
import { ResourceLoaderService } from './services/resource-loader'
import { ModalService } from './services/modal'
import { ThemeService } from './services/theme'
import { CurrentPageService } from './services/current-page'
import { OFFICIAL_PRESETS } from './presets'
import { withLocales } from './utils/locales'
import presetsEn from './presets/locales/en.json'
import './styles/index.scss'

export * from '@inpageedit/engine'
export * from './bootstrap/page-context'
export type { IPEModule } from './bootstrap/modules'
export * from './providers/api'
export * from './providers/storage'
export * from './services/mount'
export * from './services/resource-loader'
export * from './services/modal'
export * from './services/theme'
export * from './services/current-page'
export * from './presets'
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
  // Installed plugins stack on top of whichever preset is active, so the store is not part of one.
  // Load it in its own scope: a failed import must not cancel the root, and nothing is installed
  // once the instance is disposed.
  ipe.inject([], (ctx) => {
    ctx.scope.ensure(async () => {
      const { default: pluginStore } = await import('./plugins/plugin-store')
      if (ctx.scope.isActive) ctx.plugin(pluginStore)
    })
  })
  ipe.inject(['preferences', 'storage', 'wiki'], legacyPreferencesMigration)
  ipe.inject(['preset', 'i18n'], (ctx) => {
    ctx.i18n.define(
      'presets',
      withLocales(
        presetsEn,
        import.meta.glob(['./presets/locales/*.json', '!./presets/locales/en.json'], {
          import: 'default',
        })
      )
    )
    for (const preset of OFFICIAL_PRESETS) ctx.preset.register(preset)
  })
  return ipe
}
