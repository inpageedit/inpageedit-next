import {
  Service,
  Schema,
  type Database,
  type ForkScope,
  type InPageEdit,
  type Plugin,
} from '@inpageedit/engine'
import { createSignal } from 'solid-js'
import { Endpoints } from '../../constants/endpoints'
import { withLocales } from '../../utils/locales'
import { checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'
import { findPackageOwner, packageNameOf } from './guards'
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
  PLUGIN_STORE_REGISTRY_MANIFEST_VERSION,
  PluginStoreRegistrySchema,
  resolveResourceUrl,
  type PluginStorePackage,
  type PluginStoreRegistry,
} from './schema'
import { renderPluginStore } from './ui'
import en from './locales/en.json'

export * from './schema'
export { satisfies, checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'
export * from './npm'

/** `registry` of plugins installed straight from npm; their `id` is the package name. */
export const NPM_SOURCE = 'npm:'

/** One plugin the user installed, as persisted in preferences. */
export interface InstalledPlugin {
  /** Registry URL, or {@link NPM_SOURCE} */
  registry: string
  /** Package id inside the registry, or the npm package name */
  id: string
  enabled: boolean
  /** npm packages: the versions followed (caret of the installed version) */
  range?: string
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

export interface PluginState {
  registry: string
  id: string
  status: PluginStatus
  /** Registry entry, or one built from npm for direct installs */
  pkg?: PluginStorePackage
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
    readonly pkg: PluginStorePackage,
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
      `Registry ${url} has manifest_version ${manifestVersion}; this version reads ${PLUGIN_STORE_REGISTRY_MANIFEST_VERSION}`
    )
  }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    pluginStore: PluginStoreService
  }
  interface Events {
    'plugin-store/registry-fetched'(payload: { url: string; registry: PluginStoreRegistry }): void
    /** The user installed a plugin (not fired when installed plugins load at startup) */
    'plugin-store/plugin-installed'(payload: {
      /** Registry URL, or NPM_SOURCE */
      url: string
      /** Absent for packages installed straight from npm */
      registry?: PluginStoreRegistry
      pkg: PluginStorePackage
    }): void
    'plugin-store/plugin-uninstalled'(payload: {
      url: string
      id: string
      registry?: PluginStoreRegistry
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
  plugins: Schema.array(
    Schema.object({
      registry: Schema.string().required(),
      id: Schema.string().required(),
      enabled: Schema.boolean().default(true),
      range: Schema.string() as Schema<string | undefined>,
    })
  ).default([]),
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
function npmPackage(info: NpmPluginInfo): PluginStorePackage {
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
 * Installs plugins from registries and loads them alongside the built-in features. Each installed plugin
 * is a fork of this service: uninstalling, disabling or a peer becoming unavailable disposes it.
 */
export class PluginStoreService extends Service {
  static inject = ['preferences', 'i18n', 'storage', 'resourceLoader']

  readonly prefs
  /** Identity of the official index, as installed plugins record it */
  readonly officialRegistry = OFFICIAL_REGISTRY
  private readonly cache: Database<PluginStoreRegistry>
  private readonly npmCache: Database<NpmPluginInfo>
  private readonly flags: Database<number>
  private readonly fetching = new Map<string, Promise<PluginStoreRegistry>>()
  /** Registries seen this session (fetched or from cache), for peer lookups */
  private readonly known = new Map<string, PluginStoreRegistry>()
  private readonly forks = new Map<string, ForkScope<InPageEdit>>()
  /** What each fork was loaded from (`name@version` for npm), to reload when it changes */
  private readonly loadedFrom = new Map<string, string>()
  private readonly states = new Map<string, PluginState>()
  /** Bumped whenever `states` or `known` change, so UI can track them */
  private readonly version = createSignal(0)
  private running: Promise<void> = Promise.resolve()
  private queued?: Promise<void>

  constructor(public ctx: InPageEdit) {
    super(ctx, 'pluginStore', true)
    ctx.i18n.define(
      'pluginStore',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('pluginStore', { schema: Preferences })
    this.cache = ctx.storage.createDatabase('plugin-store-registry', { scope: 'global' })
    this.npmCache = ctx.storage.createDatabase('plugin-store-npm', { scope: 'global' })
    this.flags = ctx.storage.createDatabase('plugin-store', { scope: 'global' })
    ctx.inject(['preferencesUI', 'modal'], (ctx) => {
      ctx.preferencesUI.defineCategory({
        name: 'plugin-store',
        label: 'pluginStore.title',
        index: 90,
        render: (container) => renderPluginStore(ctx, this, container),
      })
    })
  }

  private get logger() {
    return this.ctx.logger('PLUGIN_STORE')
  }

  protected start() {
    this.prefs.watch('plugins', () => void this.reconcile())
    void this.reconcile()
    void this.checkAprilFool()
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
   * to any cached copy. `refresh` skips the cache and the HTTP cache.
   */
  async getRegistry(
    url: string,
    options: { refresh?: boolean } = {}
  ): Promise<PluginStoreRegistry> {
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
  peekRegistry(url: string): PluginStoreRegistry | undefined {
    this.version[0]()
    return this.known.get(url)
  }

  private remember(url: string, registry: PluginStoreRegistry) {
    this.known.set(url, registry)
    this.touch()
    return registry
  }

  private async readCache(url: string, ttl?: number) {
    const data = ttl ? await this.cache.get(url, ttl) : (await this.cache.getEntry(url))?.value
    if (!data) return
    try {
      // A cache written by an older build may not match the current shape: validate it again
      return this.remember(url, PluginStoreRegistrySchema(data as any))
    } catch (error) {
      this.logger.warn('Dropping invalid cached registry', url, error)
      await this.cache.delete(url)
    }
  }

  private fetchRegistry(url: string, noCache: boolean): Promise<PluginStoreRegistry> {
    const running = this.fetching.get(url)
    if (running && !noCache) return running
    const task = (async () => {
      const response = await timedFetch(this.fetchUrlOf(url), {
        cache: noCache ? 'no-store' : 'default',
      })
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`)
      const data = await response.json()
      if (data?.manifest_version !== PLUGIN_STORE_REGISTRY_MANIFEST_VERSION) {
        throw new RegistryVersionError(url, data?.manifest_version)
      }
      const registry = PluginStoreRegistrySchema(data)
      await this.cache.set(url, registry)
      this.remember(url, registry)
      this.ctx.emit('plugin-store/registry-fetched', { url, registry })
      return registry
    })().finally(() => {
      if (this.fetching.get(url) === task) this.fetching.delete(url)
    })
    this.fetching.set(url, task)
    return task
  }

  /** Re-fetch every configured registry. Values are the manifest or the error. */
  async refreshRegistries(): Promise<Record<string, PluginStoreRegistry | Error>> {
    const urls = this.registries
    const results = await Promise.allSettled(
      urls.map((url) => this.getRegistry(url, { refresh: true }))
    )
    const out: Record<string, PluginStoreRegistry | Error> = {}
    results.forEach((r, i) => {
      out[urls[i]] = r.status === 'fulfilled' ? r.value : toError(r.reason)
    })
    await this.npmCache.clear()
    void this.reconcile()
    return out
  }

  /** Fetch, validate and save a registry. Throws when unreachable or invalid. */
  async addRegistry(url: string): Promise<PluginStoreRegistry> {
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
      await this.prefs.set(
        'plugins',
        this.installed.map((p) => (p.registry === url ? { ...p, registry: v2 } : p))
      )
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
    await this.save({ registry: NPM_SOURCE, id: info.name, enabled: true, range })
    await this.reconcile()
    this.ctx.emit('plugin-store/plugin-installed', { url: NPM_SOURCE, pkg })
    return this.states.get(keyOf(NPM_SOURCE, info.name))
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
    return this.startPlugin(
      pkg.id,
      { 'data-plugin-package': href },
      {
        styles: (info.manifest.styles ?? []).map(file),
        plugin: mod.default,
      }
    )
  }

  /**
   * Move an npm plugin to the newer version outside its range that the store reported. Throws
   * {@link PluginPeerError} and keeps the current version when the newer one's peerDependencies
   * are not satisfied: once saved, the old version could not be installed back.
   */
  async upgrade(registry: string, id: string) {
    const state = this.states.get(keyOf(registry, id))
    const entry = this.installed.find((p) => p.registry === registry && p.id === id)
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
    const owner = findPackageOwner(this.states.values(), registry, id, packageName)
    if (owner) throw new Error(`${packageName} is already installed from ${owner}`)
  }

  private async save(entry: InstalledPlugin) {
    const rest = this.installed.filter((p) => p.registry !== entry.registry || p.id !== entry.id)
    await this.prefs.set('plugins', [...rest, entry])
  }

  // ====== installed plugins ======

  get installed(): InstalledPlugin[] {
    return this.prefs.get('plugins').map((p) => ({ ...p, enabled: p.enabled !== false }))
  }

  isInstalled(registry: string, id: string) {
    return this.installed.some((p) => p.registry === registry && p.id === id)
  }

  /** Runtime state of an installed plugin. Reactive in Solid UI. */
  /**
   * The installed plugin found in `scopes` (a caller's scope chain), if any. A scope chain passes
   * through a plugin's runtime, not its fork; each plugin's runtime is its own, as `startPlugin`
   * creates a new plugin object every time.
   */
  pluginOf(scopes: object[]): { registry: string; id: string } | undefined {
    for (const [key, fork] of this.forks) {
      if (!scopes.includes(fork.runtime)) continue
      const cut = key.lastIndexOf('\n')
      return { registry: key.slice(0, cut), id: key.slice(cut + 1) }
    }
  }

  /** Namespaces of the settings forms a loaded plugin defined, for its settings button. */
  settingsOf(registry: string, id: string): string[] {
    this.version[0]()
    const fork = this.forks.get(keyOf(registry, id))
    if (!fork) return []
    return this.ctx.preferences
      .getDefinitions()
      .filter((d) => d.form && d.scopes.includes(fork.runtime))
      .map((d) => d.namespace)
  }

  getState(registry: string, id: string): PluginState | undefined {
    this.version[0]()
    return this.states.get(keyOf(registry, id))
  }

  /**
   * Peer problems `pkg` would have if installed now, given the plugins currently loaded.
   * Empty when it can be installed. Reactive in Solid UI.
   */
  checkPackage(registry: string, pkg: PluginStorePackage): PeerProblem[] {
    this.version[0]()
    const key = keyOf(registry, pkg.id)
    const candidates: PeerCandidate[] = [...this.states.values()]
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
    for (const state of this.states.values()) {
      const name = state.pkg && packageNameOf(state.pkg)
      if (name) names.add(name)
    }
    return names
  }

  /** Find a package by its npm name in the known registries (to show peers by display name). */
  findPackageByName(packageName: string): PluginStorePackage | undefined {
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
    await this.save({ registry, id, enabled: true, ...(range ? { range } : {}) })
    await this.reconcile()
    this.ctx.emit('plugin-store/plugin-installed', { url: registry, registry: info, pkg })
    return this.states.get(keyOf(registry, id))
  }

  /** Unload and forget a plugin. Scripts of `autoload` plugins stay until the page reloads. */
  async uninstall(registry: string, id: string) {
    if (!this.isInstalled(registry, id)) return
    await this.prefs.set(
      'plugins',
      this.installed.filter((p) => p.registry !== registry || p.id !== id)
    )
    await this.reconcile()
    this.ctx.emit('plugin-store/plugin-uninstalled', {
      url: registry,
      id,
      registry: registry === NPM_SOURCE ? undefined : this.known.get(registry),
    })
  }

  /** Keep a plugin installed but (not) loaded. */
  async setEnabled(registry: string, id: string, enabled: boolean) {
    await this.prefs.set(
      'plugins',
      this.installed.map((p) => (p.registry === registry && p.id === id ? { ...p, enabled } : p))
    )
    await this.reconcile()
  }

  // ====== loading ======

  /**
   * Bring loaded plugins in line with the preferences: load what is enabled and satisfiable,
   * dispose the rest. Runs are serialized; calls while one is waiting share it.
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

  private setState(state: PluginState) {
    this.states.set(keyOf(state.registry, state.id), state)
    this.touch()
  }

  private unload(key: string) {
    this.forks.get(key)?.dispose()
    this.forks.delete(key)
    this.loadedFrom.delete(key)
  }

  private async doReconcile() {
    if (!this.ctx.scope.isActive) return
    const entries = this.installed
    const wanted = new Set(entries.map((p) => keyOf(p.registry, p.id)))
    for (const key of [...this.forks.keys()]) if (!wanted.has(key)) this.unload(key)
    for (const key of [...this.states.keys()]) if (!wanted.has(key)) this.states.delete(key)
    this.touch()

    const resolved = await Promise.all(entries.map((entry) => this.resolveEntry(entry)))
    if (!this.ctx.scope.isActive) return

    const loadable: typeof resolved = []
    for (const item of resolved) {
      const { entry, registry, pkg, npm, error } = item
      const base = { registry: entry.registry, id: entry.id, pkg, npm }
      const key = keyOf(entry.registry, entry.id)
      if (!entry.enabled) {
        this.unload(key)
        this.setState({ ...base, status: 'disabled' })
      } else if (error) {
        this.unload(key)
        this.setState({ ...base, status: 'error', error })
      } else if (!registry || !pkg) {
        this.unload(key)
        this.setState({ ...base, status: 'missing', missing: registry ? 'package' : 'registry' })
      } else {
        loadable.push(item)
      }
    }

    const blocked = checkPeers(
      loadable.map(({ entry, pkg }) => toCandidate(entry.registry, pkg!)),
      this.hostVersions,
      this.knownPackageNames()
    )
    await Promise.all(
      loadable.map(async ({ entry, registry, pkg, npm }) => {
        const key = keyOf(entry.registry, entry.id)
        const base = { registry: entry.registry, id: entry.id, pkg, npm }
        const problems = blocked.get(key)
        if (problems) {
          this.unload(key)
          this.setState({ ...base, status: 'blocked', problems })
          return
        }
        const from = npm ? `${npm.name}@${npm.version}` : ''
        if (this.forks.has(key) && this.loadedFrom.get(key) !== from) this.unload(key)
        if (this.forks.has(key)) {
          this.setState({ ...base, status: 'active' })
          return
        }
        this.setState({ ...base, status: 'loading' })
        try {
          const fork = await this.load(entry.registry, registry!, pkg!, npm)
          if (fork) {
            this.forks.set(key, fork)
            this.loadedFrom.set(key, from)
          }
          this.setState({ ...base, status: 'active' })
        } catch (error) {
          this.logger.error(`Failed to load plugin ${entry.id}`, error)
          this.setState({ ...base, status: 'error', error: toError(error).message })
        }
      })
    )
  }

  /**
   * Find what an installed entry loads. npm packages resolve to the newest version in the followed
   * range, and the entry is rebuilt from that version (its peers decide whether it loads).
   */
  private async resolveEntry(entry: InstalledPlugin): Promise<{
    entry: InstalledPlugin
    registry?: PluginStoreRegistry | typeof NPM_SOURCE
    pkg?: PluginStorePackage
    npm?: NpmPluginInfo
    error?: string
  }> {
    let registry: PluginStoreRegistry | undefined
    let listed: PluginStorePackage | undefined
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
    registry: PluginStoreRegistry | typeof NPM_SOURCE,
    pkg: PluginStorePackage,
    npm?: NpmPluginInfo
  ): Promise<ForkScope<InPageEdit> | undefined> {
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
    // Disposed or uninstalled while the entry was downloading
    if (!this.ctx.scope.isActive || !this.isInstalled(registryUrl, pkg.id)) return

    return this.startPlugin(pkg.id, attrs, {
      styles: styleUrls,
      script: kind === 'autoload' ? entryUrl : undefined,
      plugin,
    })
  }

  /** Run a loaded plugin with its styles (and classic script) as one fork of this service. */
  private startPlugin(
    id: string,
    attrs: Record<string, string>,
    load: { styles: string[]; script?: string; plugin?: Plugin }
  ): ForkScope<InPageEdit> {
    const logger = this.logger
    return this.ctx.plugin({
      name: `plugin-store:${id}`,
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
        if (load.plugin) ctx.plugin(load.plugin as any)
      },
    })
  }

  /**
   * On April 1st, install the official `april-fool-<year>` plugin once a year if it exists.
   * The flag is set after any attempt (also when refused), so it never nags twice.
   */
  private async checkAprilFool() {
    const now = new Date()
    if (now.getMonth() !== 3 || now.getDate() !== 1) return
    const year = now.getFullYear()
    const flag = `april-fool/${year}`
    if (await this.flags.get(flag)) return
    const registry = OFFICIAL_REGISTRY
    const id = `april-fool-${year}`
    try {
      const info = await this.getRegistry(registry, { refresh: true })
      if (!info.packages.some((p) => p.id === id)) return
      await this.flags.set(flag, 1)
      if (!this.isInstalled(registry, id)) await this.install(registry, id)
    } catch (error) {
      this.logger.debug('April fool plugin not installed', error)
    }
  }
}

function toCandidate(registry: string, pkg: PluginStorePackage): PeerCandidate {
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

export default PluginStoreService
