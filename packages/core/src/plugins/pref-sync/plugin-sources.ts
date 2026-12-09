import { parsePluginKey, pluginKey, PLUGINS_NAMESPACE } from '../market/prefs'

/** Preferences that choose where plugin code comes from. An import never writes them. */
const SOURCE_KEYS = [
  'market.registries',
  'market.legacyRegistries',
  'market.registryMirror',
  'market.npmRegistry',
  'market.npmCdn',
]

const PREFIX = `${PLUGINS_NAMESPACE}.`

/**
 * Keep an imported record from adding plugin sources: the JSON may come from a link someone
 * shared, and installed plugins run with the user's rights. Source preferences are dropped, and
 * only plugins from registries the user already has are taken; plugins installed here stay as
 * they are. Dropped keys are returned as `skipped`.
 */
export function withoutNewPluginSources(
  record: Record<string, unknown>,
  local: { registries: string[] }
): { record: Record<string, unknown>; skipped: string[] } {
  const out = { ...record }
  const skipped: string[] = []
  for (const key of SOURCE_KEYS) {
    if (key in out) {
      delete out[key]
      skipped.push(key)
    }
  }
  // Backups of the 1.0 alphas list the installed plugins in one array
  const legacy = out['market.plugins']
  delete out['market.plugins']
  if (Array.isArray(legacy)) {
    for (const p of legacy) {
      if (typeof p?.registry !== 'string' || typeof p?.id !== 'string') continue
      out[PREFIX + pluginKey(p.registry, p.id)] ??= p.range ? { range: p.range } : {}
    }
  }
  const known = new Set(local.registries)
  for (const key of Object.keys(out)) {
    if (!key.startsWith(PREFIX)) continue
    const where = parsePluginKey(key.slice(PREFIX.length))
    if (!where || !known.has(where.registry)) {
      delete out[key]
      skipped.push(key)
    }
  }
  return { record: out, skipped }
}
