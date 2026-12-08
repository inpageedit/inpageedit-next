import { z } from '@inpageedit/engine'

/** Registry format read by 1.0. v1 registries are for 0.19 and are not read. */
export const PLUGIN_STORE_REGISTRY_MANIFEST_VERSION = 2

// Registries are built from package.json files, so optional fields often arrive as `null`.
const optionalString = z.string().nullish()

/** How a self-hosted package loads (the v1 loader). */
export const PluginStorePackageLoaderSchema = z.object({
  kind: z.enum(['autoload', 'module', 'umd', 'styles']).default('autoload'),
  entry: optionalString,
  styles: z.array(z.string()).nullish(),
  main_export: optionalString,
})

/** `package.json#$ipe` of an npm package */
export const PluginStoreNpmManifestSchema = z.object({
  entry: z.string(),
  styles: z.array(z.string()).nullish(),
})

export const PluginStorePackageSourceSchema = z.discriminatedUnion('type', [
  /** Published on npm: resolved and loaded through the configured npm registry and CDN */
  z.object({
    type: z.literal('npm'),
    package: z.string(),
    /** Snapshot of `$ipe` at the listed `version`, for display; loading reads the resolved version */
    manifest: PluginStoreNpmManifestSchema,
  }),
  /** Files hosted next to the registry, resolved against its `base_url` */
  z.object({ type: z.literal('files'), loader: PluginStorePackageLoaderSchema }),
])

export const PluginStorePackageSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  description: optionalString,
  author: optionalString,
  license: optionalString,
  homepage: optionalString,
  repository: optionalString,
  category: optionalString,
  /** Official or curated by the registry maintainers */
  verified: z.boolean().nullish(),
  /** Flagged by the maintainers; installing asks for confirmation */
  insecure: z.boolean().nullish(),
  deprecated: z.boolean().nullish(),
  /** npm downloads in the last month */
  downloads: z.number().nullish(),
  /** npm name; other plugins refer to it in peerDependencies */
  package_name: optionalString,
  peer_dependencies: z.record(z.string(), z.string()).nullish(),
  source: PluginStorePackageSourceSchema,
})

export const PluginStoreRegistrySchema = z.object({
  manifest_version: z.literal(PLUGIN_STORE_REGISTRY_MANIFEST_VERSION),
  name: z.string(),
  /** Base of `files` packages, relative to the registry URL */
  base_url: z.string().default('./'),
  homepage: optionalString,
  generated_at: optionalString,
  maintainers: z
    .array(z.object({ name: z.string(), email: optionalString, url: optionalString }))
    .nullish(),
  repository: z.object({ type: z.string(), url: z.string() }).nullish(),
  packages: z.array(PluginStorePackageSchema),
})

export type PluginStorePackageLoader = z.output<typeof PluginStorePackageLoaderSchema>
export type PluginStoreNpmManifest = z.output<typeof PluginStoreNpmManifestSchema>
export type PluginStorePackageSource = z.output<typeof PluginStorePackageSourceSchema>
export type PluginStorePackage = z.output<typeof PluginStorePackageSchema>
export type PluginStoreRegistry = z.output<typeof PluginStoreRegistrySchema>

/** Resolve an entry/style path against the registry's `base_url`, itself relative to the registry URL. */
export function resolveResourceUrl(resource: string, baseUrl: string, registryUrl: string): string {
  if (/^https?:\/\//i.test(resource)) return resource
  const withSlash = (s: string) => (s.endsWith('/') ? s : s + '/')
  const base = new URL(withSlash(baseUrl), new URL(registryUrl, globalThis.location?.href)).href
  return new URL(resource, base).href
}
