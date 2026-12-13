import {
  Service,
  Schema,
  type Database,
  type ForkScope,
  type InPageEdit,
  type IPEPlugin,
  type Plugin,
} from '@inpageedit/engine'
import { createSignal } from 'solid-js'
import { Endpoints } from '../../constants/endpoints'
import { withLocales } from '../../utils/locales'
import { checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'
import { findPackageOwner, packageNameOf } from './guards'
import { loadRegistryFromSource } from './registry-source'
import {
  followRange,
  npmFileUrl,
  NpmPluginError,
  parseNpmSpec,
  readPluginPackage,
  resolveNpmPlugin,
  type NpmPluginInfo,
} from './npm'
import {
  MARKET_REGISTRY_MANIFEST_VERSION,
  MarketRegistrySchema,
  resolveResourceUrl,
  type MarketPackage,
  type MarketRegistry,
} from './schema'
import {
  FLAGS_DB,
  NPM_SOURCE,
  pluginKey,
  PLUGINS_NAMESPACE,
  readInstalled,
  seasonalAllowed,
  seasonalToday,
  type InstalledValue,
} from './prefs'
import en from './locales/en.json'

export * from './schema'
export { satisfies, checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'
export * from './npm'

export { NPM_SOURCE, PLUGINS_NAMESPACE, pluginKey, parsePluginKey } from './prefs'

/** Loader entry id of an installed plugin: its switch is the preference `loader.<id>` */
export const loaderIdOf = (registry: string, id: string) => `market:${registry}#${id}`

/** One plugin the user installed */
export interface InstalledPlugin {
  /** Registry URL, or {@link NPM_SOURCE} */
  registry: string
  /** Package id inside the registry, or the npm package name */
  id: string
  /** Its loader switch */
  enabled: boolean
  /** npm packages: the versions followed (caret of the installed version) */
  range?: string
  /** Loaded for today only (the April Fools' plugin); not in the preferences */
  seasonal?: boolean
}

export type PluginStatus =
  /** Being fetched and started */
  | 'loading'
  | 'active'
  /** Turned off by the user */
  | 'disabled'
  /** peerDependencies not satisfied; see `problems` */
  | 'blocked'
  /** The registry or the package cannot be found; see `missing` */
  | 'missing'
  /** Loading threw; see `error` */
  | 'error'

/** What resolving an installed plugin found */
interface Resolution {
  registry: string
  id: string
  /** Registry entry, or one built from npm for direct installs */
  pkg?: MarketPackage
  /** npm packages: the version being loaded */
  npm?: NpmPluginInfo
  problems?: PeerProblem[]
  missing?: 'registry' | 'package'
  /** Resolving failed */
  error?: string
}

export interface PluginState {
  registry: string
  id: string
  status: PluginStatus
  /** Registry entry, or one built from npm for direct installs */
  pkg?: MarketPackage
  /** npm packages: the version being loaded */
  npm?: NpmPluginInfo
  problems?: PeerProblem[]
  missing?: 'registry' | 'package'
  error?: string
}

/** Thrown by `install()` when the package's peerDependencies are not satisfied. */
export class PluginPeerError extends Error {
  readonly name = 'PluginPeerError'
  constructor(
    readonly pkg: MarketPackage,
    readonly problems: PeerProblem[]
  ) {
    super(`Unsatisfied peerDependencies of ${pkg.id}`)
  }
}

/** Thrown when a registry is not in the format this version reads (e.g. a v1 registry for 0.19). */
export class RegistryVersionError extends Error {
  readonly name = 'RegistryVersionError'
  constructor(
    readonly url: string,
    readonly manifestVersion: unknown
  ) {
    super(
      `Registry ${url} has manifest_version ${manifestVersion}; this version reads ${MARKET_REGISTRY_MANIFEST_VERSION}`
    )
  }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    market: MarketService
  }
  interface Events {
    'market/registry-fetched'(payload: { url: string; registry: MarketRegistry }): void
    /** The user installed a plugin (not fired when installed plugins load at startup) */
    'market/plugin-installed'(payload: {
      /** Registry URL, or NPM_SOURCE */
      url: string
      /** Absent for packages installed straight from npm */
      registry?: MarketRegistry
      pkg: MarketPackage
    }): void
    'market/plugin-uninstalled'(payload: {
      url: string
      id: string
      registry?: MarketRegistry
    }): void
  }
}

// Plain concatenation: `new URL` would percent-encode the `{…}` placeholders of the CDN template
const DEV_MOCK = (path: string) => `${globalThis.location?.origin}${path}`
/** Identity of the official index: installed plugins record it, whichever mirror serves it. */
const OFFICIAL_REGISTRY = import.meta.env.DEV
  ? DEV_MOCK('/src/__mock__/plugin-registry/registry.v2.json')
  : Endpoints.PLUGIN_REGISTRY_URL
const DEFAULT_NPM_REGISTRY = import.meta.env.DEV
  ? DEV_MOCK('/src/__mock__/npm/registry')
  : 'https://registry.npmjs.org'
const DEFAULT_NPM_CDN = import.meta.env.DEV
  ? DEV_MOCK('/src/__mock__/npm/cdn/{name}@{version}/{path}')
  : 'https://cdn.jsdelivr.net/npm/{name}@{version}/{path}'

const Preferences = Schema.object({
  registries: Schema.array(Schema.string()).default([OFFICIAL_REGISTRY]),
  /**
   * Where the official index (and its self-hosted plugin files) is fetched from. Sites that cannot
   * reach ipe.wiki set a mirror with `ctx.preferences.setDefaults`.
   */
  registryMirror: Schema.string().default(OFFICIAL_REGISTRY),
  /** v1 registries carried over from 0.19; 1.0 does not read them */
  legacyRegistries: Schema.array(Schema.string()).default([]),
  /** npm registry for version lookups (a mirror such as https://registry.npmmirror.com works) */
  npmRegistry: Schema.string().default(DEFAULT_NPM_REGISTRY),
  /** Where npm package files are loaded from; `{name}`, `{version}` and `{path}` are filled in */
  npmCdn: Schema.string().default(DEFAULT_NPM_CDN),
})

/** A registry younger than this is used without asking the network. */
const REGISTRY_TTL = 1000 * 60 * 60 * 24
/**
 * Longest wait for one registry, npm or package.json request, and for one plugin's entry to load.
 * Store actions run one reconcile at a time, so without a bound one stalled request blocks every
 * later install, uninstall and toggle.
 */
const NETWORK_TIMEOUT = 30_000

const keyOf = (registry: string, id: string) => `${registry}\n${id}`

const timedFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(NETWORK_TIMEOUT) })

/**
 * Reject when `task` takes longer than {@link NETWORK_TIMEOUT}. The task itself keeps running
 * (`import()` and script tags cannot be aborted); callers must not act on its late result.
 */
function withTimeout<T>(task: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${what} did not load within ${NETWORK_TIMEOUT / 1000}s`)),
      NETWORK_TIMEOUT
    )
  })
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer))
}

/** A registry-shaped entry for a package installed straight from npm. */
function npmPackage(info: NpmPluginInfo): MarketPackage {
  return {
    id: info.name,
    name: info.name,
    version: info.version,
    description: info.description,
    author: info.author,
    license: info.license,
    homepage: info.homepage,
    repository: info.repository,
    package_name: info.name,
    peer_dependencies: info.peerDependencies,
    source: { type: 'npm', package: info.name, manifest: info.manifest },
  }
}

function globalPath(path: string | null | undefined): Plugin | undefined {
  if (!path) return
  return path.split('.').reduce<any>((acc, key) => acc?.[key], globalThis)
}

/**
 * Finds and installs plugins from registries and npm. Loading is the loader's: each installed
 * plugin that can load (found, peers satisfied, switch on) is a loader entry added by this service,
 * whose `load` downloads and starts it. Uninstalling, disabling or a peer becoming unavailable
 * removes the entry, which disposes the plugin.
 */
export class MarketService extends Service {
  static inject = ['preferences', 'i18n', 'storage', 'resourceLoader', 'loader']

  readonly prefs
  /** Identity of the official index, as installed plugins record it */
  readonly officialRegistry = OFFICIAL_REGISTRY
  private readonly cache: Database<MarketRegistry>
  private readonly npmCache: Database<NpmPluginInfo>
  private readonly flags: Database<number>
  private readonly fetching = new Map<string, Promise<MarketRegistry>>()
  /** Registries seen this session (fetched or from cache), for peer lookups */
  private readonly known = new Map<string, MarketRegistry>()
  /** Loader entries, with what they load (`name@version` for npm), to reload when it changes */
  private readonly entries = new Map<string, { from: string; dispose: () => void }>()
  /** The plugin each entry started, to find what it defined */
  private readonly started = new Map<string, IPEPlugin>()
  /** The market wrapper handles assets; the module has its own Cordis lifecycle. */
  private readonly modules = new WeakMap<object, ForkScope<InPageEdit>>()
  /** What resolving each installed plugin found; its status adds the loader state */
  private readonly resolutions = new Map<string, Resolution>()
  /** Bumped whenever `states` or `known` change, so UI can track them */
  private readonly version = createSignal(0)
  private running: Promise<void> = Promise.resolve()
  private queued?: Promise<void>

  constructor(public ctx: InPageEdit) {
    super(ctx, 'market', true)
    ctx.i18n.define(
      'market',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('market', { schema: Preferences })
    this.cache = ctx.storage.createDatabase('market-registry', { scope: 'global' })
    this.npmCache = ctx.storage.createDatabase('market-npm', { scope: 'global' })
    this.flags = ctx.storage.createDatabase(FLAGS_DB, { scope: 'global' })
  }

  private get logger() {
    return this.ctx.logger('MARKET')
  }

  protected start() {
    this.ctx.on('preferences/changed', ({ namespace }) => {
      if (namespace === PLUGINS_NAMESPACE) void this.reconcile()
    })
    // A switch decides which plugins take part in the peer check
    this.ctx.on('preferences/changed', ({ namespace, key }) => {
      if (namespace === 'loader' && key.startsWith('market:')) void this.reconcile()
    })
    this.ctx.on('loader/changed', () => this.touch())
    this.ctx.on('internal/status', (scope) => {
      for (const plugin of this.started.values()) {
        const module = this.modules.get(plugin)
        if (module && (scope === module || scope === module.runtime)) {
          this.touch()
          break
        }
      }
    })
    void this.loadSeasonal().finally(() => void this.reconcile())
  }

  /** Versions peerDependencies are checked against. Core bundles the engine of the same version. */
  get hostVersions(): Record<string, string> {
    // Dev servers append `-dev.<date>`; drop it so the dev page judges peers like the release does
    const version = this.ctx.version.replace(/-dev\.\d+$/, '')
    return { '@inpageedit/core': version, '@inpageedit/engine': version }
  }

  private touch() {
    this.version[1]((v) => v + 1)
  }

  // ====== registries ======

  get registries(): string[] {
    return this.prefs.get('registries')
  }

  /** The address a registry is fetched from: the official index goes through its mirror. */
  fetchUrlOf(url: string) {
    return url === OFFICIAL_REGISTRY ? this.prefs.get('registryMirror') : url
  }

  /**
   * Registry manifest: from cache when younger than a day, else fetched. A failed fetch falls back
   * to the official distribution mirror when applicable, then to a cached copy.
   * `refresh` skips a fresh cache hit and the HTTP cache.
   */
  async getRegistry(url: string, options: { refresh?: boolean } = {}): Promise<MarketRegistry> {
    if (!options.refresh) {
      const fresh = await this.readCache(url, REGISTRY_TTL)
      if (fresh) return fresh
    }
    try {
      return await this.fetchRegistry(url, !!options.refresh)
    } catch (error) {
      const stale = await this.readCache(url)
      if (stale) {
        this.logger.warn(`Using cached registry ${url}`, error)
        return stale
      }
      throw error
    }
  }

  /** Last registry manifest seen this session, without waiting. */
  peekRegistry(url: string): MarketRegistry | undefined {
    this.version[0]()
    return this.known.get(url)
  }

  private remember(url: string, registry: MarketRegistry) {
    this.known.set(url, registry)
    this.touch()
    return registry
  }

  private registryCacheKey(url: string, source: string) {
    return url === source ? url : keyOf(url, source)
  }

  private async readCache(url: string, ttl?: number) {
    const key = this.registryCacheKey(url, this.fetchUrlOf(url))
    const data = ttl ? await this.cache.get(key, ttl) : (await this.cache.getEntry(key))?.value
    if (!data) return
    try {
      // A cache written by an older build may not match the current shape: validate it again
      return this.remember(url, MarketRegistrySchema(data as any))
    } catch (error) {
      this.logger.warn('Dropping invalid cached registry', url, error)
      await this.cache.delete(key)
    }
  }

  private fetchRegistry(url: string, noCache: boolean): Promise<MarketRegistry> {
    const running = this.fetching.get(url)
    if (running && !noCache) return running
    const primary = this.fetchUrlOf(url)
    const canFallback = !import.meta.env.DEV && url === OFFICIAL_REGISTRY && primary === url
    const task = (async () => {
      const registry = await loadRegistryFromSource(primary, canFallback, async (source) => {
        const response = await timedFetch(source, { cache: noCache ? 'no-store' : 'default' })
        if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`)
        const data = await response.json()
        if (data?.manifest_version !== MARKET_REGISTRY_MANIFEST_VERSION) {
          throw new RegistryVersionError(url, data?.manifest_version)
        }
        return MarketRegistrySchema(data)
      })
      await this.cache.set(this.registryCacheKey(url, primary), registry)
      this.remember(url, registry)
      this.ctx.emit('market/registry-fetched', { url, registry })
      return registry
    })().finally(() => {
      if (this.fetching.get(url) === task) this.fetching.delete(url)
    })
    this.fetching.set(url, task)
    return task
  }

  /** Re-fetch every configured registry. Values are the manifest or the error. */
  async refreshRegistries(): Promise<Record<string, MarketRegistry | Error>> {
    const urls = this.registries
    const results = await Promise.allSettled(
      urls.map((url) => this.getRegistry(url, { refresh: true }))
    )
    const out: Record<string, MarketRegistry | Error> = {}
    results.forEach((r, i) => {
      out[urls[i]] = r.status === 'fulfilled' ? r.value : toError(r.reason)
    })
    await this.npmCache.clear()
    void this.reconcile()
    return out
  }

  /** Fetch, validate and save a registry. Throws when unreachable or invalid. */
  async addRegistry(url: string): Promise<MarketRegistry> {
    url = url.trim()
    if (this.registries.includes(url)) return this.getRegistry(url)
    const registry = await this.getRegistry(url, { refresh: true })
    await this.prefs.set('registries', [...this.registries, url])
    return registry
  }

  /** Forget a registry; with `uninstall` also uninstall its plugins. */
  async removeRegistry(url: string, options: { uninstall?: boolean } = {}) {
    await this.prefs.set(
      'registries',
      this.registries.filter((u) => u !== url)
    )
    if (options.uninstall) {
      for (const p of this.installed.filter((p) => p.registry === url)) {
        await this.uninstall(p.registry, p.id)
      }
    }
  }

  /** v1 registries kept from 0.19, which 1.0 does not read */
  get legacyRegistries(): string[] {
    return this.prefs.get('legacyRegistries')
  }

  /**
   * Check the v1 registries kept from 0.19 again. One whose address, or the `registry.v2.json`
   * next to it, now serves v2 moves back to the registries, with the plugins installed from it.
   */
  async recheckLegacyRegistries() {
    for (const url of this.legacyRegistries) {
      const v2 = await this.findV2Registry(url)
      if (!v2) continue
      this.logger.info(`Registry ${url} now serves v2 at ${v2}`)
      await this.prefs.set(
        'legacyRegistries',
        this.legacyRegistries.filter((u) => u !== url)
      )
      if (!this.registries.includes(v2)) {
        await this.prefs.set('registries', [...this.registries, v2])
      }
      for (const p of readInstalled(this.ctx).filter((p) => p.registry === url)) {
        await this.save({ registry: v2, id: p.id, range: p.range })
        await this.forget(p.registry, p.id)
      }
    }
  }

  private async findV2Registry(url: string) {
    const sibling = new URL('registry.v2.json', new URL(url, globalThis.location?.href)).href
    for (const candidate of new Set([url, sibling])) {
      try {
        await this.getRegistry(candidate, { refresh: true })
        return candidate
      } catch (error) {
        this.logger.debug(`${candidate} is not a v2 registry`, error)
      }
    }
  }

  async forgetLegacyRegistry(url: string) {
    await this.prefs.set(
      'legacyRegistries',
      this.legacyRegistries.filter((u) => u !== url)
    )
  }

  // ====== npm ======

  /** Resolve `name@range` (cached for a day). Runs none of the package's code. */
  async resolveNpm(name: string, range?: string, options: { refresh?: boolean } = {}) {
    const key = `${name}\n${range ?? ''}`
    if (!options.refresh) {
      const cached = await this.npmCache.get(key, REGISTRY_TTL)
      if (cached) return cached
    }
    const info = await resolveNpmPlugin({
      name,
      range,
      registry: this.prefs.get('npmRegistry'),
      cdn: this.prefs.get('npmCdn'),
      fetch: timedFetch,
    })
    await this.npmCache.set(key, info)
    return info
  }

  /**
   * What installing `spec` (`name` or `name@range`) would bring, without installing or running it:
   * the resolved version, its registry-shaped entry, and the peer problems it would have.
   */
  async inspectNpm(spec: string) {
    const { name, range } = parseNpmSpec(spec)
    const info = await this.resolveNpm(name, range, { refresh: true })
    const pkg = npmPackage(info)
    return {
      info,
      pkg,
      range: range ?? followRange(info.version),
      problems: this.checkPackage(NPM_SOURCE, pkg),
    }
  }

  /** Install a package straight from npm, following `range` (default: caret of the latest). */
  async installNpm(spec: string) {
    const { info, pkg, range, problems } = await this.inspectNpm(spec)
    if (problems.length) throw new PluginPeerError(pkg, problems)
    this.assertSinglePackage(NPM_SOURCE, info.name, info.name)
    await this.save({ registry: NPM_SOURCE, id: info.name, range })
    await this.ctx.loader.setEnabled(loaderIdOf(NPM_SOURCE, info.name), true)
    await this.reconcile()
    await this.settled(NPM_SOURCE, info.name)
    this.ctx.emit('market/plugin-installed', { url: NPM_SOURCE, pkg })
    return this.getState(NPM_SOURCE, info.name)
  }

  /**
   * Load the plugin that the package.json at `url` describes (its `$ipe`), for this page only:
   * nothing is saved and the store does not list it. `entry` and `styles` resolve against `url`;
   * peers are checked as for installs. Dispose the returned fork to unload the plugin.
   */
  async loadPackage(url: string): Promise<ForkScope<InPageEdit>> {
    const href = new URL(url, globalThis.location?.href).href
    const response = await timedFetch(href)
    if (!response.ok) throw new NpmPluginError('http', `HTTP ${response.status} for ${href}`)
    const json = await response.json()
    if (typeof json?.name !== 'string' || typeof json?.version !== 'string') {
      throw new NpmPluginError('not-a-plugin', `${href} has no name or version`)
    }
    const info = readPluginPackage(json, href)
    const pkg = npmPackage(info)
    this.assertSinglePackage(href, pkg.id, info.name)
    const problems = this.checkPackage(href, pkg)
    if (problems.length) throw new PluginPeerError(pkg, problems)

    const file = (path: string) => new URL(path, href).href
    const entryUrl = file(info.manifest.entry)
    const mod = await import(/* @vite-ignore */ entryUrl)
    if (!mod.default) throw new Error(`Export "default" not found in ${entryUrl}`)
    return this.ctx.plugin(
      this.startPlugin(
        pkg.id,
        { 'data-plugin-package': href },
        {
          styles: (info.manifest.styles ?? []).map(file),
          plugin: mod.default,
        }
      ) as any
    )
  }

  /**
   * Move an npm plugin to the newer version outside its range that the store reported. Throws
   * {@link PluginPeerError} and keeps the current version when the newer one's peerDependencies
   * are not satisfied: once saved, the old version could not be installed back.
   */
  async upgrade(registry: string, id: string) {
    const state = this.getState(registry, id)
    const entry = readInstalled(this.ctx).find((p) => p.registry === registry && p.id === id)
    if (!state?.pkg || !state.npm?.upgrade || !entry) return
    const range = followRange(state.npm.upgrade)
    const next = await this.resolveNpm(state.npm.name, range)
    const pkg = { ...state.pkg, version: next.version, peer_dependencies: next.peerDependencies }
    const problems = this.checkPackage(registry, pkg)
    if (problems.length) throw new PluginPeerError(pkg, problems)
    await this.save({ ...entry, range })
    await this.reconcile()
  }

  /** One npm package loads once: refuse a second install of it from another source. */
  private assertSinglePackage(registry: string, id: string, packageName?: string | null) {
    const owner = findPackageOwner(this.resolutions.values(), registry, id, packageName)
    if (owner) throw new Error(`${packageName} is already installed from ${owner}`)
  }

  private async save(entry: { registry: string; id: string; range?: string }) {
    const value: InstalledValue = entry.range ? { range: entry.range } : {}
    await this.ctx.preferences.set(PLUGINS_NAMESPACE, pluginKey(entry.registry, entry.id), value)
  }

  /** Not installed any more; over a site default that preinstalls it, remembered as `false` */
  private async forget(registry: string, id: string) {
    const key = pluginKey(registry, id)
    const preinstalled = !!this.ctx.preferences.getEffectiveDefault(PLUGINS_NAMESPACE, key)
    await this.ctx.preferences.set(PLUGINS_NAMESPACE, key, preinstalled ? false : undefined)
  }

  /** Until the plugin's loader entry is no longer loading */
  private async settled(registry: string, id: string) {
    while (this.getState(registry, id)?.status === 'loading') {
      await new Promise<void>((resolve) => {
        const off = this.ctx.on('loader/changed', () => {
          off()
          resolve()
        })
      })
    }
  }

  // ====== installed plugins ======

  get installed(): InstalledPlugin[] {
    const installed: InstalledPlugin[] = readInstalled(this.ctx).map((p) => ({
      ...p,
      enabled: this.ctx.loader.isEnabled(loaderIdOf(p.registry, p.id)),
    }))
    const seasonal = this.seasonal
    if (
      seasonal &&
      !installed.some((p) => p.registry === OFFICIAL_REGISTRY && p.id === seasonal.id)
    ) {
      installed.push({
        registry: OFFICIAL_REGISTRY,
        id: seasonal.id,
        enabled: true,
        seasonal: true,
      })
    }
    return installed
  }

  /** Code configuration that fixes whether this plugin is installed, if any */
  lockOf(registry: string, id: string) {
    return this.ctx.preferences.getLock(PLUGINS_NAMESPACE, pluginKey(registry, id))
  }

  isInstalled(registry: string, id: string) {
    return this.installed.some((p) => p.registry === registry && p.id === id)
  }

  /**
   * The installed plugin found in `scopes` (a caller's scope chain), if any. A scope chain passes
   * through a plugin's runtime; each started plugin is a new object, so its runtime is its own.
   */
  pluginOf(scopes: object[]): { registry: string; id: string } | undefined {
    for (const [key, plugin] of this.started) {
      const runtime = this.ctx.registry.get(plugin as any)
      if (!runtime || !scopes.includes(runtime)) continue
      const cut = key.lastIndexOf('\n')
      return { registry: key.slice(0, cut), id: key.slice(cut + 1) }
    }
  }

  /** Namespaces of the settings forms a loaded plugin defined, for its settings button. */
  settingsOf(registry: string, id: string): string[] {
    this.version[0]()
    const plugin = this.started.get(keyOf(registry, id))
    const runtime = plugin && this.ctx.registry.get(plugin as any)
    if (!runtime) return []
    return this.ctx.preferences
      .getDefinitions()
      .filter((d) => d.form && d.scopes.includes(runtime))
      .map((d) => d.namespace)
  }

  /** Runtime state of an installed plugin. Reactive in Solid UI. */
  getState(registry: string, id: string): PluginState | undefined {
    this.version[0]()
    const key = keyOf(registry, id)
    const r = this.resolutions.get(key)
    if (!r) return
    const loaded = this.ctx.loader.state(loaderIdOf(registry, id))
    const plugin = this.started.get(key)
    const module = plugin && this.modules.get(plugin)
    let status: PluginStatus
    let error = r.error
    if (!this.ctx.loader.isEnabled(loaderIdOf(registry, id))) status = 'disabled'
    else if (r.missing) status = 'missing'
    else if (r.problems) status = 'blocked'
    else if (r.error) status = 'error'
    else if (loaded?.status === 'error') {
      status = 'error'
      error = toError(loaded.error).message
      // A module waiting for a missing required service is installed but not running.
      // It can stay this way indefinitely, so it must not hold up the install action.
    } else if (module && !module.ready) status = 'blocked'
    else status = loaded?.status === 'active' ? 'active' : 'loading'
    return { ...r, status, error }
  }

  /**
   * Peer problems `pkg` would have if installed now, given the plugins currently loaded.
   * Empty when it can be installed. Reactive in Solid UI.
   */
  checkPackage(registry: string, pkg: MarketPackage): PeerProblem[] {
    this.version[0]()
    const key = keyOf(registry, pkg.id)
    const candidates: PeerCandidate[] = [...this.resolutions.values()]
      .map((r) => this.getState(r.registry, r.id)!)
      .filter((s) => s.pkg && (s.status === 'active' || s.status === 'loading'))
      .filter((s) => keyOf(s.registry, s.id) !== key)
      .map((s) => toCandidate(s.registry, s.pkg!))
    candidates.push(toCandidate(registry, pkg))
    return checkPeers(candidates, this.hostVersions, this.knownPackageNames()).get(key) ?? []
  }

  /** Every plugin package name the known registries list; peers on other names are ignored. */
  knownPackageNames(): Set<string> {
    const names = new Set<string>()
    for (const registry of this.known.values()) {
      for (const pkg of registry.packages) {
        const name = packageNameOf(pkg)
        if (name) names.add(name)
      }
    }
    for (const state of this.resolutions.values()) {
      const name = state.pkg && packageNameOf(state.pkg)
      if (name) names.add(name)
    }
    return names
  }

  /** Find a package by its npm name in the known registries (to show peers by display name). */
  findPackageByName(packageName: string): MarketPackage | undefined {
    for (const registry of this.known.values()) {
      const pkg = registry.packages.find((p) => packageNameOf(p) === packageName)
      if (pkg) return pkg
    }
  }

  /**
   * Install and load a plugin. Throws {@link PluginPeerError} without installing when its
   * peerDependencies are not satisfied. Installing an installed but disabled plugin enables it.
   */
  async install(registry: string, id: string): Promise<PluginState | undefined> {
    const info = await this.getRegistry(registry)
    const pkg = info.packages.find((p) => p.id === id)
    if (!pkg) throw new Error(`Plugin "${id}" not found in ${registry}`)
    const problems = this.checkPackage(registry, pkg)
    if (problems.length) throw new PluginPeerError(pkg, problems)
    this.assertSinglePackage(registry, id, packageNameOf(pkg))
    const range = pkg.source.type === 'npm' ? followRange(pkg.version) : undefined
    await this.save({ registry, id, ...(range ? { range } : {}) })
    await this.ctx.loader.setEnabled(loaderIdOf(registry, id), true)
    await this.reconcile()
    await this.settled(registry, id)
    this.ctx.emit('market/plugin-installed', { url: registry, registry: info, pkg })
    return this.getState(registry, id)
  }

  /** Unload and forget a plugin. Scripts of `autoload` plugins stay until the page reloads. */
  async uninstall(registry: string, id: string) {
    if (!this.isInstalled(registry, id)) return
    await this.forget(registry, id)
    await this.ctx.loader.reset(loaderIdOf(registry, id))
    await this.reconcile()
    this.ctx.emit('market/plugin-uninstalled', {
      url: registry,
      id,
      registry: registry === NPM_SOURCE ? undefined : this.known.get(registry),
    })
  }

  /** Keep a plugin installed but (not) loaded: flips its loader switch. */
  async setEnabled(registry: string, id: string, enabled: boolean) {
    await this.ctx.loader.setEnabled(loaderIdOf(registry, id), enabled)
    await this.reconcile()
    await this.settled(registry, id)
  }

  // ====== loading ======

  /**
   * Bring the loader entries in line with the installed plugins: one for each plugin that is on,
   * found and has its peers. Runs are serialized; calls while one is waiting share it.
   */
  reconcile(): Promise<void> {
    if (this.queued) return this.queued
    const run = this.running
      .then(() => {
        this.queued = undefined
        return this.doReconcile()
      })
      .catch((error) => this.logger.error('Failed to load installed plugins', error))
    this.queued = run
    this.running = run
    return run
  }

  private setResolution(r: Resolution) {
    this.resolutions.set(keyOf(r.registry, r.id), r)
    this.touch()
  }

  private drop(key: string) {
    this.entries.get(key)?.dispose()
    this.entries.delete(key)
    this.started.delete(key)
  }

  private async doReconcile() {
    if (!this.ctx.scope.isActive) return
    const entries = this.installed
    const wanted = new Set(entries.map((p) => keyOf(p.registry, p.id)))
    for (const key of [...this.entries.keys()]) if (!wanted.has(key)) this.drop(key)
    for (const key of [...this.resolutions.keys()])
      if (!wanted.has(key)) this.resolutions.delete(key)
    this.touch()

    const resolved = await Promise.all(entries.map((entry) => this.resolveEntry(entry)))
    if (!this.ctx.scope.isActive) return

    const loadable: typeof resolved = []
    for (const item of resolved) {
      const { entry, registry, pkg, npm, error } = item
      const base = { registry: entry.registry, id: entry.id, pkg, npm }
      const key = keyOf(entry.registry, entry.id)
      if (!entry.enabled) {
        this.drop(key)
        this.setResolution(base)
      } else if (error) {
        this.drop(key)
        this.setResolution({ ...base, error })
      } else if (!registry || !pkg) {
        this.drop(key)
        this.setResolution({ ...base, missing: registry ? 'package' : 'registry' })
      } else {
        loadable.push(item)
      }
    }

    const blocked = checkPeers(
      loadable.map(({ entry, pkg }) => toCandidate(entry.registry, pkg!)),
      this.hostVersions,
      this.knownPackageNames()
    )
    for (const { entry, registry, pkg, npm } of loadable) {
      const key = keyOf(entry.registry, entry.id)
      const base = { registry: entry.registry, id: entry.id, pkg, npm }
      const problems = blocked.get(key)
      if (problems) {
        this.drop(key)
        this.setResolution({ ...base, problems })
        continue
      }
      this.setResolution(base)
      const from = npm ? `${npm.name}@${npm.version}` : ''
      if (this.entries.get(key)?.from === from) continue
      this.drop(key)
      const dispose = this.ctx.loader.add({
        id: loaderIdOf(entry.registry, entry.id),
        title: pkg!.name,
        group: 'market',
        load: async () => {
          const plugin = await this.load(entry.registry, registry!, pkg!, npm)
          this.started.set(key, plugin)
          return plugin
        },
      })
      this.entries.set(key, { from, dispose })
    }
  }

  /**
   * Find what an installed entry loads. npm packages resolve to the newest version in the followed
   * range, and the entry is rebuilt from that version (its peers decide whether it loads).
   */
  private async resolveEntry(entry: InstalledPlugin): Promise<{
    entry: InstalledPlugin
    registry?: MarketRegistry | typeof NPM_SOURCE
    pkg?: MarketPackage
    npm?: NpmPluginInfo
    error?: string
  }> {
    let registry: MarketRegistry | undefined
    let listed: MarketPackage | undefined
    if (entry.registry !== NPM_SOURCE) {
      try {
        registry = await this.getRegistry(entry.registry)
      } catch (error) {
        this.logger.warn(`Registry ${entry.registry} unavailable`, error)
        return { entry }
      }
      listed = registry.packages.find((p) => p.id === entry.id)
      if (!listed || listed.source.type !== 'npm') return { entry, registry, pkg: listed }
    }
    const name = listed?.source.type === 'npm' ? listed.source.package : entry.id
    const range = entry.range ?? (listed ? followRange(listed.version) : undefined)
    try {
      const npm = await this.resolveNpm(name, range)
      const fromNpm = npmPackage(npm)
      // Keep what the registry says about the package (name, verified…), take the code facts from npm
      const pkg = listed
        ? { ...listed, ...pick(fromNpm, ['version', 'peer_dependencies']), source: fromNpm.source }
        : fromNpm
      return { entry, registry: registry ?? NPM_SOURCE, pkg, npm }
    } catch (error) {
      this.logger.warn(`Cannot resolve ${name}@${range ?? 'latest'}`, error)
      return { entry, registry: registry ?? NPM_SOURCE, pkg: listed, error: toError(error).message }
    }
  }

  private async load(
    registryUrl: string,
    registry: MarketRegistry | typeof NPM_SOURCE,
    pkg: MarketPackage,
    npm?: NpmPluginInfo
  ): Promise<IPEPlugin> {
    const attrs = { 'data-plugin-registry': registryUrl, 'data-plugin-id': pkg.id }
    let kind: 'autoload' | 'module' | 'umd' | 'styles'
    let entryUrl: string | undefined
    let styleUrls: string[]
    let mainExport: string | null | undefined
    if (npm) {
      const file = (path: string) =>
        npmFileUrl(this.prefs.get('npmCdn'), npm.name, npm.version, path)
      kind = 'module'
      entryUrl = file(npm.manifest.entry)
      styleUrls = (npm.manifest.styles ?? []).map(file)
    } else if (pkg.source.type === 'files' && registry !== NPM_SOURCE) {
      const { entry, styles, main_export } = pkg.source.loader
      const resolve = (path: string) =>
        resolveResourceUrl(path, registry.base_url, this.fetchUrlOf(registryUrl))
      kind = pkg.source.loader.kind
      entryUrl = kind === 'styles' ? undefined : resolve(entry || 'index.js')
      styleUrls = (styles ?? []).map(resolve)
      mainExport = main_export
    } else {
      throw new Error(`Cannot load ${pkg.id}: unresolved npm package`)
    }

    let plugin: Plugin | undefined
    if (kind === 'module') {
      const mod = await withTimeout(import(/* @vite-ignore */ entryUrl!), entryUrl!)
      plugin = mainExport ? mod[mainExport] : mod.default
    } else if (kind === 'umd') {
      plugin = globalPath(mainExport)
      if (!plugin) {
        await withTimeout(this.ctx.resourceLoader.loadScript(entryUrl!, attrs), entryUrl!)
        plugin = globalPath(mainExport)
      }
    }
    if ((kind === 'module' || kind === 'umd') && !plugin) {
      throw new Error(`Export "${mainExport || 'default'}" not found in ${entryUrl}`)
    }
    return this.startPlugin(pkg.id, attrs, {
      styles: styleUrls,
      script: kind === 'autoload' ? entryUrl : undefined,
      plugin,
    })
  }

  /** A loaded plugin with its styles (and classic script), as one plugin. A new object each time. */
  private startPlugin(
    id: string,
    attrs: Record<string, string>,
    load: { styles: string[]; script?: string; plugin?: Plugin }
  ): IPEPlugin {
    const logger = this.logger
    const modules = this.modules
    const wrapper = {
      name: `market:${id}`,
      apply(ctx: InPageEdit) {
        for (const url of load.styles) {
          ctx.resourceLoader
            .loadStyle(url, attrs)
            .catch((e) => logger.warn(`Style ${url} failed`, e))
        }
        if (load.script) {
          ctx.resourceLoader
            .loadScript(load.script, attrs)
            .catch((e) => logger.warn(`Script ${load.script} failed`, e))
        }
        if (load.plugin) modules.set(wrapper, ctx.plugin(load.plugin as any))
      },
    }
    return wrapper
  }

  /** Today's seasonal plugin while it runs; `dismissSeasonal()` ends it */
  private seasonal?: { id: string; flag: string }

  /**
   * On April 1st, run the official `april-fool-<year>` plugin for the day if the index lists it,
   * without installing it: it is gone tomorrow. Dismissed for the year by `dismissSeasonal()`.
   */
  private async loadSeasonal() {
    const today = seasonalToday()
    if (!today || !seasonalAllowed(this.ctx) || (await this.flags.get(today.flag))) return
    const listed = (registry: MarketRegistry) => registry.packages.some((p) => p.id === today.id)
    try {
      // A cache from before the day may predate this year's plugin
      if (!listed(await this.getRegistry(OFFICIAL_REGISTRY))) {
        if (!listed(await this.getRegistry(OFFICIAL_REGISTRY, { refresh: true }))) return
      }
      this.seasonal = today
      this.touch()
    } catch (error) {
      this.logger.debug('Seasonal plugin unavailable', error)
    }
  }

  /** Stop today's seasonal plugin and skip it for the rest of the year */
  async dismissSeasonal() {
    const today = this.seasonal
    if (!today) return
    await this.flags.set(today.flag, 1)
    this.seasonal = undefined
    await this.reconcile()
  }
}

function toCandidate(registry: string, pkg: MarketPackage): PeerCandidate {
  return {
    key: keyOf(registry, pkg.id),
    packageName: packageNameOf(pkg) ?? undefined,
    version: pkg.version,
    peerDependencies: pkg.peer_dependencies ?? undefined,
  }
}

function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((k) => [k, obj[k]])) as Pick<T, K>
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

export default MarketService
