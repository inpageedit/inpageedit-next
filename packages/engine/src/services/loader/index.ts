import { ScopeStatus, Service, type Context, type ForkScope } from '@cordisjs/core'
import type { InPageEdit, IPEPlugin } from '../../InPageEdit.js'
import { callerName } from '../../utils/caller.js'

export interface LazyPlugin {
  name: string
  apply(ctx: Context, config?: unknown): void
}

const trackedDependencies = new WeakSet<object>()

/** Include a child plugin in its parent's Loader status. Optional integrations should not use this. */
export function trackLoaderDependency<C extends Context>(fork: ForkScope<C>) {
  trackedDependencies.add(fork)
}

/**
 * A plugin that imports its implementation when installed:
 * `ctx.plugin(lazy(() => import('./quick-edit')))`. The module's default export is the plugin.
 * Keep one `lazy()` result per module and reuse it: Cordis deduplicates plugins by identity.
 */
export function lazy(load: () => Promise<IPEPlugin | { default: IPEPlugin }>): LazyPlugin {
  return {
    name: 'lazy',
    apply(ctx, config) {
      ctx.scope.ensure(async () => {
        const mod = await load()
        const plugin = (mod as any)?.default ?? mod
        if (ctx.scope.isActive) trackLoaderDependency(ctx.plugin(plugin, config as any))
      })
    },
  }
}

interface LoaderEntryInfo {
  /** Preference key of the switch: unique, e.g. "quickEdit" */
  id: string
  /** i18n key or literal text */
  title?: string
  description?: string
  /** Always on, the switch cannot turn it off */
  required?: boolean
  /** For lists that show some entries only, e.g. "builtin" */
  group?: string
}

/** Provide a plugin or a function that fetches it on enable, not both. */
export type LoaderEntry = LoaderEntryInfo &
  ({ plugin: IPEPlugin; load?: never } | { plugin?: never; load: () => Promise<IPEPlugin> })

export type LoaderStatus = 'disabled' | 'loading' | 'active' | 'error'

export interface LoaderState {
  status: LoaderStatus
  /** `error`: download, registration or initialization failure */
  error?: unknown
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    loader: LoaderService
  }
  interface Events {
    /** An entry was added or removed, switched, changed state, or got installed by someone else */
    'loader/changed'(): void
  }
}

/** Preference namespace of the switches: `loader.<id>` is a boolean, on unless set to false. */
const NAMESPACE = 'loader'

interface Slot {
  entry: LoaderEntry
  /** The caller of `add()`: plugins install under it and go with it */
  ctx: Context
  state: LoaderState
  fork?: ForkScope
  /** The plugin, once known: `entry.plugin`, or what `load()` returned */
  plugin?: IPEPlugin
  /** Bumped on every switch, so a late async result of an earlier one is dropped */
  run: number
}

/**
 * Installs the plugins whose switch is on. Switches are preferences without a form
 * (`loader.<id>`): sites set defaults with `setDefaults('loader', …)`, user code fixes them with
 * `lock('loader', …)`. Loading, injection and deduplication are Cordis's.
 */
export class LoaderService extends Service {
  static inject = ['preferences']

  private readonly slots = new Map<string, Slot>()
  private refreshQueued = false
  private forkChanged = false

  constructor(public ctx: InPageEdit) {
    super(ctx, 'loader', true)
  }

  private get logger() {
    return this.ctx.logger('LOADER')
  }

  protected start() {
    this.ctx.on('preferences/changed', ({ namespace, key }) => {
      if (namespace === NAMESPACE) this.sync(key)
    })
    // A plugin pack installing or dropping a loaded plugin changes `loadedBy`. Cordis reports a
    // disposed fork before removing it from its runtime, so read the result after this tick.
    this.ctx.on('internal/fork', (fork) => {
      if ([...this.slots.values()].some((slot) => slot.plugin === fork.runtime.plugin)) {
        this.forkChanged = true
      }
      this.queueRefresh()
    })
    this.ctx.on('internal/status', () => this.queueRefresh())
    this.ctx.on('internal/service', () => this.queueRefresh())
  }

  private changed() {
    this.ctx.emit('loader/changed')
  }

  /** Add a switchable plugin and install it if its switch is on. Removed with the caller. */
  add(entry: LoaderEntry) {
    if ((entry.plugin === undefined) === (entry.load === undefined)) {
      throw new Error(`[InPageEdit] Loader entry "${entry.id}" needs exactly one of plugin or load`)
    }
    const caller = this.ctx
    return caller.effect(() => {
      if (this.slots.has(entry.id))
        throw new Error(`[InPageEdit] Loader entry "${entry.id}" exists`)
      const slot: Slot = {
        entry,
        ctx: caller,
        state: { status: 'disabled' },
        plugin: entry.plugin,
        run: 0,
      }
      this.slots.set(entry.id, slot)
      this.sync(entry.id)
      this.changed()
      return () => {
        if (this.slots.get(entry.id) !== slot) return
        this.slots.delete(entry.id)
        slot.run++
        slot.fork?.dispose()
        this.changed()
      }
    })
  }

  list(group?: string): LoaderEntry[] {
    return [...this.slots.values()]
      .map((slot) => slot.entry)
      .filter((entry) => group === undefined || entry.group === group)
  }

  get(id: string): LoaderEntry | undefined {
    return this.slots.get(id)?.entry
  }

  state(id: string): LoaderState | undefined {
    return this.slots.get(id)?.state
  }

  /** The switch: a required entry is always on; otherwise lock > user > site default > on. */
  isEnabled(id: string): boolean {
    if (this.slots.get(id)?.entry.required) return true
    return this.ctx.preferences.get(NAMESPACE, id) !== false
  }

  /** Who fixed the switch from code, if anyone */
  getLock(id: string) {
    return this.ctx.preferences.getLock(NAMESPACE, id)
  }

  async setEnabled(id: string, enabled: boolean) {
    const slot = this.slots.get(id)
    if (!enabled && slot?.entry.required) {
      throw new Error(`[InPageEdit] "${id}" cannot be turned off`)
    }
    if (enabled && slot?.state.status === 'error' && this.isEnabled(id)) {
      this.sync(id, true)
      return
    }
    if (slot?.entry.required) return
    const fallback = this.ctx.preferences.getEffectiveDefault(NAMESPACE, id) !== false
    // Store nothing when the choice equals the default, so later site defaults still apply
    await this.ctx.preferences.set(NAMESPACE, id, enabled === fallback ? undefined : enabled)
  }

  /** Forget the user's choice, e.g. when the plugin is uninstalled */
  async reset(id: string) {
    if (this.getLock(id)) return
    await this.ctx.preferences.set(NAMESPACE, id, undefined)
  }

  /** Names of the plugins (plugin packs) other than the loader that install the entry's plugin */
  loadedBy(id: string): string[] {
    const slot = this.slots.get(id)
    const runtime = slot?.plugin && this.ctx.registry.get(slot.plugin as any)
    if (!runtime) return []
    return runtime.children
      .filter((fork) => fork !== slot.fork)
      .map((fork) => callerName(fork.parent))
  }

  private setState(slot: Slot, state: LoaderState) {
    if (slot.state.status === state.status && slot.state.error === state.error) return
    slot.state = state
    this.changed()
  }

  private queueRefresh() {
    if (this.refreshQueued) return
    this.refreshQueued = true
    queueMicrotask(() => {
      this.refreshQueued = false
      if (!this.ctx.scope.isActive) return
      const children = this.getTrackedDependencies()
      for (const slot of this.slots.values()) this.refreshState(slot, children)
      if (this.forkChanged) {
        this.forkChanged = false
        this.changed()
      }
    })
  }

  private getTrackedDependencies() {
    const children = new Map<object, ForkScope[]>()
    for (const runtime of this.ctx.registry.values()) {
      for (const child of runtime.children) {
        if (!trackedDependencies.has(child)) continue
        const owner = child.parent.scope
        const list = children.get(owner)
        if (list) list.push(child)
        else children.set(owner, [child])
      }
    }
    return children
  }

  /** Optional integrations may legitimately stay pending forever; track only explicit child dependencies. */
  private refreshState(slot: Slot, children = this.getTrackedDependencies()) {
    if (!slot.fork || !this.isEnabled(slot.entry.id)) return
    const scopes = new Set<Context['scope']>()
    const visit = (fork: ForkScope) => {
      if (scopes.has(fork)) return
      scopes.add(fork)
      for (const child of children.get(fork) ?? []) visit(child)
      if (!fork.runtime.isReusable && !scopes.has(fork.runtime)) {
        scopes.add(fork.runtime)
        for (const child of children.get(fork.runtime) ?? []) visit(child)
      }
    }
    visit(slot.fork)
    const failed = [...scopes].find((scope) => scope.status === ScopeStatus.FAILED)
    if (failed) this.setState(slot, { status: 'error', error: failed.error })
    else if (
      [...scopes].some(
        (scope) => scope.status !== ScopeStatus.ACTIVE || !scope.isActive || !scope.ready
      )
    )
      this.setState(slot, { status: 'loading' })
    else this.setState(slot, { status: 'active' })
  }

  private sync(id: string, retry = false) {
    const slot = this.slots.get(id)
    if (!slot) return
    const enabled = this.isEnabled(id)
    if (enabled === (slot.state.status !== 'disabled') && !retry) return
    const run = ++slot.run
    if (!enabled) {
      slot.fork?.dispose()
      slot.fork = undefined
      this.setState(slot, { status: 'disabled' })
      return
    }
    if (retry) {
      slot.fork?.dispose()
      slot.fork = undefined
    }
    const current = () => slot.run === run && this.slots.get(id) === slot
    const fail = (error: unknown) => {
      if (!current()) return
      this.logger.error(`Failed to load ${id}`, error)
      this.setState(slot, { status: 'error', error })
    }
    this.setState(slot, { status: 'loading' })
    if (!current()) return
    const { plugin, load } = slot.entry
    try {
      if (plugin !== undefined) {
        this.install(slot, plugin)
      } else {
        void Promise.resolve(load!())
          .then((resolved) => {
            if (current()) this.install(slot, resolved)
          })
          .catch(fail)
      }
    } catch (error) {
      fail(error)
    }
  }

  private install(slot: Slot, plugin: IPEPlugin) {
    slot.plugin = plugin
    const run = slot.run
    const fork = slot.ctx.plugin(plugin as any)
    if (slot.run !== run || this.slots.get(slot.entry.id) !== slot) {
      fork.dispose()
      return
    }
    slot.fork = fork
    this.refreshState(slot)
  }
}
