import type { MarketPackage, MarketRegistry } from './schema'

/** The npm package a registry entry is, if any. */
export const packageNameOf = (pkg: MarketPackage) =>
  pkg.package_name ?? (pkg.source.type === 'npm' ? pkg.source.package : undefined)

/**
 * `url` when it is an absolute http(s) URL. Registries are third-party data: anything else
 * (`javascript:`, `data:`…) must never become an href.
 */
export function httpUrl(url: string | null | undefined): string | undefined {
  if (!url) return
  try {
    const { protocol } = new URL(url)
    return protocol === 'https:' || protocol === 'http:' ? url : undefined
  } catch {
    return
  }
}

/**
 * The registry's homepage when it is an http(s) page on the registry's own origin. A registry can
 * claim any homepage (a fork that kept the official one would pose as ipe.wiki), so others are not
 * trusted.
 */
export function trustedHomepage(
  registry: MarketRegistry | undefined,
  url: string
): string | undefined {
  const homepage = httpUrl(registry?.homepage)
  if (!homepage) return
  try {
    const registryOrigin = new URL(url, globalThis.location?.href).origin
    return new URL(homepage).origin === registryOrigin ? homepage : undefined
  } catch {
    return
  }
}

/**
 * Where npm package `packageName` is already installed from, other than `registry`/`id`. One npm
 * package loads once, so a second install of it from another source is refused.
 */
export function findPackageOwner(
  installed: Iterable<{ registry: string; id: string; pkg?: MarketPackage }>,
  registry: string,
  id: string,
  packageName: string | null | undefined
): string | undefined {
  if (!packageName) return
  for (const other of installed) {
    if (other.registry === registry && other.id === id) continue
    if (other.pkg && packageNameOf(other.pkg) === packageName) return other.registry
  }
}

/** Matches the lock notes of the settings form: code outside any named plugin reads as a script */
export const fromScript = (source: string) =>
  source === 'root' || source === 'anonymous' || /^__IPE_MODULES__#\d+$/.test(source)
