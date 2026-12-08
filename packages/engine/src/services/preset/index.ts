import { Service, type Context } from '@cordisjs/core'
import { Schema } from '../../schema.js'
import type { InPageEdit, IPEPlugin } from '../../InPageEdit.js'
import { DEFAULTS_PRIORITY } from '../preferences/index.js'

const LAZY = Symbol.for('InPageEdit.lazyPlugin')

export interface LazyPlugin {
  [LAZY]: true
  load: () => Promise<IPEPlugin | { default: IPEPlugin }>
}

/** Mark a dynamic import as a plugin to load on demand: `lazy(() => import('./quick-edit'))` */
export function lazy(load: LazyPlugin['load']): LazyPlugin {
  return { [LAZY]: true, load }
}

function isLazy(value: unknown): value is LazyPlugin {
  return typeof value === 'object' && value !== null && LAZY in value
}

export type PluginEntry =
  | IPEPlugin
  | LazyPlugin
  | { plugin: IPEPlugin | LazyPlugin; config?: unknown }

/** A named set of plugins plus default preference overrides. Pure data apart from plugin loaders. */
export interface Preset {
  name: string
  /** i18n key or literal text */
  title: string
  description?: string
  plugins: PluginEntry[]
  /** namespace → values, applied as defaults below site defaults */
  preferences?: Record<string, Record<string, unknown>>
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    preset: PresetService
  }
  interface Events {
    'preset/applied'(payload: { name: string }): void
    /** A preset became selectable */
    'preset/registered'(): void
  }
}

const PreferencesSchema = Schema.object({
  name: Schema.string().default('standard'),
})

/**
 * Preset selection: `ctx.preset.use()` in user code (a lock) > the settings panel >
 * site `setDefaults('preset', …)` > "standard". Switching at runtime disposes the old preset's
 * plugins and installs the new ones.
 */
export class PresetService extends Service {
  static inject = ['preferences']

  /** `lazy` for code that only has a context, such as a site's common.js */
  readonly lazy = lazy

  private readonly presets = new Map<string, Preset>()
  private current?: { name: string; fork: { dispose(): void } }
  private unknownCheckQueued = false

  constructor(public ctx: InPageEdit) {
    super(ctx, 'preset', true)
  }

  private get logger() {
    return this.ctx.logger('PRESET')
  }

  protected start() {
    const prefs = this.ctx.preferences.define('preset', {
      schema: PreferencesSchema,
      form: {
        category: 'general',
        index: -90,
        title: 'std.preset.title',
        fields: [
          {
            key: 'name',
            type: 'select',
            label: 'std.preset.label',
            help: 'std.preset.help',
            options: () => Object.fromEntries(this.list().map((p) => [p.name, p.title])),
          },
        ],
      },
    })
    prefs.watch('name', () => this.sync())
    this.ctx.on('preset/registered', () => this.sync())
    this.ctx.effect(() => () => this.current?.fork.dispose())
    this.sync()
  }

  /** Make a preset selectable. Removed with the caller. */
  register(preset: Preset) {
    return this.ctx.effect(() => {
      this.presets.set(preset.name, preset)
      this.ctx.root.emit('preset/registered')
      return () => {
        if (this.presets.get(preset.name) !== preset) return
        this.presets.delete(preset.name)
        // The active preset's plugins go with it; registering it again brings them back
        if (this.current?.name === preset.name) {
          this.current.fork.dispose()
          this.current = undefined
        }
      }
    })
  }

  list(): Preset[] {
    return [...this.presets.values()]
  }

  get active(): string | undefined {
    return this.current?.name
  }

  /** Choose the preset from code (common.js / module). Locks the setting while the caller lives. */
  use(name: string) {
    return this.ctx.preferences.lock('preset', { name })
  }

  private sync() {
    const name = this.ctx.preferences.get('preset', 'name') as string
    if (this.current?.name === name) return
    const preset = this.presets.get(name)
    if (!preset) {
      this.warnIfStillUnknown()
      return
    }
    this.current?.fork.dispose()
    const fork = this.ctx.root.plugin({
      name: `preset:${name}`,
      apply: (ctx: Context) => {
        for (const [ns, values] of Object.entries(preset.preferences ?? {})) {
          ;(ctx as InPageEdit).preferences.setDefaults(ns, values, DEFAULTS_PRIORITY.preset)
        }
        for (const entry of preset.plugins) this.install(ctx as InPageEdit, entry)
        ;(ctx as InPageEdit).emit('preset/applied', { name })
      },
    })
    this.current = { name, fork }
  }

  /**
   * Hosts register presets one after another in the same tick and the first `register` already
   * syncs, so a stored name may only be missing for now. Check once the current tick is done;
   * warning right away would flag a valid preset.
   */
  private warnIfStillUnknown() {
    if (this.unknownCheckQueued) return
    this.unknownCheckQueued = true
    queueMicrotask(() => {
      this.unknownCheckQueued = false
      const name = this.ctx.preferences.get('preset', 'name') as string
      if (this.presets.size && !this.presets.has(name)) this.logger.warn(`Unknown preset "${name}"`)
    })
  }

  private install(ctx: InPageEdit, entry: PluginEntry) {
    const { plugin, config } =
      typeof entry === 'object' && entry !== null && 'plugin' in entry && !isLazy(entry)
        ? (entry as { plugin: IPEPlugin | LazyPlugin; config?: unknown })
        : { plugin: entry as IPEPlugin | LazyPlugin, config: undefined }
    if (!isLazy(plugin)) {
      ctx.plugin(plugin, config as any)
      return
    }
    ctx.scope.ensure(async () => {
      const mod = await plugin.load()
      const resolved = (mod as any)?.default ?? mod
      if (ctx.scope.isActive) ctx.plugin(resolved, config as any)
    })
  }
}
