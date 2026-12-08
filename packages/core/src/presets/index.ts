import {
  lazy,
  QuickDiffService,
  QuickEditService,
  QuickMoveService,
  QuickPreviewService,
  QuickRedirectService,
  QuickUploadService,
  QuickUsageService,
  type PluginEntry,
  type Preset,
} from '@inpageedit/engine'

const toolbox = lazy(() => import('../plugins/toolbox'))
const preferencesUI = lazy(() => import('../plugins/preferences-ui'))
const quickEditUI = lazy(() => import('../plugins/quick-edit'))
const quickPreviewUI = lazy(() => import('../plugins/quick-preview'))
const quickDiffUI = lazy(() => import('../plugins/quick-diff'))
const quickMoveUI = lazy(() => import('../plugins/quick-move'))
const quickRedirectUI = lazy(() => import('../plugins/quick-redirect'))
const quickUsageUI = lazy(() => import('../plugins/quick-usage'))
const quickUploadUI = lazy(() => import('../plugins/quick-upload'))
const inArticleLinks = lazy(() => import('../plugins/in-article-links'))
const prefSync = lazy(() => import('../plugins/pref-sync'))
const analytics = lazy(() => import('../plugins/analytics'))
const debug = lazy(() => import('../plugins/debug'))

/** Editing essentials: quick edit with its preview and diff, and the settings panel. */
const ESSENTIALS: PluginEntry[] = [
  toolbox,
  preferencesUI,
  QuickEditService,
  quickEditUI,
  QuickPreviewService,
  quickPreviewUI,
  QuickDiffService,
  quickDiffUI,
  prefSync,
]

/** Everything official, as installed for one-click users. */
export const standard: Preset = {
  name: 'standard',
  title: 'presets.standard.title',
  description: 'presets.standard.description',
  plugins: [
    ...ESSENTIALS,
    QuickMoveService,
    quickMoveUI,
    QuickRedirectService,
    quickRedirectUI,
    QuickUsageService,
    quickUsageUI,
    QuickUploadService,
    quickUploadUI,
    inArticleLinks,
    analytics,
    ...(import.meta.env.DEV ? [debug] : []),
  ],
}

/** Quick edit (with preview and diff) and settings only. */
export const minimal: Preset = {
  name: 'minimal',
  title: 'presets.minimal.title',
  description: 'presets.minimal.description',
  plugins: [...ESSENTIALS],
}

export const OFFICIAL_PRESETS = [standard, minimal]
