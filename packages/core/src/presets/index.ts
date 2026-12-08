import { lazy, QuickEditService, type Preset } from '@inpageedit/engine'

const toolbox = lazy(() => import('../plugins/toolbox'))
const preferencesUI = lazy(() => import('../plugins/preferences-ui'))
const quickEditUI = lazy(() => import('../plugins/quick-edit'))

/** Everything official, as installed for one-click users. */
export const standard: Preset = {
  name: 'standard',
  title: 'presets.standard.title',
  description: 'presets.standard.description',
  plugins: [toolbox, preferencesUI, QuickEditService, quickEditUI],
}

/** Quick edit and settings only. */
export const minimal: Preset = {
  name: 'minimal',
  title: 'presets.minimal.title',
  description: 'presets.minimal.description',
  plugins: [toolbox, preferencesUI, QuickEditService, quickEditUI],
}

export const OFFICIAL_PRESETS = [standard, minimal]
