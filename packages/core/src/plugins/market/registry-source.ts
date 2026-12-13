import type { MarketRegistry } from './schema'

const MIRROR = 'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json'

/** Use our published mirror only for the default official index, not an explicit override. */
export async function loadRegistryFromSource(
  primaryUrl: string,
  useOfficialFallback: boolean,
  load: (url: string) => Promise<MarketRegistry>
): Promise<MarketRegistry> {
  try {
    return await load(primaryUrl)
  } catch (error) {
    if (!useOfficialFallback) throw error
    const registry = await load(MIRROR)
    // Keep relative plugin files on the same publication as the manifest, even from cache.
    return { ...registry, base_url: new URL(registry.base_url, MIRROR).href }
  }
}
