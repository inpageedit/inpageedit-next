import { Schema, type SchemaOutput } from '@inpageedit/engine'

/** Registry format read by 1.0. v1 registries are for 0.19 and are not read. */
export const PLUGIN_STORE_REGISTRY_MANIFEST_VERSION = 2

// Registries are built from package.json files, so optional fields often arrive as `null`.
// Schemastery passes null and undefined through fields without `.required()`; the casts say so.
const nullish = <T>(schema: Schema<T>) => schema as Schema<T | null | undefined>
const optionalString = nullish(Schema.string())

/** How a self-hosted package loads (the v1 loader). */
export const PluginStorePackageLoaderSchema = Schema.object({
  kind: Schema.union(['autoload', 'module', 'umd', 'styles']).default('autoload'),
  entry: optionalString,
  styles: nullish(Schema.array(Schema.string())),
  main_export: optionalString,
})

/** `package.json#$ipe` of an npm package */
export const PluginStoreNpmManifestSchema = Schema.object({
  entry: Schema.string().required(),
  styles: nullish(Schema.array(Schema.string())),
})

export const PluginStorePackageSourceSchema = Schema.union([
  /** Published on npm: resolved and loaded through the configured npm registry and CDN */
  Schema.object({
    type: Schema.const('npm').required(),
    package: Schema.string().required(),
    /** Snapshot of `$ipe` at the listed `version`, for display; loading reads the resolved version */
    manifest: PluginStoreNpmManifestSchema.required(),
  }),
  /** Files hosted next to the registry, resolved against its `base_url` */
  Schema.object({
    type: Schema.const('files').required(),
    loader: PluginStorePackageLoaderSchema.required(),
  }),
])

export const PluginStorePackageSchema = Schema.object({
  id: Schema.string().required(),
  name: Schema.string().required(),
  version: Schema.string().required(),
  description: optionalString,
  author: optionalString,
  license: optionalString,
  homepage: optionalString,
  repository: optionalString,
  category: optionalString,
  /** Official or curated by the registry maintainers */
  verified: nullish(Schema.boolean()),
  /** Flagged by the maintainers; installing asks for confirmation */
  insecure: nullish(Schema.boolean()),
  deprecated: nullish(Schema.boolean()),
  /** npm downloads in the last month */
  downloads: nullish(Schema.number()),
  /** npm name; other plugins refer to it in peerDependencies */
  package_name: optionalString,
  peer_dependencies: nullish(Schema.dict(Schema.string())),
  source: PluginStorePackageSourceSchema.required(),
})

export const PluginStoreRegistrySchema = Schema.object({
  manifest_version: Schema.const(PLUGIN_STORE_REGISTRY_MANIFEST_VERSION).required(),
  name: Schema.string().required(),
  /** Base of `files` packages, relative to the registry URL */
  base_url: Schema.string().default('./'),
  homepage: optionalString,
  generated_at: optionalString,
  maintainers: nullish(
    Schema.array(
      Schema.object({
        name: Schema.string().required(),
        email: optionalString,
        url: optionalString,
      })
    )
  ),
  repository: nullish(
    Schema.object({ type: Schema.string().required(), url: Schema.string().required() })
  ),
  packages: Schema.array(PluginStorePackageSchema).required(),
})

export type PluginStorePackageLoader = SchemaOutput<typeof PluginStorePackageLoaderSchema>
export type PluginStoreNpmManifest = SchemaOutput<typeof PluginStoreNpmManifestSchema>
export type PluginStorePackageSource = SchemaOutput<typeof PluginStorePackageSourceSchema>
export type PluginStorePackage = SchemaOutput<typeof PluginStorePackageSchema>
export type PluginStoreRegistry = SchemaOutput<typeof PluginStoreRegistrySchema>

/** Resolve an entry/style path against the registry's `base_url`, itself relative to the registry URL. */
export function resolveResourceUrl(resource: string, baseUrl: string, registryUrl: string): string {
  if (/^https?:\/\//i.test(resource)) return resource
  const withSlash = (s: string) => (s.endsWith('/') ? s : s + '/')
  const base = new URL(withSlash(baseUrl), new URL(registryUrl, globalThis.location?.href)).href
  return new URL(resource, base).href
}
