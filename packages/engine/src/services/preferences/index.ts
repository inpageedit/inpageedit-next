import { Service } from '@cordisjs/core'
import * as z from 'zod'
import type { InPageEdit } from '../../InPageEdit.js'
import type { Database } from '../storage/index.js'
import { deepEqual } from '../../utils/object.js'
import { callerName } from '../../utils/caller.js'

/** Presentation of one field. Validation, options and defaults come from the zod schema. */
export interface PreferenceField {
  key: string
  type:
    | 'text'
    | 'textarea'
    | 'number'
    | 'boolean'
    | 'select'
    | 'multiselect'
    | 'list'
    | 'keyshortcut'
    | 'secret'
    | 'template'
  /** An i18n key (resolved in the form's namespace) or literal text */
  label: string
  help?: string
  placeholder?: string
  /** Shown only while every named field (same namespace) holds the given value */
  when?: Record<string, unknown>
  /** `select` / `multiselect`: text shown for an option value (i18n key or literal) */
  optionLabels?: Record<string, string>
  /** `select`: choices when the schema is not an enum (value → label); may change at runtime */
  options?: () => Record<string, string>
  /** `template`: variable paths the template may use; others are flagged before saving */
  variables?: string[]
  /** `text`: values offered in a dropdown while still accepting any input (value → label) */
  suggestions?: Record<string, string>
  /** `template`: sample variables for the live preview */
  preview?: Record<string, unknown>
}

export interface PreferencesForm {
  /** Settings tab, e.g. "general", "editor". Default "general". */
  category?: string
  /** Section heading (i18n key or literal text) */
  title?: string
  description?: string
  /** Sort order inside the category */
  index?: number
  fields: PreferenceField[]
}

export interface PreferencesDefinition<S extends z.ZodObject = z.ZodObject> {
  schema: S
  /** Without a form the values are hidden: readable and writable through the API only. */
  form?: PreferencesForm
}

interface RegisteredDefinition {
  namespace: string
  schema: z.ZodObject
  form?: PreferencesForm
  owner: string
}

interface Layer {
  namespace: string
  values: Record<string, unknown>
  source: string
  /** Higher wins; among equal priorities the later layer wins */
  priority: number
}

/** Default layers: preset defaults sit below site defaults set by gadgets / user code. */
export const DEFAULTS_PRIORITY = { preset: 0, site: 1 } as const

export interface PreferenceLock {
  value: unknown
  /** Name of the plugin / module that locked the field */
  source: string
}

export interface PreferencesHandle<S extends z.ZodObject> {
  readonly namespace: string
  readonly schema: S
  get<K extends keyof z.output<S> & string>(key: K): z.output<S>[K]
  getAll(): z.output<S>
  set<K extends keyof z.output<S> & string>(
    key: K,
    value: z.output<S>[K] | undefined
  ): Promise<void>
  /**
   * Called with the new value on every change of `key`.
   * Removed with the plugin that called `define()`, not with the caller of `watch()`.
   */
  watch<K extends keyof z.output<S> & string>(
    key: K,
    callback: (value: z.output<S>[K]) => void
  ): () => void
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    preferences: PreferencesService
  }
  interface Events {
    /** A namespace was defined or removed (forms should re-render) */
    'preferences/definitions-changed'(): void
    /** The effective value of `namespace.key` may have changed */
    'preferences/changed'(payload: { namespace: string; key: string; value: unknown }): void
  }
}

export class PreferencesService extends Service {
  static inject = ['storage', 'wiki']

  private readonly definitions = new Map<string, RegisteredDefinition>()
  private readonly defaultLayers: Layer[] = []
  private readonly lockLayers: Layer[] = []
  /** Stored user values, keyed by "namespace.key". Loaded once at start so reads are synchronous. */
  private readonly stored = new Map<string, unknown>()
  private db!: Database<unknown>

  constructor(public ctx: InPageEdit) {
    super(ctx, 'preferences', false)
  }

  private get logger() {
    return this.ctx.logger('PREFERENCES')
  }

  protected async start() {
    this.db = this.ctx.storage.createDatabase(`preferences:${this.ctx.wiki.userInfo.id}`)
    for await (const [key, value] of this.db.entries()) {
      this.stored.set(key, value)
    }
  }

  /** The underlying store, for one-off data migrations. */
  get database() {
    return this.db
  }

  // ====== definitions ======

  define<S extends z.ZodObject>(namespace: string, definition: PreferencesDefinition<S>) {
    if (!namespace || namespace.includes('.')) {
      throw new Error(`[InPageEdit] Invalid preferences namespace "${namespace}"`)
    }
    const registered: RegisteredDefinition = {
      namespace,
      schema: definition.schema,
      form: definition.form,
      owner: callerName(this.ctx),
    }
    this.ctx.effect(() => {
      this.definitions.set(namespace, registered)
      this.ctx.emit('preferences/definitions-changed')
      return () => {
        if (this.definitions.get(namespace) === registered) this.definitions.delete(namespace)
        this.ctx.emit('preferences/definitions-changed')
      }
    })
    return this.handle(namespace, definition.schema)
  }

  private handle<S extends z.ZodObject>(namespace: string, schema: S): PreferencesHandle<S> {
    const service = this
    return {
      namespace,
      schema,
      get: (key) => service.get(namespace, key) as any,
      getAll: () => service.getAll(namespace) as any,
      set: (key, value) => service.set(namespace, key, value),
      watch: (key, callback) => service.watch(namespace, key, callback as any),
    }
  }

  getDefinition(namespace: string) {
    return this.definitions.get(namespace)
  }

  getDefinitions(): RegisteredDefinition[] {
    return [...this.definitions.values()]
  }

  private fieldSchema(namespace: string, key: string): z.ZodType | undefined {
    return this.definitions.get(namespace)?.schema.shape[key] as z.ZodType | undefined
  }

  private isValid(namespace: string, key: string, value: unknown): boolean {
    const schema = this.fieldSchema(namespace, key)
    // Undefined namespaces (plugin not loaded yet) keep values as-is until defined.
    return !schema || schema.safeParse(value).success
  }

  // ====== layers ======

  /**
   * Site-level defaults (e.g. from a gadget). Users can still change the value.
   * Removed with the caller.
   */
  setDefaults(
    namespace: string,
    values: Record<string, unknown>,
    priority: number = DEFAULTS_PRIORITY.site
  ) {
    return this.addLayer(this.defaultLayers, namespace, values, priority)
  }

  /**
   * Values fixed by user code (e.g. common.js). The field is disabled in the settings panel
   * and shows its source. Removed with the caller.
   */
  lock(namespace: string, values: Record<string, unknown>) {
    return this.addLayer(this.lockLayers, namespace, values)
  }

  private addLayer(
    layers: Layer[],
    namespace: string,
    values: Record<string, unknown>,
    priority = 0
  ) {
    const layer: Layer = {
      namespace,
      values: { ...values },
      source: callerName(this.ctx),
      priority,
    }
    const notify = () => {
      for (const key of Object.keys(layer.values)) this.notify(namespace, key)
    }
    return this.ctx.effect(() => {
      layers.push(layer)
      notify()
      return () => {
        const i = layers.indexOf(layer)
        if (i >= 0) layers.splice(i, 1)
        notify()
      }
    })
  }

  private fromLayers(layers: Layer[], namespace: string, key: string): Layer | undefined {
    let found: Layer | undefined
    for (const layer of layers) {
      if (
        layer.namespace === namespace &&
        key in layer.values &&
        (!found || layer.priority >= found.priority) &&
        this.isValid(namespace, key, layer.values[key])
      ) {
        found = layer
      }
    }
    return found
  }

  getLock(namespace: string, key: string): PreferenceLock | undefined {
    const layer = this.fromLayers(this.lockLayers, namespace, key)
    return layer && { value: layer.values[key], source: layer.source }
  }

  /** Value the field falls back to when the user stores nothing: site default, else schema default. */
  getEffectiveDefault(namespace: string, key: string): unknown {
    const layer = this.fromLayers(this.defaultLayers, namespace, key)
    if (layer) return layer.values[key]
    const parsed = this.fieldSchema(namespace, key)?.safeParse(undefined)
    return parsed?.success ? parsed.data : undefined
  }

  // ====== read / write ======

  get(namespace: string, key: string): unknown {
    const lock = this.getLock(namespace, key)
    if (lock) return lock.value
    const storageKey = `${namespace}.${key}`
    if (this.stored.has(storageKey)) {
      const value = this.stored.get(storageKey)
      if (this.isValid(namespace, key, value)) return value
      this.logger.warn(`Ignoring invalid stored value of ${storageKey}`, value)
    }
    return this.getEffectiveDefault(namespace, key)
  }

  getAll(namespace: string): Record<string, unknown> {
    const def = this.definitions.get(namespace)
    if (!def) return {}
    return Object.fromEntries(Object.keys(def.schema.shape).map((k) => [k, this.get(namespace, k)]))
  }

  /**
   * Store a user value. A value equal to the effective default is not stored,
   * so the field keeps following later default changes. `undefined` resets the field.
   */
  async set(namespace: string, key: string, value: unknown): Promise<void> {
    if (this.getLock(namespace, key)) {
      throw new Error(`[InPageEdit] ${namespace}.${key} is locked by code configuration`)
    }
    const storageKey = `${namespace}.${key}`
    if (value === undefined || deepEqual(value, this.getEffectiveDefault(namespace, key))) {
      this.stored.delete(storageKey)
      await this.db.delete(storageKey)
    } else {
      const schema = this.fieldSchema(namespace, key)
      if (schema) {
        const parsed = schema.safeParse(value)
        if (!parsed.success) throw parsed.error
        value = parsed.data
      }
      this.stored.set(storageKey, value)
      await this.db.set(storageKey, value)
    }
    this.notify(namespace, key)
  }

  async setMany(namespace: string, values: Record<string, unknown>) {
    for (const [key, value] of Object.entries(values)) await this.set(namespace, key, value)
  }

  watch(namespace: string, key: string, callback: (value: unknown) => void) {
    return this.ctx.on('preferences/changed', (payload) => {
      if (payload.namespace === namespace && payload.key === key) callback(payload.value)
    })
  }

  private notify(namespace: string, key: string) {
    this.ctx.emit('preferences/changed', { namespace, key, value: this.get(namespace, key) })
  }

  // ====== import / export ======

  /** User-stored values ("namespace.key" → value), e.g. for backups. */
  exportStored(): Record<string, unknown> {
    return Object.fromEntries([...this.stored.entries()].sort(([a], [b]) => a.localeCompare(b)))
  }

  /** Write stored values back; invalid or locked entries are skipped and reported. */
  async importStored(record: Record<string, unknown>) {
    const skipped: string[] = []
    for (const [storageKey, value] of Object.entries(record)) {
      const dot = storageKey.indexOf('.')
      const namespace = storageKey.slice(0, dot)
      const key = storageKey.slice(dot + 1)
      if (dot <= 0 || !this.isValid(namespace, key, value) || this.getLock(namespace, key)) {
        skipped.push(storageKey)
        continue
      }
      await this.set(namespace, key, value)
    }
    return { skipped }
  }
}
