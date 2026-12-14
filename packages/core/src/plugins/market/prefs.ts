import type { InPageEdit } from '@inpageedit/engine'
import { Endpoints } from '../../constants/endpoints'

/**
 * What both the market entry (always loaded) and its runtime need. Keep it small and free of
 * runtime imports: the entry ships in the startup bundle.
 */

// Plain concatenation: `new URL` would percent-encode the `{…}` placeholders of the CDN template
export const DEV_MOCK = (path: string) => `${globalThis.location?.origin}${path}`
/** Identity of the official index: installed plugins record it, whichever mirror serves it. */
export const OFFICIAL_REGISTRY = import.meta.env.DEV
  ? DEV_MOCK('/src/__mock__/plugin-registry/registry.v2.json')
  : Endpoints.PLUGIN_REGISTRY_URL

/** `registry` of plugins installed straight from npm; their `id` is the package name. */
export const NPM_SOURCE = 'npm:'

/**
 * Installed plugins, one preference each so sites can preinstall and code can lock them one by
 * one: `marketPlugins.<registry>#<id>`. `{ range? }` installed, `false` removed by the user (over
 * a site default), absent not installed. Whether it runs is its loader switch.
 */
export const PLUGINS_NAMESPACE = 'marketPlugins'

export interface InstalledValue {
  /** npm packages: the versions followed (caret of the installed version) */
  range?: string
}

export const pluginKey = (registry: string, id: string) => `${registry}#${id}`

/** Ids never contain `#`; registry URLs may, so split at the last one */
export function parsePluginKey(key: string): { registry: string; id: string } | undefined {
  const cut = key.lastIndexOf('#')
  if (cut <= 0 || cut === key.length - 1) return
  return { registry: key.slice(0, cut), id: key.slice(cut + 1) }
}

export const isInstalledValue = (value: unknown): value is InstalledValue =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/** Installed plugins from every layer: user values, site defaults and locks */
export function readInstalled(ctx: InPageEdit) {
  return Object.entries(ctx.preferences.getAll(PLUGINS_NAMESPACE)).flatMap(([key, value]) => {
    const where = parsePluginKey(key)
    return where && isInstalledValue(value) ? [{ ...where, range: value.range }] : []
  })
}

/** Flags database of the market (shared by the entry and the runtime) */
export const FLAGS_DB = 'market'

/**
 * The yearly April Fools' plugin of the official index: loaded for the day only, unless the user
 * dismissed it this year or `loader.seasonal` is off. Dates are the user's own.
 */
export function seasonalToday(now = new Date()) {
  if (now.getMonth() !== 3 || now.getDate() !== 1) return
  const year = now.getFullYear()
  return { id: `april-fool-${year}`, flag: `april-fool/${year}` }
}

/** Off only by code: `setDefaults('loader', { seasonal: false })` or a lock */
export const seasonalAllowed = (ctx: InPageEdit) =>
  ctx.preferences.get('loader', 'seasonal') !== false
