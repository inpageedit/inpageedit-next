import type { InPageEdit } from '@inpageedit/engine'
import {
  AnalyticsFeature,
  DebugFeature,
  InArticleLinksFeature,
  PreferencesUIFeature,
  PrefSyncFeature,
  QuickDiffFeature,
  QuickEditFeature,
  QuickMoveFeature,
  QuickPreviewFeature,
  QuickRedirectFeature,
  QuickUploadFeature,
  QuickUsageFeature,
  ToolboxFeature,
  type Feature,
} from './index'

/** Always on: the settings panel and its entry point are the way back to every other switch */
const REQUIRED = new Set<Feature>([ToolboxFeature, PreferencesUIFeature])

/**
 * Every official feature as a loader entry (group "builtin"), switchable in the market. The
 * autoloader installs this; SDK hosts that pick their own features leave it out.
 */
export const OfficialFeatures = {
  name: 'OfficialFeatures',
  inject: ['loader'],
  apply(ctx: InPageEdit) {
    for (const feature of [
      ToolboxFeature,
      PreferencesUIFeature,
      QuickEditFeature,
      QuickPreviewFeature,
      QuickDiffFeature,
      QuickMoveFeature,
      QuickRedirectFeature,
      QuickUsageFeature,
      QuickUploadFeature,
      InArticleLinksFeature,
      PrefSyncFeature,
      AnalyticsFeature,
      ...(import.meta.env.DEV ? [DebugFeature] : []),
    ]) {
      ctx.loader.add({
        id: feature.name,
        plugin: feature,
        // The market shows these and ships their text, so it stays out of the startup bundle
        title: `market.features.${feature.name}.title`,
        description: `market.features.${feature.name}.description`,
        required: REQUIRED.has(feature),
        group: 'builtin',
      })
    }
  },
}
