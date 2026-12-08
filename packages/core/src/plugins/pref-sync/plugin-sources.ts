/** Preferences that choose where plugin code comes from. An import never writes them. */
const SOURCE_KEYS = [
  'pluginStore.registries',
  'pluginStore.legacyRegistries',
  'pluginStore.registryMirror',
  'pluginStore.npmRegistry',
  'pluginStore.npmCdn',
]

export interface PluginEntry {
  registry: string
  id: string
}

/**
 * Keep an imported record from adding plugin sources: the JSON may come from a link someone
 * shared, and installed plugins run with the user's rights. Source preferences are dropped, and
 * only plugins from registries the user already has are taken. Local plugins from other sources
 * (npm, or a registry since removed) stay. Dropped keys and plugins are returned as `skipped`.
 */
export function withoutNewPluginSources(
  record: Record<string, unknown>,
  local: { registries: string[]; plugins: PluginEntry[] }
): { record: Record<string, unknown>; skipped: string[] } {
  const out = { ...record }
  const skipped: string[] = []
  for (const key of SOURCE_KEYS) {
    if (key in out) {
      delete out[key]
      skipped.push(key)
    }
  }
  const imported = out['pluginStore.plugins']
  if (Array.isArray(imported)) {
    const known = new Set(local.registries)
    const taken = imported.filter((p: PluginEntry) => known.has(p?.registry))
    for (const p of imported) {
      if (!taken.includes(p)) skipped.push(`pluginStore.plugins: ${p?.registry} ${p?.id}`)
    }
    const kept = local.plugins.filter((p) => !known.has(p.registry))
    out['pluginStore.plugins'] = [...kept, ...taken]
  }
  return { record: out, skipped }
}
