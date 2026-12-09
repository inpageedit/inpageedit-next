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

export interface FeatureOptions {
  /** Preference key and plugin name, e.g. "quickEdit" */
  name: string
  /** i18n key or literal text */
  title: string
  description?: string
  /** Always on: the settings panel and its entry point, the way back to every other feature */
  required?: boolean
  /** The feature's logic services and UI plugins, installed and disposed together */
  plugins: IPEPlugin[]
}

/** One switchable feature. A plain plugin: SDK hosts and plugin packs install it directly. */
export interface Feature extends Readonly<FeatureOptions> {
  apply(ctx: Context): void
}

export function defineFeature(options: FeatureOptions): Feature {
  return {
    ...options,
    apply(ctx: Context) {
      for (const plugin of options.plugins) ctx.plugin(plugin as any)
    },
  }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    features: FeaturesService
  }
  interface Events {
    /** A feature was registered or removed, turned on or off, or loaded by a plugin pack */
    'features/changed'(): void
  }
}

/** Preference namespace of the switches: `features.<name>` is a boolean, on unless set to false. */
const NAMESPACE = 'features'

/**
 * The switchable built-in features. A feature that is on is installed under this service; one
 * that is off is not installed at all, unless a plugin pack installs it. Switches are
 * preferences without a form: sites set defaults with `setDefaults('features', …)` and user code
 * fixes them with `lock('features', …)`.
 */
export class FeaturesService extends Service {
  static inject = ['preferences']

  private readonly features = new Map<string, Feature>()
  /** Installed by this service (on the root, like any other top-level plugin), by feature name */
  private readonly forks = new Map<string, ForkScope>()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'features', true)
  }

  protected start() {
    this.ctx.on('preferences/changed', ({ namespace, key }) => {
      if (namespace === NAMESPACE) this.sync(key)
    })
    // A plugin pack installing or dropping a feature changes who loads it. Cordis reports a
    // disposed fork before removing it from its runtime, so read the result after this tick.
    this.ctx.on('internal/fork', (fork) => {
      if (this.isFeature(fork.runtime.plugin)) queueMicrotask(() => this.ctx.emit('features/changed'))
    })
    this.ctx.effect(() => () => {
      for (const fork of this.forks.values()) fork.dispose()
      this.forks.clear()
    })
  }

  private isFeature(plugin: unknown) {
    return [...this.features.values()].includes(plugin as Feature)
  }

  /** Make a feature switchable and install it if it is on. Removed with the caller. */
  register(feature: Feature) {
    return this.ctx.effect(() => {
      this.features.set(feature.name, feature)
      this.sync(feature.name)
      this.ctx.emit('features/changed')
      return () => {
        if (this.features.get(feature.name) !== feature) return
        this.features.delete(feature.name)
        this.forks.get(feature.name)?.dispose()
        this.forks.delete(feature.name)
        this.ctx.emit('features/changed')
      }
    })
  }

  list(): Feature[] {
    return [...this.features.values()]
  }

  get(name: string): Feature | undefined {
    return this.features.get(name)
  }

  /** The switch: a required feature is always on; otherwise lock > user > site default > on. */
  isEnabled(name: string): boolean {
    if (this.features.get(name)?.required) return true
    return this.ctx.preferences.get(NAMESPACE, name) !== false
  }

  /** Who fixed the switch from code, if anyone */
  getLock(name: string) {
    return this.ctx.preferences.getLock(NAMESPACE, name)
  }

  async setEnabled(name: string, enabled: boolean) {
    if (this.features.get(name)?.required) {
      throw new Error(`[InPageEdit] Feature "${name}" cannot be turned off`)
    }
    const fallback = this.ctx.preferences.getEffectiveDefault(NAMESPACE, name) !== false
    // Store nothing when the choice equals the default, so later site defaults still apply
    await this.ctx.preferences.set(NAMESPACE, name, enabled === fallback ? undefined : enabled)
  }

  /** Names of the plugins (plugin packs) other than this service that install the feature */
  loadedBy(name: string): string[] {
    const feature = this.features.get(name)
    const runtime = feature && this.ctx.registry.get(feature as any)
    if (!runtime) return []
    const own = this.forks.get(name)
    return runtime.children.filter((fork) => fork !== own).map((fork) => callerName(fork.parent))
  }

  private sync(name: string) {
    const feature = this.features.get(name)
    const fork = this.forks.get(name)
    const enabled = !!feature && this.isEnabled(name)
    if (enabled && !fork) {
      this.forks.set(name, this.ctx.root.plugin(feature as any))
    } else if (!enabled && fork) {
      this.forks.delete(name)
      fork.dispose()
    } else {
      return
    }
    this.ctx.emit('features/changed')
  }
}
