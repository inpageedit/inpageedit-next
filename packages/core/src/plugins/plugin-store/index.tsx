import { InPageEdit, Schema } from '@/InPageEdit'
import { ForkScope, Inject } from '@cordisjs/core'
import { defineAsyncComponent, type App as VueApp } from 'vue'
import { PluginStorePackage, PluginStoreRegistry, PluginStoreSchemas } from './schema'
import { checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'
import { AbstractIPEStorageManager } from '@/services/storage/index.js'

declare module '@/InPageEdit' {
  interface InPageEdit {
    store: PluginPluginStore
  }
  interface PreferencesMap {
    'pluginStore.registries': string[]
    'pluginStore.plugins': { source?: 'online_manifest' | 'npm'; registry: string; id: string }[]
    'pluginStore.cdnForNpm': string
  }
  interface Events {
    'plugin-store/registry-fetched'(payload: {
      ctx: InPageEdit
      registry: PluginStoreRegistry
    }): void
    'plugin-store/registry-not-found'(payload: { ctx: InPageEdit; registryUrl: string }): void
    'plugin-store/registry-removed'(payload: { ctx: InPageEdit; registryUrl: string }): void
    'plugin-store/plugin-installed'(payload: {
      ctx: InPageEdit
      registry: PluginStoreRegistry
      id: string
      // 新安装 or 通过用户配置加载
      by: 'new-added' | 'user-preference'
    }): void
    'plugin-store/plugin-uninstalled'(payload: {
      ctx: InPageEdit
      registry: PluginStoreRegistry
      id: string
    }): void
    /** The set of installed plugins blocked by unsatisfied peerDependencies changed */
    'plugin-store/peer-status-changed'(payload: { ctx: InPageEdit }): void
  }
}

export { satisfies, checkPeers, type PeerCandidate, type PeerProblem } from './peer-deps'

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

interface PluginRef {
  registry: string
  pkg: PluginStorePackage
}

const keyOf = (registry: string, id: string) => `${registry}#${id}`

const toCandidate = ({ registry, pkg }: PluginRef): PeerCandidate => ({
  key: keyOf(registry, pkg.id),
  packageName: pkg.package_name,
  version: pkg.version,
  peerDependencies: pkg.peer_dependencies,
})

export type PluginStoreRegistrySource = 'online_manifest' | 'npm'

const tryGetGlobalPlugin = (main_export: string) => {
  if (!main_export) return null
  try {
    return main_export
      .split('.')
      .reduce<any>((acc, key) => (acc == null ? acc : acc[key]), globalThis as any)
  } catch {
    return null
  }
}

/**
 * 解析资源URL
 * @param resourcePath - entry或style路径，可能是相对路径或完整URL
 * @param baseUrl - registry中的base_url，可能是完整URL或相对路径
 * @param registryUrl - registry的URL（必须是绝对URL，作为相对baseUrl时的基准）
 * @returns 解析后的完整URL
 */
const resolveResourceUrl = (resourcePath: string, baseUrl: string, registryUrl: string): string => {
  // 完整URL：直接返回
  if (/^https?:\/\//i.test(resourcePath)) return resourcePath

  // 兜底：规范化一个“带尾斜杠”的 helper
  const ensureSlash = (s: string) => (s.endsWith('/') ? s : s + '/')

  // 如果 baseUrl 是完整URL：直接用它当基准（并确保目录语义）
  if (/^https?:\/\//i.test(baseUrl)) {
    const normalizedBase = ensureSlash(baseUrl)
    return new URL(resourcePath, normalizedBase).href
  }

  // baseUrl 是相对路径（如 './' 或 '/plugins'）
  // 先把 baseUrl 相对于 registryUrl 解析成绝对URL
  // 注意：当 baseUrl 是 '/plugins' 这种根相对路径时，new URL 会以 registryUrl 的 origin 作为根。
  const registryAbs = (() => {
    try {
      return new URL(registryUrl).href
    } catch {
      // 极端情况（开发环境传了相对 registry），用页面 origin 兜底
      return new URL(registryUrl, location.origin).href
    }
  })()

  const resolvedBaseUrl = new URL(ensureSlash(baseUrl), registryAbs).href
  return new URL(resourcePath, resolvedBaseUrl).href
}

@Inject(['storage', 'preferences', 'resourceLoader', '$'])
export class PluginPluginStore extends BasePlugin {
  // re-export for external usage
  static readonly PluginStoreSchemas = PluginStoreSchemas
  static REGISTRY_INFO_CACHE_TTL = 1000 * 60 * 60 * 24 // 1 day
  static REGISTRY_INFO_STORAGE_NAME = 'plugin-store-registry'
  static REGISTRY_ETAG_STORAGE_NAME = 'psreg-etag'
  private regInfoDB: AbstractIPEStorageManager<PluginStoreRegistry>

  constructor(public ctx: InPageEdit) {
    super(ctx, {}, 'plugin-store')
    ctx.set('store', this)
    this.regInfoDB = ctx.storage.createDatabase<PluginStoreRegistry>(
      PluginPluginStore.REGISTRY_INFO_STORAGE_NAME,
      PluginPluginStore.REGISTRY_INFO_CACHE_TTL,
      1,
      'indexedDB'
    )
  }

  protected async start() {
    this._installUserPlugins()
    this._checkAprilFool()
    this._injectPreferenceUI()
  }

  /**
   * On April 1st each year, auto-install the official April Fool plugin
   * named `april-fool-{year}` if it exists in the official registry.
   * Only triggers once per year, only from the official registry.
   */
  private async _checkAprilFool() {
    const now = new Date()
    if (now.getMonth() !== 3 || now.getDate() !== 1) return

    const year = now.getFullYear()
    const storageKey = `InPageEdit:april-fool-auto/${year}`
    if (localStorage.getItem(storageKey)) return

    const officialRegistry = Endpoints.PLUGIN_REGISTRY_URL
    const pluginId = `april-fool-${year}`

    try {
      // Force a no-cache fetch so a stale cached registry won't hide a newly published plugin
      const registryInfo = await this.getRegistryInfo(officialRegistry, 'online_manifest', true)
      if (!registryInfo?.packages?.some((p) => p.id === pluginId)) {
        this.logger.debug('No april fool plugin found in the official registry')
        return
      }

      const fork = await this.installAndSetPreference(
        officialRegistry,
        pluginId,
        'online_manifest',
        'new-added'
      )

      // Set a flag to avoid re-triggering within the same year,
      // even if the plugin is later uninstalled by the user,
      // or installation fails for some reason (e.g. network issue), it's good enough for the spirit of April Fool
      localStorage.setItem(storageKey, '1')

      console.info(`April Fool plugin "${pluginId}" status: ${fork ? 'installed' : 'failed'}`) // will be dropped by bundler
    } catch (e) {
      // Silent fail — not critical; will retry on next page load
      console.error('Failed to auto-install april fool plugin', e) // will be dropped by bundler
    }
  }

  private async _installUserPlugins() {
    const prefs = await this.ctx.preferences.get('pluginStore.plugins', [])
    if (!prefs?.length) {
      return
    }
    // Peers are checked across all installed plugins at once, so every registry is resolved first
    const resolved = await Promise.all(
      prefs.map(async (pref) => {
        const info = await this.getRegistryInfo(pref.registry, pref.source).catch(() => null)
        const pkg = info?.packages.find((p) => p.id === pref.id)
        return { pref, pkg }
      })
    )
    const blocked = checkPeers(
      resolved.flatMap(({ pref, pkg }) =>
        pkg ? [toCandidate({ registry: pref.registry, pkg })] : []
      ),
      this.hostVersions,
      this.knownPackageNames()
    )
    for (const { pref, pkg } of resolved) {
      const problems = blocked.get(keyOf(pref.registry, pref.id))
      if (pkg && problems) {
        this.logger.warn(`Plugin ${pref.id} is not loaded: unsatisfied peerDependencies`, problems)
        this._blockedPlugins.set(keyOf(pref.registry, pref.id), {
          registry: pref.registry,
          pkg,
          problems,
        })
        continue
      }
      this.install(pref.registry, pref.id, pref.source, 'user-preference')
    }
    if (blocked.size) this.ctx.emit('plugin-store/peer-status-changed', { ctx: this.ctx })
  }

  // ====== peerDependencies ======

  /** Registries seen this session (fetched or from cache), for peer lookups */
  private _knownRegistries = new Map<string, PluginStoreRegistry>()
  /** Plugins loaded or loading, by `registry#id` */
  private _loadedPackages = new Map<string, PluginRef>()
  /** Installed plugins not loaded because of unsatisfied peers, by `registry#id` */
  private _blockedPlugins = new Map<string, PluginRef & { problems: PeerProblem[] }>()

  /** Versions peerDependencies are checked against */
  /**
   * Versions the host provides. The engine ships inside core and shares its version, so a plugin
   * written for 1.0 (`@inpageedit/engine: ^1`) is refused here instead of crashing.
   */
  get hostVersions(): Record<string, string> {
    // Dev servers append `-dev.<date>`; drop it so the dev page judges peers like the release does
    const version = this.ctx.version.replace(/-dev\.\d+$/, '')
    return { '@inpageedit/core': version, '@inpageedit/engine': version }
  }

  /** Every plugin package name the known registries list; peers on other names are ignored. */
  knownPackageNames(): Set<string> {
    const names = new Set<string>()
    for (const registry of this._knownRegistries.values()) {
      for (const pkg of registry.packages) if (pkg.package_name) names.add(pkg.package_name)
    }
    return names
  }

  /** Find a package by its npm name in the known registries (to show peers by display name). */
  findPackageByName(packageName: string): PluginStorePackage | undefined {
    for (const registry of this._knownRegistries.values()) {
      const pkg = registry.packages.find((p) => p.package_name === packageName)
      if (pkg) return pkg
    }
  }

  /**
   * Peer problems `pkg` would have if installed now, given the plugins currently loaded.
   * Empty when it can be installed.
   */
  checkPackage(registry: string, pkg: PluginStorePackage): PeerProblem[] {
    const key = keyOf(registry, pkg.id)
    const candidates = [...this._loadedPackages.values()]
      .filter((ref) => keyOf(ref.registry, ref.pkg.id) !== key)
      .map(toCandidate)
    candidates.push(toCandidate({ registry, pkg }))
    return checkPeers(candidates, this.hostVersions, this.knownPackageNames()).get(key) ?? []
  }

  /** Peer problems of an installed plugin that was not loaded because of them */
  getPeerProblems(registry: string, id: string): PeerProblem[] | undefined {
    return this._blockedPlugins.get(keyOf(registry, id))?.problems
  }

  /**
   * Re-check every installed plugin after one was added or removed: unload plugins whose peers
   * are gone, load blocked plugins whose peers are now satisfied.
   */
  private _reconcilePeers() {
    const refs = [...this._loadedPackages.values(), ...this._blockedPlugins.values()]
    const blocked = checkPeers(refs.map(toCandidate), this.hostVersions, this.knownPackageNames())
    let changed = false
    for (const ref of refs) {
      const key = keyOf(ref.registry, ref.pkg.id)
      const problems = blocked.get(key)
      if (problems && this._loadedPackages.has(key)) {
        this.logger.warn(`Plugin ${ref.pkg.id} is unloaded: unsatisfied peerDependencies`, problems)
        void this._unload(ref.registry, ref.pkg.id).then((fork) => fork?.dispose())
        this._blockedPlugins.set(key, { ...ref, problems })
        changed = true
      } else if (problems) {
        this._blockedPlugins.set(key, { ...ref, problems })
      } else if (this._blockedPlugins.has(key)) {
        this._blockedPlugins.delete(key)
        this.install(ref.registry, ref.pkg.id, 'online_manifest', 'user-preference')
        changed = true
      }
    }
    if (changed) this.ctx.emit('plugin-store/peer-status-changed', { ctx: this.ctx })
  }

  private async _createManagementApp() {
    const ctx = await this.ctx.withInject(['store'])
    const PluginStoreApp = defineAsyncComponent(() => import('./components/PluginStoreApp.vue'))
    const app = createVueAppWithIPE(ctx, PluginStoreApp)
    return app
  }

  private async _injectPreferenceUI() {
    const ctx = this.ctx
    const $ = ctx.$

    ctx.preferences.defineCategory({
      name: 'plugin-store',
      label: $`Plugin Store`,
      description: $`Plugin Store`,
      index: 90,
      autoGenerateForm: false,
      customRenderer: async ({ onUnmount }) => {
        const container = <div id="ipe-plugin-store-preferences-vue"></div>
        const app = await this._createManagementApp()
        app.mount(container)

        onUnmount(() => {
          app.unmount()
          this.ctx.logger.debug('Plugin Store preferences app unmounted')
        })

        return (
          <section>
            {container}
            {/* <div className="theme-ipe-prose">
              <hr />
              <div style={{ textAlign: 'center', marginBottom: '1em', fontSize: '0.8em' }}>
                🚫 DO NOT edit fields below manually 🚫
              </div>
            </div> */}
          </section>
        )
      },
    })

    ctx.preferences.registerCustomConfig(
      'plugin-store',
      Schema.object({
        'pluginStore.registries': Schema.array(Schema.string())
          .default([
            import.meta.env.PROD
              ? Endpoints.PLUGIN_REGISTRY_URL
              : import.meta.resolve('/src/__mock__/plugin-registry/index.json'),
          ])
          .description($`Registry URLs`)
          .hidden(),
        'pluginStore.cdnForNpm': Schema.string()
          .description($`CDN to install packages from npm`)
          .default('https://cdn.jsdelivr.net/npm/{{ package }}{{ version ? "@" + version : "" }}')
          .hidden(),
        'pluginStore.plugins': Schema.array(
          Schema.object({
            source: Schema.union(['online_manifest', 'npm']).default('online_manifest'),
            registry: Schema.string().required(),
            id: Schema.string().required(),
          })
        )
          .description($`Installed plugins`)
          .default([])
          .hidden(),
      }),
      'plugin-store'
    )
  }

  async showModal() {
    const modal = this.ctx.modal.show({
      title: $`Plugin Store`,
      sizeClass: 'small',
    })
    const container = <section id="ipe-plugin-store-vue"></section>
    modal.setContent(container)
    const app = await this._createManagementApp()
    app.mount(container)
    modal.on(modal.Event.Close, () => {
      app.unmount()
    })
    return modal
  }

  private _installedPlugins = new Map<string, Promise<ForkScope<InPageEdit> | null>>()
  /**
   * Load a plugin. With `_by: 'new-added'`, throws {@link PluginPeerError} without loading when
   * its peerDependencies are not satisfied by the core and the loaded plugins.
   * `'user-preference'` skips that check: the caller has checked all installed plugins together.
   */
  async install(
    registry: string,
    id: string,
    source: PluginStoreRegistrySource = 'online_manifest',
    _by: 'new-added' | 'user-preference' = 'new-added'
  ): Promise<ForkScope<InPageEdit> | null> {
    const registryInfo = await this.getRegistryInfo(registry, source)
    if (!registryInfo) {
      this.ctx.logger.warn(`Registry ${registry} not found`)
      return null
    }
    const key = keyOf(registry, id)
    if (this._installedPlugins.has(key)) {
      return (await this._installedPlugins.get(key)) ?? null
    }
    const pkg = registryInfo.packages.find((p) => p.id === id)
    if (pkg && _by === 'new-added') {
      const problems = this.checkPackage(registry, pkg)
      if (problems.length) throw new PluginPeerError(pkg, problems)
    }
    if (pkg) this._loadedPackages.set(key, { registry, pkg })
    // 2) 把 registry 原始 URL 传进去，供 URL 解析使用
    const scope = this._installOneByRegistryInfo(registry, registryInfo, id)
    this._installedPlugins.set(key, scope)
    const fork = await scope.catch((e) => {
      this._loadedPackages.delete(key)
      throw e
    })
    if (!fork) this._loadedPackages.delete(key)
    if (fork && _by === 'new-added') this._reconcilePeers()
    if (fork) {
      this.ctx.emit('plugin-store/plugin-installed', {
        ctx: this.ctx,
        registry: registryInfo,
        id,
        by: _by,
      })
    }
    return fork
  }
  async uninstall(registry: string, id: string): Promise<boolean> {
    const key = keyOf(registry, id)
    if (this._blockedPlugins.delete(key)) {
      this.ctx.emit('plugin-store/peer-status-changed', { ctx: this.ctx })
    }
    const unloading = this._unload(registry, id)
    this._reconcilePeers()
    const scope = await unloading
    if (scope === undefined) {
      return true // not installed or already uninstalled
    }
    if (scope) {
      const disposed = scope.dispose?.() ?? true // disposed successfully
      try {
        const registryInfo =
          (await this.getRegistryCache(registry)) ||
          (await this.getRegistryInfo(registry).catch(() => null))
        if (registryInfo) {
          this.ctx.emit('plugin-store/plugin-uninstalled', {
            ctx: this.ctx,
            registry: registryInfo,
            id,
          })
        }
      } catch {}
      return disposed
    }
    return true // not a plugin, just removed from the list
  }

  /**
   * Forget a loaded plugin synchronously, then resolve its fork (`undefined` when it was not
   * loaded). The caller disposes the fork.
   */
  private async _unload(
    registry: string,
    id: string
  ): Promise<ForkScope<InPageEdit> | null | undefined> {
    const key = keyOf(registry, id)
    const promise = this._installedPlugins.get(key)
    this._loadedPackages.delete(key)
    this._installedPlugins.delete(key)
    return promise
  }

  async addToPreferences(registry: string, id: string) {
    let prefs =
      (await this.ctx.preferences.get<{ registry: string; id: string }[]>('pluginStore.plugins')) ||
      []
    const existed = prefs.some((p) => p.registry === registry && p.id === id)
    if (existed) {
      return true
    }
    prefs.push({ registry, id })
    await this.ctx.preferences.set('pluginStore.plugins', prefs)
    return true
  }
  async removeFromPreferences(registry: string, id: string) {
    let prefs =
      (await this.ctx.preferences.get<{ registry: string; id: string }[]>('pluginStore.plugins')) ||
      []
    prefs = prefs.filter((p) => p.registry !== registry || p.id !== id)
    await this.ctx.preferences.set('pluginStore.plugins', prefs)
    return true
  }

  async installAndSetPreference(
    registry: string,
    id: string,
    source: PluginStoreRegistrySource = 'online_manifest',
    by: 'new-added' | 'user-preference' = 'new-added'
  ) {
    const fork = await this.install(registry, id, source, by)
    if (fork) {
      await this.addToPreferences(registry, id)
    }
    return fork
  }
  async uninstallAndRemovePreference(registry: string, id: string) {
    await this.removeFromPreferences(registry, id)
    return this.uninstall(registry, id)
  }

  // 3) 增加 registryUrl 参数
  private async _installOneByRegistryInfo(
    registryUrl: string,
    registryInfo: PluginStoreRegistry,
    id: string
  ): Promise<ForkScope<InPageEdit> | null> {
    const baseUrl = registryInfo.base_url
    const pkg = registryInfo.packages.find((p) => p.id === id)
    if (!pkg) {
      this.ctx.logger.warn(`Package ${id} not found in registry ${registryUrl}`)
      return null
    }

    const loader = pkg.loader
    const { kind, entry = 'index.js', styles = [], main_export = null } = loader

    // 4) 统一用 resolveResourceUrl 解析入口
    let entryUrl: string | null = null
    if (kind !== 'styles') {
      if (!entry) {
        this.ctx.logger.warn(`Entry url missing for ${id}`, loader)
        return null
      }
      try {
        entryUrl = resolveResourceUrl(entry, baseUrl, registryUrl)
      } catch (e) {
        this.ctx.logger.warn(
          `Failed to resolve entry "${entry}" with base "${baseUrl}" and registry "${registryUrl}"`,
          e
        )
        return null
      }
    }

    const datasets = {
      'data-plugin-registry': registryUrl,
      'data-plugin-id': id,
    }

    let fork: ForkScope<InPageEdit> | null = null

    switch (kind) {
      case 'autoload': {
        fork = this.ctx.plugin({
          inject: ['resourceLoader'],
          name: `plugin-store-${registryUrl}-${id}`,
          apply: (ctx) => {
            if (!entryUrl) return
            ctx.resourceLoader.loadScript(entryUrl, { ...datasets })
          },
        })
        break
      }
      case 'module': {
        if (!entryUrl) {
          this.ctx.logger.warn(`Entry url missing for module kind, package ${id}`)
          return null
        }
        const apply = await import(/* @vite-ignore */ entryUrl).then(
          (m) => (main_export ? m[main_export] : m.default) ?? m
        )
        if (!apply) {
          this.ctx.logger.warn(`Main export ${main_export} not found in module ${entryUrl}`)
          return null
        }
        fork = this.ctx.plugin(apply)
        break
      }
      case 'umd': {
        let apply = tryGetGlobalPlugin(main_export!)
        if (!apply) {
          if (!entryUrl) {
            this.ctx.logger.warn(`Entry url missing for umd kind, package ${id}`)
            return null
          }
          await this.ctx.resourceLoader.loadScript(entryUrl, { ...datasets })
          apply = tryGetGlobalPlugin(main_export!)
        }
        if (!apply) {
          this.ctx.logger.warn(
            `Main export ${main_export} not found on globalThis after loading ${entryUrl}`
          )
          return null
        }
        fork = this.ctx.plugin(apply)
        break
      }
      case 'styles': {
        // 没有脚本，仅样式。下面统一样式注入逻辑会覆盖
        break
      }
    }

    // 5) 统一解析并注入样式（兼容绝对URL与相对 + base_url 的组合）
    if (styles && styles.length > 0) {
      let urls: string[] = []
      try {
        urls = styles.map((u) => resolveResourceUrl(u, baseUrl, registryUrl)).filter(Boolean)
      } catch (e) {
        this.ctx.logger.warn(`Failed to resolve styles for ${id}`, styles, e)
      }

      // 确保存在父 fork
      fork ||= this.ctx.plugin({ name: `plugin-store-${registryUrl}-${id}`, apply() {} })

      // 在子插件里加载样式，并在卸载时清理
      fork.ctx.plugin({
        inject: ['resourceLoader'],
        name: `plugin-store-${registryUrl}-${id}-styles`,
        apply: (ctx) => {
          urls.forEach((u) => ctx.resourceLoader.loadStyle(u, { ...datasets }))
          ctx.on('dispose', () => {
            try {
              urls.forEach((u) => ctx.resourceLoader.removeStyle(u))
            } catch (e) {
              console.info('styles cleanup failed', e)
            }
          })
        },
      })
    }

    return fork
  }

  validateRegistry(data: any): PluginStoreRegistry {
    return PluginStoreSchemas.Registry(data)
  }

  async getRegistryInfo(
    registry: string,
    source: PluginStoreRegistrySource = 'online_manifest',
    noCache = false
  ): Promise<PluginStoreRegistry> {
    try {
      let info: PluginStoreRegistry
      switch (source) {
        case 'online_manifest': {
          info = await this._fetchOnlineRegistryInfo(registry, noCache)
          this.logger.debug('Fetched registry info from online manifest', info)
          this.setRegistryCache(registry, info)
          this._knownRegistries.set(registry, info)
          break
        }
        default: {
          throw new Error(`Unsupported registry source: ${source}`)
        }
      }

      return info
    } catch (e) {
      this.ctx.logger.warn('Failed to fetch registry info', e)
    }

    const info = await this.getRegistryCache(registry)
    if (!info) {
      this.ctx.emit('plugin-store/registry-not-found', {
        ctx: this.ctx,
        registryUrl: registry,
      })
      throw new Error(`Failed to fetch registry info: ${registry}`)
    }
    this._knownRegistries.set(registry, info)
    return info
  }

  private _onlineRegistryQueries = new Map<string, Promise<PluginStoreRegistry>>()
  private async _fetchOnlineRegistryInfo(
    registry: string,
    noCache = false
  ): Promise<PluginStoreRegistry> {
    if (!noCache && this._onlineRegistryQueries.has(registry)) {
      return await this._onlineRegistryQueries.get(registry)!
    }
    const task = async () => {
      const payload: RequestInit = {
        method: 'GET',
      }
      if (noCache) {
        payload.cache = 'no-store'
      }
      const response = await fetch(registry, payload)
      const data = await response.json()
      const validated = this.validateRegistry(data)
      // 成功在线获取并校验后触发事件
      this.ctx.emit('plugin-store/registry-fetched', {
        ctx: this.ctx,
        registry: validated,
      })
      return validated
    }
    const promise = task()
    this._onlineRegistryQueries.set(registry, promise)
    return await promise
  }

  private async getRegistryCache(registry: string) {
    const data = await this.regInfoDB.get(registry)
    if (data) {
      try {
        const validated = this.validateRegistry(data)
        return validated
      } catch (e) {
        this.ctx.logger.warn('Invalid cached registry', e, data)
        this.regInfoDB.delete(registry)
      }
    }
    return null
  }
  private async setRegistryCache(registry: string, data: PluginStoreRegistry) {
    return this.regInfoDB.set(registry, data)
  }
  private async deleteRegistryCache(registry: string) {
    await this.regInfoDB.delete(registry)
    this.ctx.emit('plugin-store/registry-removed', {
      ctx: this.ctx,
      registryUrl: registry,
    })
  }
  async clearAllRegistryCaches() {
    await this.regInfoDB.clear()
    this.ctx.logger.debug('All registry caches cleared')
  }

  /**
   * 刷新指定 registry 的缓存（重新从网络获取）
   */
  async refreshRegistryCache(registry: string): Promise<PluginStoreRegistry> {
    const data = await this.getRegistryInfo(registry, 'online_manifest', true)
    if (!data) {
      throw new Error(`Failed to refresh registry cache: ${registry}`)
    }
    this.ctx.logger.debug('Registry cache refreshed:', registry)
    return data
  }

  /**
   * 刷新所有已配置的 registry 缓存
   */
  async refreshAllRegistryCaches(): Promise<Record<string, PluginStoreRegistry | null>> {
    const registryUrls = (await this.ctx.preferences.get('pluginStore.registries')) || []
    const responses = await Promise.allSettled(
      registryUrls.map((url) => this.refreshRegistryCache(url))
    )
    const results: Record<string, PluginStoreRegistry | null> = {}
    for (const [index, response] of responses.entries()) {
      if (response.status === 'fulfilled') {
        results[registryUrls[index]] = response.value
      } else {
        results[registryUrls[index]] = null
      }
    }
    return results
  }
}
