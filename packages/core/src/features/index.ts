import {
  lazy,
  QuickDiffService,
  QuickEditService,
  QuickMoveService,
  QuickPreviewService,
  QuickRedirectService,
  QuickUploadService,
  QuickUsageService,
  type InPageEdit,
  type IPEPlugin,
} from '@inpageedit/engine'

/** A feature: its logic services and lazily loaded UI, installed and disposed together */
export interface Feature {
  /** Also its loader id */
  name: string
  apply(ctx: InPageEdit): void
}

/**
 * The official features, one export each, so a bundle keeps only those it installs:
 * `ipe.plugin(QuickEditFeature)`. Every definition stays a single `#__PURE__` call with no other
 * call in its arguments; anything else at the top level of this module defeats tree-shaking.
 * Reuse these objects: Cordis deduplicates plugins by identity.
 */
function feature(name: string, services: IPEPlugin[], ui: () => Promise<unknown>): Feature {
  const plugins = [...services, lazy(ui as any)]
  return {
    name,
    apply(ctx) {
      for (const plugin of plugins) ctx.plugin(plugin as any)
    },
  }
}

export const ToolboxFeature = /*#__PURE__*/ feature(
  'toolbox',
  [],
  () => import('../plugins/toolbox')
)
export const PreferencesUIFeature = /*#__PURE__*/ feature(
  'preferencesUI',
  [],
  () => import('../plugins/preferences-ui')
)
export const QuickEditFeature = /*#__PURE__*/ feature(
  'quickEdit',
  [QuickEditService],
  () => import('../plugins/quick-edit')
)
export const QuickPreviewFeature = /*#__PURE__*/ feature(
  'quickPreview',
  [QuickPreviewService],
  () => import('../plugins/quick-preview')
)
export const QuickDiffFeature = /*#__PURE__*/ feature(
  'quickDiff',
  [QuickDiffService],
  () => import('../plugins/quick-diff')
)
export const QuickMoveFeature = /*#__PURE__*/ feature(
  'quickMove',
  [
    QuickMoveService,
    // Checked by default, as on Special:MovePage; the engine alone keeps them off, as action=move.
    // Registered here, before user modules run, not in the lazy UI: the latest default layer wins,
    // and a site's setDefaults must win over this one.
    {
      name: 'quick-move-defaults',
      inject: ['preferences'],
      apply: (ctx: InPageEdit) =>
        void ctx.preferences.setDefaults('quickMove', { movetalk: true, movesubpages: true }),
    },
  ],
  () => import('../plugins/quick-move')
)
export const QuickRedirectFeature = /*#__PURE__*/ feature(
  'quickRedirect',
  [QuickRedirectService],
  () => import('../plugins/quick-redirect')
)
export const QuickUsageFeature = /*#__PURE__*/ feature(
  'quickUsage',
  [QuickUsageService],
  () => import('../plugins/quick-usage')
)
export const QuickUploadFeature = /*#__PURE__*/ feature(
  'quickUpload',
  [QuickUploadService],
  () => import('../plugins/quick-upload')
)
export const InArticleLinksFeature = /*#__PURE__*/ feature(
  'inArticleLinks',
  [],
  () => import('../plugins/in-article-links')
)
export const PrefSyncFeature = /*#__PURE__*/ feature(
  'prefSync',
  [],
  () => import('../plugins/pref-sync')
)
export const AnalyticsFeature = /*#__PURE__*/ feature(
  'analytics',
  [],
  () => import('../plugins/analytics')
)
/** Development tools; the autoloader registers it in dev builds only */
export const DebugFeature = /*#__PURE__*/ feature('debug', [], () => import('../plugins/debug'))
