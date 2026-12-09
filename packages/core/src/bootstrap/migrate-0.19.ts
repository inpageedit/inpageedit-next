import type { InPageEdit } from '@inpageedit/engine'
import { IDBPlus } from 'idb-plus'
import { Endpoints } from '../constants/endpoints'
import { pluginKey, PLUGINS_NAMESPACE } from '../plugins/market/prefs'

/** 0.19 keys whose namespace or name changed in 1.0. Other keys keep their "ns.key" form. */
export const LEGACY_KEY_MAP: Record<string, string> = {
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

/** The plugin store of 0.19 is the market in 1.0 */
const LEGACY_STORE_PREFIX = 'pluginStore.'

/** 0.19 keys with no 1.0 counterpart */
const DROPPED_KEYS = new Set(['pluginStore.cdnForNpm', 'i18n.index_url'])

/**
 * 0.19 used one literal summary for every edit; 1.0 summaries are templates, one per case.
 * The 0.19 default is left out so the 1.0 defaults (with the section and revision) apply.
 */
const LEGACY_SUMMARY_KEY = 'quickEdit.editSummary'
const LEGACY_SUMMARY_DEFAULT = '[IPE-NEXT] Quick edit'
const SUMMARY_KEYS = ['quickEdit.summary', 'quickEdit.summaryOldRevision']

/** `\{` is the only template escape: a literal `{` must be written `\{`, nothing else changes. */
const escapeTemplate = (text: string) => text.replace(/\{/g, '\\{')

/** Map one 0.19 record ("key" → value) to 1.0 storage keys. Keys without a namespace are dropped. */
export function mapLegacyPreferences(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith('_')) continue
    if (DROPPED_KEYS.has(key)) continue
    if (key === LEGACY_SUMMARY_KEY) {
      if (typeof value === 'string' && value !== LEGACY_SUMMARY_DEFAULT)
        for (const k of SUMMARY_KEYS) out[k] = escapeTemplate(value)
      continue
    }
    let mapped = LEGACY_KEY_MAP[key] ?? key
    if (mapped.startsWith(LEGACY_STORE_PREFIX))
      mapped = 'market.' + mapped.slice(LEGACY_STORE_PREFIX.length)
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
 * becomes the official identity; the others move to `market.legacyRegistries`, where the
 * market says they do not support 1.0 and checks them again for a v2 index.
 */
function migrateRegistries(out: Record<string, unknown>) {
  const toV2 = (url: unknown) => (OFFICIAL_V1.has(url) ? Endpoints.PLUGIN_REGISTRY_URL : url)
  const registries = out['market.registries']
  if (Array.isArray(registries)) {
    const official = registries.some((url) => OFFICIAL_V1.has(url))
    const legacy = registries.filter((url) => !OFFICIAL_V1.has(url))
    out['market.registries'] = official ? [Endpoints.PLUGIN_REGISTRY_URL] : []
    if (legacy.length) out['market.legacyRegistries'] = legacy
  }
  // One preference per installed plugin: `marketPlugins.<registry>#<id>`
  const plugins = out['market.plugins']
  delete out['market.plugins']
  if (Array.isArray(plugins)) {
    for (const p of plugins as { registry?: unknown; id?: unknown }[]) {
      const registry = toV2(p.registry)
      if (typeof registry !== 'string' || typeof p.id !== 'string') continue
      out[`${PLUGINS_NAMESPACE}.${pluginKey(registry, p.id)}`] = {}
    }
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
 * Delete an object store, which IndexedDB allows only in a version upgrade. Open connections
 * (idb-plus, other tabs) close on `versionchange` and reconnect lazily; while another tab blocks
 * the upgrade this waits, and an upgrade that fails leaves the store for the next startup.
 */
async function deleteStore(dbName: string, storeName: string): Promise<void> {
  const version = await new Promise<number>((resolve, reject) => {
    const req = indexedDB.open(dbName)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      req.result.close()
      resolve(req.result.version)
    }
  })
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(dbName, version + 1)
    req.onupgradeneeded = () => {
      if (req.result.objectStoreNames.contains(storeName)) req.result.deleteObjectStore(storeName)
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      req.result.close()
      resolve()
    }
  })
}

/**
 * One-time move of 0.19 preferences (IndexedDB "InPageEdit" / "preferences:<userId>") into the
 * 1.0 store. Values are checked against the 1.0 schemas when their plugin defines them;
 * the old store is deleted afterwards, so later startups find nothing to migrate.
 * Keep until the last 1.x release.
 *
 * Deleting loses nothing another wiki could still read: 0.19 itself keyed this store by user id
 * alone, so wikis sharing an origin already shared it.
 */
export function legacyPreferencesMigration(ctx: InPageEdit) {
  const logger = ctx.logger('MIGRATE_0_19')
  ctx.scope.ensure(async () => {
    if (typeof indexedDB === 'undefined') return
    const dbName = ctx.storage.namespace
    const storeName = `preferences:${ctx.wiki.userInfo.id}`
    if (!(await storeExists(dbName, storeName))) return
    const legacy = new IDBPlus<string, { value: unknown }>(dbName, storeName)
    const record: Record<string, unknown> = {}
    for await (const [key, entry] of legacy.entries()) record[key] = entry?.value
    if (Object.keys(record).length) {
      const mapped = mapLegacyPreferences(record)
      const current = ctx.preferences.exportStored()
      // Values the user already changed in 1.0 win over migrated ones
      for (const key of Object.keys(current)) delete mapped[key]
      const { skipped } = await ctx.preferences.importStored(mapped)
      logger.info('Migrated 0.19 preferences', { migrated: Object.keys(mapped).length, skipped })
    }
    await deleteStore(dbName, storeName)
  })
}
