import { Schema, type SchemaOutput } from '@inpageedit/engine'

/** Registry format read by 1.0. v1 registries are for 0.19 and are not read. */
export const MARKET_REGISTRY_MANIFEST_VERSION = 2

// Registries are built from package.json files, so optional fields often arrive as `null`.
// Schemastery passes null and undefined through fields without `.required()`; the casts say so.
const nullish = <T>(schema: Schema<T>) => schema as Schema<T | null | undefined>
const optionalString = nullish(Schema.string())

/** How a self-hosted package loads (the v1 loader). */
export const MarketPackageLoaderSchema = Schema.object({
  kind: Schema.union(['autoload', 'module', 'umd', 'styles']).default('autoload'),
  entry: optionalString,
  styles: nullish(Schema.array(Schema.string())),
  main_export: optionalString,
})

/** `package.json#$ipe` of an npm package */
export const MarketNpmManifestSchema = Schema.object({
  entry: Schema.string().required(),
  styles: nullish(Schema.array(Schema.string())),
})

export const MarketPackageSourceSchema = Schema.union([
  /** Published on npm: resolved and loaded through the configured npm registry and CDN */
  Schema.object({
    type: Schema.const('npm').required(),
    package: Schema.string().required(),
    /** Snapshot of `$ipe` at the listed `version`, for display; loading reads the resolved version */
    manifest: MarketNpmManifestSchema.required(),
  }),
  /** Files hosted next to the registry, resolved against its `base_url` */
  Schema.object({
    type: Schema.const('files').required(),
    loader: MarketPackageLoaderSchema.required(),
  }),
])

export const MarketPackageSchema = Schema.object({
  id: Schema.string().required(),
  name: Schema.string().required(),
  version: Schema.string().required(),
  description: optionalString,
  author: optionalString,
  /** Names from package.json `contributors`; shown after the author */
  contributors: nullish(Schema.array(Schema.string())),
  license: optionalString,
  homepage: optionalString,
  repository: optionalString,
  /** First of `categories`, kept for 1.0.x cores that read only one */
  category: optionalString,
  /** All of `$ipe.categories`, in order */
  categories: nullish(Schema.array(Schema.string())),
  /** `$ipe.i18n`: localized `name` and `description`, by locale */
  i18n: nullish(Schema.dict(Schema.object({ name: optionalString, description: optionalString }))),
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
  source: MarketPackageSourceSchema.required(),
})

export const MarketRegistrySchema = Schema.object({
  manifest_version: Schema.const(MARKET_REGISTRY_MANIFEST_VERSION).required(),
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
  packages: Schema.array(MarketPackageSchema).required(),
})

export type MarketPackageLoader = SchemaOutput<typeof MarketPackageLoaderSchema>
export type MarketNpmManifest = SchemaOutput<typeof MarketNpmManifestSchema>
export type MarketPackageSource = SchemaOutput<typeof MarketPackageSourceSchema>
export type MarketPackage = SchemaOutput<typeof MarketPackageSchema>
export type MarketRegistry = SchemaOutput<typeof MarketRegistrySchema>

/** Resolve an entry/style path against the registry's `base_url`, itself relative to the registry URL. */
export function resolveResourceUrl(resource: string, baseUrl: string, registryUrl: string): string {
  if (/^https?:\/\//i.test(resource)) return resource
  const withSlash = (s: string) => (s.endsWith('/') ? s : s + '/')
  const base = new URL(withSlash(baseUrl), new URL(registryUrl, globalThis.location?.href)).href
  return new URL(resource, base).href
}
