import {
  Service,
  z,
  type Database,
  type ForkScope,
  type InPageEdit,
  type Plugin,
} from '@inpageedit/engine'
import { createSignal } from 'solid-js'
import { Endpoints } from '../../constants/endpoints'
import { withLocales } from '../../utils/locales'
import { checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'
import {
  PluginStoreRegistrySchema,
  resolveResourceUrl,
  type PluginStorePackage,
  type PluginStoreRegistry,
} from './schema'
import { renderPluginStore } from './ui'
import en from './locales/en.json'

export * from './schema'
export { satisfies, checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'

/** One plugin the user installed, as persisted in preferences. */
export interface InstalledPlugin {
  /** Registry URL */
  registry: string
  /** Package id inside the registry */
  id: string
  enabled: boolean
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
  pkg?: PluginStorePackage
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

declare module '@inpageedit/engine' {
  interface InPageEdit {
    pluginStore: PluginStoreService
  }
  interface Events {
    'plugin-store/registry-fetched'(payload: { url: string; registry: PluginStoreRegistry }): void
    /** The user installed a plugin (not fired when installed plugins load at startup) */
    'plugin-store/plugin-installed'(payload: {
      url: string
      registry: PluginStoreRegistry
      pkg: PluginStorePackage
    }): void
    'plugin-store/plugin-uninstalled'(payload: {
      url: string
      id: string
      registry?: PluginStoreRegistry
    }): void
  }
}

const DEFAULT_REGISTRY = import.meta.env.DEV
  ? import.meta.resolve('/src/__mock__/plugin-registry/index.json')
  : Endpoints.PLUGIN_REGISTRY_URL

const Preferences = z.object({
  registries: z.array(z.string()).default([DEFAULT_REGISTRY]),
  plugins: z
    .array(z.object({ registry: z.string(), id: z.string(), enabled: z.boolean().default(true) }))
    .default([]),
})

/** A registry younger than this is used without asking the network. */
const REGISTRY_TTL = 1000 * 60 * 60 * 24

const keyOf = (registry: string, id: string) => `${registry}\n${id}`

function globalPath(path: string | null | undefined): Plugin | undefined {
  if (!path) return
  return path.split('.').reduce<any>((acc, key) => acc?.[key], globalThis)
}

/**
 * Installs plugins from registries and loads them on top of the preset. Each installed plugin
 * is a fork of this service: uninstalling, disabling or a peer becoming unavailable disposes it.
 */
export class PluginStoreService extends Service {
  static inject = ['preferences', 'i18n', 'storage', 'resourceLoader']

  readonly prefs
  /** Registry offered by "Setup default registry" */
  readonly defaultRegistry = DEFAULT_REGISTRY
  private readonly cache: Database<PluginStoreRegistry>
  private readonly flags: Database<number>
  private readonly fetching = new Map<string, Promise<PluginStoreRegistry>>()
  /** Registries seen this session (fetched or from cache), for peer lookups */
  private readonly known = new Map<string, PluginStoreRegistry>()
  private readonly forks = new Map<string, ForkScope<InPageEdit>>()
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
    const parsed = PluginStoreRegistrySchema.safeParse(data)
    if (parsed.success) return this.remember(url, parsed.data)
    this.logger.warn('Dropping invalid cached registry', url, parsed.error)
    await this.cache.delete(url)
  }

  private fetchRegistry(url: string, noCache: boolean): Promise<PluginStoreRegistry> {
    const running = this.fetching.get(url)
    if (running && !noCache) return running
    const task = (async () => {
      const response = await fetch(url, { cache: noCache ? 'no-store' : 'default' })
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`)
      const registry = PluginStoreRegistrySchema.parse(await response.json())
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

  // ====== installed plugins ======

  get installed(): InstalledPlugin[] {
    return this.prefs.get('plugins').map((p) => ({ ...p, enabled: p.enabled !== false }))
  }

  isInstalled(registry: string, id: string) {
    return this.installed.some((p) => p.registry === registry && p.id === id)
  }

  /** Runtime state of an installed plugin. Reactive in Solid UI. */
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
      for (const pkg of registry.packages) if (pkg.package_name) names.add(pkg.package_name)
    }
    return names
  }

  /** Find a package by its npm name in the known registries (to show peers by display name). */
  findPackageByName(packageName: string): PluginStorePackage | undefined {
    for (const registry of this.known.values()) {
      const pkg = registry.packages.find((p) => p.package_name === packageName)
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
    const rest = this.installed.filter((p) => p.registry !== registry || p.id !== id)
    await this.prefs.set('plugins', [...rest, { registry, id, enabled: true }])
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
      registry: this.known.get(registry),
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
  }

  private async doReconcile() {
    if (!this.ctx.scope.isActive) return
    const entries = this.installed
    const wanted = new Set(entries.map((p) => keyOf(p.registry, p.id)))
    for (const key of [...this.forks.keys()]) if (!wanted.has(key)) this.unload(key)
    for (const key of [...this.states.keys()]) if (!wanted.has(key)) this.states.delete(key)
    this.touch()

    const resolved = await Promise.all(
      entries.map(async (entry) => {
        try {
          const registry = await this.getRegistry(entry.registry)
          return { entry, registry, pkg: registry.packages.find((p) => p.id === entry.id) }
        } catch (error) {
          this.logger.warn(`Registry ${entry.registry} unavailable`, error)
          return { entry, registry: undefined, pkg: undefined }
        }
      })
    )
    if (!this.ctx.scope.isActive) return

    const loadable: typeof resolved = []
    for (const item of resolved) {
      const { entry, registry, pkg } = item
      const base = { registry: entry.registry, id: entry.id, pkg }
      const key = keyOf(entry.registry, entry.id)
      if (!entry.enabled) {
        this.unload(key)
        this.setState({ ...base, status: 'disabled' })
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
      loadable.map(async ({ entry, registry, pkg }) => {
        const key = keyOf(entry.registry, entry.id)
        const base = { registry: entry.registry, id: entry.id, pkg }
        const problems = blocked.get(key)
        if (problems) {
          this.unload(key)
          this.setState({ ...base, status: 'blocked', problems })
          return
        }
        if (this.forks.has(key)) {
          this.setState({ ...base, status: 'active' })
          return
        }
        this.setState({ ...base, status: 'loading' })
        try {
          const fork = await this.load(entry.registry, registry!, pkg!)
          if (fork) this.forks.set(key, fork)
          this.setState({ ...base, status: 'active' })
        } catch (error) {
          this.logger.error(`Failed to load plugin ${entry.id}`, error)
          this.setState({ ...base, status: 'error', error: toError(error).message })
        }
      })
    )
  }

  private async load(
    registryUrl: string,
    registry: PluginStoreRegistry,
    pkg: PluginStorePackage
  ): Promise<ForkScope<InPageEdit> | undefined> {
    const { kind, entry, styles, main_export } = pkg.loader
    const resolve = (path: string) => resolveResourceUrl(path, registry.base_url, registryUrl)
    const entryUrl = kind === 'styles' ? undefined : resolve(entry || 'index.js')
    const styleUrls = (styles ?? []).map(resolve)
    const attrs = { 'data-plugin-registry': registryUrl, 'data-plugin-id': pkg.id }

    let plugin: Plugin | undefined
    if (kind === 'module') {
      const mod = await import(/* @vite-ignore */ entryUrl!)
      plugin = main_export ? mod[main_export] : mod.default
    } else if (kind === 'umd') {
      plugin = globalPath(main_export)
      if (!plugin) {
        await this.ctx.resourceLoader.loadScript(entryUrl!, attrs)
        plugin = globalPath(main_export)
      }
    }
    if ((kind === 'module' || kind === 'umd') && !plugin) {
      throw new Error(`Export "${main_export || 'default'}" not found in ${entryUrl}`)
    }
    // Disposed or uninstalled while the entry was downloading
    if (!this.ctx.scope.isActive || !this.isInstalled(registryUrl, pkg.id)) return

    const logger = this.logger
    return this.ctx.plugin({
      name: `plugin-store:${pkg.id}`,
      apply(ctx: InPageEdit) {
        for (const url of styleUrls) {
          ctx.resourceLoader
            .loadStyle(url, attrs)
            .catch((e) => logger.warn(`Style ${url} failed`, e))
        }
        if (kind === 'autoload') {
          ctx.resourceLoader
            .loadScript(entryUrl!, attrs)
            .catch((e) => logger.warn(`Script ${entryUrl} failed`, e))
        }
        if (plugin) ctx.plugin(plugin as any)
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
    const registry = Endpoints.PLUGIN_REGISTRY_URL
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
    packageName: pkg.package_name ?? undefined,
    version: pkg.version,
    peerDependencies: pkg.peer_dependencies ?? undefined,
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

export default PluginStoreService
