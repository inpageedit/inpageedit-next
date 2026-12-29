import { compareVersions, parseVersion, satisfies } from './peer-deps'
import { personName } from './people'

/** `package.json#$ipe`: how the store loads an npm package. */
export interface IPEPackageManifest {
  /** ESM module whose default export is the Cordis plugin, relative to the package root */
  entry: string
  styles?: string[]
  categories?: string[]
  /** Localized `name` and `description`, by locale */
  i18n?: Record<string, { name?: string; description?: string }>
}

/** An npm plugin resolved to one version. Reading it runs none of the plugin's code. */
export interface NpmPluginInfo {
  name: string
  version: string
  manifest: IPEPackageManifest
  description?: string
  author?: string
  contributors?: string[]
  license?: string
  homepage?: string
  repository?: string
  peerDependencies?: Record<string, string>
  categories?: string[]
  i18n?: IPEPackageManifest['i18n']
  /** Newest stable version, when it is newer than `version` but outside the followed range */
  upgrade?: string
}

export class NpmPluginError extends Error {
  readonly name = 'NpmPluginError'
  constructor(
    readonly code: 'invalid-name' | 'not-found' | 'no-version' | 'not-a-plugin' | 'http',
    message: string
  ) {
    super(message)
  }
}

const NAME_RE = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/

/** `name`, `name@range`, `@scope/name@range` → parts; the range is absent when not given. */
export function parseNpmSpec(spec: string): { name: string; range?: string } {
  const trimmed = spec.trim()
  const at = trimmed.indexOf('@', 1)
  const name = at === -1 ? trimmed : trimmed.slice(0, at)
  const range = at === -1 ? undefined : trimmed.slice(at + 1).trim() || undefined
  if (!NAME_RE.test(name)) throw new NpmPluginError('invalid-name', `Invalid package name: ${name}`)
  return { name, range }
}

/** The range an install follows: same major (same minor for 0.x), i.e. npm's caret. */
export const followRange = (version: string) => `^${version}`

/** Highest version satisfying `range`. Callers filter out deprecated versions first. */
export function maxSatisfying(versions: string[], range: string): string | undefined {
  let best: string | undefined
  for (const version of versions) {
    if (!satisfies(version, range)) continue
    if (!best || compareVersions(parseVersion(version)!, parseVersion(best)!) > 0) best = version
  }
  return best
}

/** Fill `{name}`, `{version}`, `{path}` in a CDN template. */
export function npmFileUrl(template: string, name: string, version: string, path: string) {
  return template
    .replaceAll('{name}', name)
    .replaceAll('{version}', version)
    .replaceAll('{path}', path.replace(/^\.?\//, ''))
}

interface Packument {
  'dist-tags'?: Record<string, string>
  versions?: Record<string, { deprecated?: string; peerDependencies?: Record<string, string> }>
}

const urlOf = (r: unknown) => (typeof r === 'string' ? r : (r as { url?: string } | undefined)?.url)

/**
 * Resolve `name@range` against an npm registry, then read that version's package.json from the
 * CDN. Without a range, the `latest` dist-tag is used. Throws {@link NpmPluginError}.
 */
export async function resolveNpmPlugin(options: {
  name: string
  range?: string
  registry: string
  cdn: string
  fetch?: typeof fetch
}): Promise<NpmPluginInfo> {
  const { name, registry, cdn } = options
  const fetcher = options.fetch ?? ((i, init) => globalThis.fetch(i, init))
  const packumentUrl = `${registry.replace(/\/$/, '')}/${name.replaceAll('/', '%2f')}`
  const res = await fetcher(packumentUrl, {
    headers: { accept: 'application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8' },
  })
  if (res.status === 404) throw new NpmPluginError('not-found', `${name} is not on npm`)
  if (!res.ok) throw new NpmPluginError('http', `HTTP ${res.status} for ${packumentUrl}`)
  const packument = (await res.json()) as Packument
  const usable = Object.entries(packument.versions ?? {})
    .filter(([version, meta]) => !meta.deprecated && parseVersion(version))
    .map(([version]) => version)

  const range = options.range ?? packument['dist-tags']?.latest
  const version = range ? maxSatisfying(usable, range) : undefined
  if (!version) {
    throw new NpmPluginError('no-version', `No usable version of ${name} matches ${range ?? '*'}`)
  }
  const stable = usable.filter((v) => !parseVersion(v)!.pre.length)
  const newest = maxSatisfying(stable, '*')
  const upgrade =
    newest &&
    !satisfies(newest, range!) &&
    compareVersions(parseVersion(newest)!, parseVersion(version)!) > 0
      ? newest
      : undefined

  const pkgRes = await fetcher(npmFileUrl(cdn, name, version, 'package.json'))
  if (!pkgRes.ok) throw new NpmPluginError('http', `HTTP ${pkgRes.status} for ${name}@${version}`)
  return { ...readPluginPackage(await pkgRes.json(), `${name}@${version}`), name, version, upgrade }
}

/**
 * The plugin a package.json describes, read from its `$ipe`. Runs none of the plugin's code.
 * `label` names the file in errors.
 */
export function readPluginPackage(pkg: any, label: string): NpmPluginInfo {
  const manifest = pkg?.$ipe as IPEPackageManifest | undefined
  if (!manifest || typeof manifest.entry !== 'string') {
    throw new NpmPluginError('not-a-plugin', `${label} has no package.json#$ipe`)
  }
  return {
    name: pkg.name,
    version: pkg.version,
    manifest: { entry: manifest.entry, styles: manifest.styles ?? [] },
    description: pkg.description,
    author: personName(pkg.author),
    contributors: Array.isArray(pkg.contributors)
      ? pkg.contributors.map(personName).filter((name: string | undefined) => !!name)
      : undefined,
    license: pkg.license,
    homepage: pkg.homepage,
    repository: urlOf(pkg.repository),
    peerDependencies: pkg.peerDependencies,
    categories: Array.isArray(manifest.categories) ? manifest.categories : undefined,
    i18n: manifest.i18n && typeof manifest.i18n === 'object' ? manifest.i18n : undefined,
  }
}
