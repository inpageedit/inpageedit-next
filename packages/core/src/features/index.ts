import {
  defineFeature,
  lazy,
  QuickDiffService,
  QuickEditService,
  QuickMoveService,
  QuickPreviewService,
  QuickRedirectService,
  QuickUploadService,
  QuickUsageService,
  type Feature,
} from '@inpageedit/engine'

/**
 * The official features, each a plugin that installs its logic service and its lazily loaded UI.
 * The autoloader registers them all as switches; SDK hosts and plugin packs install them directly:
 * `ctx.plugin(features.quickEdit)`. Reuse these objects: Cordis deduplicates plugins by identity.
 */
const feature = (name: string, plugins: Feature['plugins'], required?: boolean) =>
  defineFeature({
    name,
    title: `features.${name}.title`,
    description: `features.${name}.description`,
    required,
    plugins,
  })

export const features = {
  toolbox: feature('toolbox', [lazy(() => import('../plugins/toolbox'))], true),
  preferencesUI: feature('preferencesUI', [lazy(() => import('../plugins/preferences-ui'))], true),
  quickEdit: feature('quickEdit', [QuickEditService, lazy(() => import('../plugins/quick-edit'))]),
  quickPreview: feature('quickPreview', [
    QuickPreviewService,
    lazy(() => import('../plugins/quick-preview')),
  ]),
  quickDiff: feature('quickDiff', [QuickDiffService, lazy(() => import('../plugins/quick-diff'))]),
  quickMove: feature('quickMove', [QuickMoveService, lazy(() => import('../plugins/quick-move'))]),
  quickRedirect: feature('quickRedirect', [
    QuickRedirectService,
    lazy(() => import('../plugins/quick-redirect')),
  ]),
  quickUsage: feature('quickUsage', [
    QuickUsageService,
    lazy(() => import('../plugins/quick-usage')),
  ]),
  quickUpload: feature('quickUpload', [
    QuickUploadService,
    lazy(() => import('../plugins/quick-upload')),
  ]),
  inArticleLinks: feature('inArticleLinks', [lazy(() => import('../plugins/in-article-links'))]),
  prefSync: feature('prefSync', [lazy(() => import('../plugins/pref-sync'))]),
  analytics: feature('analytics', [lazy(() => import('../plugins/analytics'))]),
}

/** Development only: the debug panel */
export const debugFeature = feature('debug', [lazy(() => import('../plugins/debug'))])
