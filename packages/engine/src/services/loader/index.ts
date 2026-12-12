import { Service, type Context, type ForkScope } from '@cordisjs/core'
import type { InPageEdit, IPEPlugin } from '../../InPageEdit.js'
import { callerName } from '../../utils/caller.js'

export interface LazyPlugin {
  name: string
  apply(ctx: Context, config?: unknown): void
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
        if (ctx.scope.isActive) ctx.plugin(plugin, config as any)
      })
    },
  }
}

export interface LoaderEntry {
  /** Preference key of the switch: unique, e.g. "quickEdit" */
  id: string
  /** The plugin. Give this or `load`. */
  plugin?: IPEPlugin
  /** Fetches the plugin, each time the entry is turned on (e.g. a market plugin's download) */
  load?: () => Promise<IPEPlugin>
  /** i18n key or literal text */
  title?: string
  description?: string
  /** Always on, the switch cannot turn it off */
  required?: boolean
  /** For lists that show some entries only, e.g. "builtin" */
  group?: string
}

export type LoaderStatus = 'disabled' | 'loading' | 'active' | 'error'

export interface LoaderState {
  status: LoaderStatus
  /** `error`: what `plugin()` threw */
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
      const plugin = fork.runtime.plugin
      if ([...this.slots.values()].some((slot) => slot.plugin === plugin)) {
        queueMicrotask(() => this.changed())
      }
    })
  }

  private changed() {
    this.ctx.emit('loader/changed')
  }

  /** Add a switchable plugin and install it if its switch is on. Removed with the caller. */
  add(entry: LoaderEntry) {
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
    if (this.slots.get(id)?.entry.required) {
      throw new Error(`[InPageEdit] "${id}" cannot be turned off`)
    }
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
    slot.state = state
    this.changed()
  }

  private sync(id: string) {
    const slot = this.slots.get(id)
    if (!slot) return
    const enabled = this.isEnabled(id)
    if (enabled === (slot.state.status !== 'disabled')) return
    const run = ++slot.run
    if (!enabled) {
      slot.fork?.dispose()
      slot.fork = undefined
      this.setState(slot, { status: 'disabled' })
      return
    }
    const { plugin, load } = slot.entry
    if (plugin) {
      this.install(slot, plugin)
    } else if (load) {
      this.setState(slot, { status: 'loading' })
      load().then(
        (resolved) => {
          if (slot.run === run && this.slots.get(id) === slot) this.install(slot, resolved)
        },
        (error) => {
          if (slot.run !== run || this.slots.get(id) !== slot) return
          this.logger.error(`Failed to load ${id}`, error)
          this.setState(slot, { status: 'error', error })
        }
      )
    }
  }

  private install(slot: Slot, plugin: IPEPlugin) {
    slot.plugin = plugin
    slot.fork = slot.ctx.plugin(plugin as any)
    this.setState(slot, { status: 'active' })
  }
}
