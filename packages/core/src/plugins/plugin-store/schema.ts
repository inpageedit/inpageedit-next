import { z } from '@inpageedit/engine'

export const PLUGIN_STORE_REGISTRY_MANIFEST_VERSION = 1

// Registries are built from package.json files, so optional fields often arrive as `null`.
const optionalString = z.string().nullish()

export const PluginStorePackageLoaderSchema = z.object({
  kind: z.enum(['autoload', 'module', 'umd', 'styles']).default('autoload'),
  entry: optionalString,
  styles: z.array(z.string()).nullish(),
  main_export: optionalString,
})

export const PluginStorePackageSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  description: optionalString,
  author: optionalString,
  license: optionalString,
  categories: z.array(z.string()).nullish(),
  /** npm name from the plugin's package.json; other plugins refer to it in peerDependencies */
  package_name: optionalString,
  /** `peerDependencies` of the plugin's package.json */
  peer_dependencies: z.record(z.string(), z.string()).nullish(),
  loader: PluginStorePackageLoaderSchema,
})

export const PluginStoreRegistrySchema = z.object({
  manifest_version: z.number().min(PLUGIN_STORE_REGISTRY_MANIFEST_VERSION),
  name: z.string(),
  base_url: z.string(),
  homepage: optionalString,
  last_modified: optionalString,
  maintainers: z
    .array(z.object({ name: z.string(), email: optionalString, url: optionalString }))
    .nullish(),
  repository: z.object({ type: z.string(), url: z.string() }).nullish(),
  packages: z.array(PluginStorePackageSchema),
})

export type PluginStorePackageLoader = z.output<typeof PluginStorePackageLoaderSchema>
export type PluginStorePackage = z.output<typeof PluginStorePackageSchema>
export type PluginStoreRegistry = z.output<typeof PluginStoreRegistrySchema>

/** Resolve an entry/style path against the registry's `base_url`, itself relative to the registry URL. */
export function resolveResourceUrl(resource: string, baseUrl: string, registryUrl: string): string {
  if (/^https?:\/\//i.test(resource)) return resource
  const withSlash = (s: string) => (s.endsWith('/') ? s : s + '/')
  const base = new URL(withSlash(baseUrl), new URL(registryUrl, globalThis.location?.href)).href
  return new URL(resource, base).href
}
