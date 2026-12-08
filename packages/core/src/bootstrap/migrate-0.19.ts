import type { InPageEdit } from '@inpageedit/engine'
import { IDBPlus } from 'idb-plus'
import { Endpoints } from '../constants/endpoints'

/** 0.19 keys whose namespace or name changed in 1.0. Other keys keep their "ns.key" form. */
export const LEGACY_KEY_MAP: Record<string, string> = {
  'quickEdit.editSummary': 'quickEdit.summary',
  'quickEdit.editMinor': 'quickEdit.minor',
  'quickEdit.watchList': 'quickEdit.watchlist',
  'quickEdit.outSideClose': 'quickEditUI.outSideClose',
  'quickEdit.keyshortcut.save': 'quickEditUI.keyshortcutSave',
  'quickEdit.editFont': 'quickEditUI.editFont',
  toolboxAlwaysShow: 'toolbox.alwaysShow',
  theme: 'theme.theme',
  language: 'i18n.language',
  'quickPreview.keyshortcut': 'quickPreviewUI.keyshortcut',
  'quickDiff.keyshortcut': 'quickDiffUI.keyshortcut',
  'inArticleLinks.quickEdit.enable': 'inArticleLinks.quickEdit',
  'inArticleLinks.quickDiff.enable': 'inArticleLinks.quickDiff',
  'inArticleLinks.quickEdit.redlinks': 'inArticleLinks.redlinks',
}

/** 0.19 keys with no 1.0 counterpart */
const DROPPED_KEYS = new Set(['pluginStore.cdnForNpm'])

/** Map one 0.19 record ("key" → value) to 1.0 storage keys. Keys without a namespace are dropped. */
export function mapLegacyPreferences(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith('_')) continue
    if (DROPPED_KEYS.has(key)) continue
    const mapped = LEGACY_KEY_MAP[key] ?? key
    if (!mapped.includes('.')) continue
    out[mapped] = value
  }
  migrateRegistries(out)
  return out
}

const OFFICIAL_V1 = new Set<unknown>([
  Endpoints.PLUGIN_REGISTRY_V1_URL,
  Endpoints.PLUGIN_REGISTRY_V1_JSDELIVR_URL,
])

/**
 * 0.19 registries are all v1, which 1.0 does not read. The official one (on ipe.wiki or jsDelivr)
 * becomes the official identity; the others move to `pluginStore.legacyRegistries`, where the
 * store says they do not support 1.0 and checks them again for a v2 index.
 */
function migrateRegistries(out: Record<string, unknown>) {
  const toV2 = (url: unknown) => (OFFICIAL_V1.has(url) ? Endpoints.PLUGIN_REGISTRY_URL : url)
  const registries = out['pluginStore.registries']
  if (Array.isArray(registries)) {
    const official = registries.some((url) => OFFICIAL_V1.has(url))
    const legacy = registries.filter((url) => !OFFICIAL_V1.has(url))
    out['pluginStore.registries'] = official ? [Endpoints.PLUGIN_REGISTRY_URL] : []
    if (legacy.length) out['pluginStore.legacyRegistries'] = legacy
  }
  const plugins = out['pluginStore.plugins']
  if (Array.isArray(plugins)) {
    const seen = new Set<string>()
    out['pluginStore.plugins'] = plugins
      .map((p: { registry?: unknown; id?: unknown }) => ({ registry: toV2(p.registry), id: p.id }))
      .filter((p) => {
        const key = `${p.registry}\n${p.id}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
  }
}

async function storeExists(dbName: string, storeName: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = indexedDB.open(dbName)
    req.onerror = () => resolve(false)
    req.onupgradeneeded = () => {
      // The database did not exist: abort so we do not create an empty one.
      req.transaction?.abort()
      resolve(false)
    }
    req.onsuccess = () => {
      const exists = req.result.objectStoreNames.contains(storeName)
      req.result.close()
      resolve(exists)
    }
  })
}

/**
 * One-time move of 0.19 preferences (IndexedDB "InPageEdit" / "preferences:<userId>") into the
 * 1.0 store. Values are checked against the 1.0 schemas when their plugin defines them;
 * the old store is emptied afterwards. Keep until the last 1.x release.
 */
export function legacyPreferencesMigration(ctx: InPageEdit) {
  const logger = ctx.logger('MIGRATE_0_19')
  ctx.scope.ensure(async () => {
    if (typeof indexedDB === 'undefined') return
    const storeName = `preferences:${ctx.wiki.userInfo.id}`
    if (!(await storeExists(ctx.storage.namespace, storeName))) return
    const legacy = new IDBPlus<string, { value: unknown }>(ctx.storage.namespace, storeName)
    const record: Record<string, unknown> = {}
    for await (const [key, entry] of legacy.entries()) record[key] = entry?.value
    if (!Object.keys(record).length) return
    const mapped = mapLegacyPreferences(record)
    const current = ctx.preferences.exportStored()
    // Values the user already changed in 1.0 win over migrated ones
    for (const key of Object.keys(current)) delete mapped[key]
    const { skipped } = await ctx.preferences.importStored(mapped)
    await legacy.clear()
    logger.info('Migrated 0.19 preferences', { migrated: Object.keys(mapped).length, skipped })
  })
}
