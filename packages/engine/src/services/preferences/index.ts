import { Service } from '@cordisjs/core'
import type { Schema, SchemaOutput } from '../../schema.js'
import type { InPageEdit } from '../../InPageEdit.js'
import type { Database } from '../storage/index.js'
import { deepEqual } from '../../utils/object.js'
import { callerName, scopeChain } from '../../utils/caller.js'

/** Presentation of one field. Validation, options and defaults come from the schema. */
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
  /** Text under the field; a record gives one per value, keyed by `String(value)` */
  help?: string | Record<string, string>
  placeholder?: string
  /** Shown only while every named field (same namespace) holds the given value */
  when?: Record<string, unknown>
  /** Shown but disabled while every named field (same namespace) holds the given value */
  disabledWhen?: Record<string, unknown>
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
  /**
   * Settings tab, e.g. "general", "editor". Without one, a market plugin's form is only
   * reached from that plugin's settings button, and any other form goes to "general".
   */
  category?: string
  /** Section heading (i18n key or literal text) */
  title?: string
  description?: string
  /** Sort order inside the category */
  index?: number
  fields: PreferenceField[]
}

/** An object schema: `Schema.object({ … })` */
export type PreferencesSchema = Schema<any, any>

export interface PreferencesDefinition<S extends PreferencesSchema = PreferencesSchema> {
  schema: S
  /** Without a form the values are hidden: readable and writable through the API only. */
  form?: PreferencesForm
}

interface RegisteredDefinition {
  namespace: string
  schema: PreferencesSchema
  form?: PreferencesForm
  owner: string
  /** Plugin scopes of the caller, nearest first: the browser layer finds which plugin defined it */
  scopes: object[]
}

interface Layer {
  namespace: string
  values: Record<string, unknown>
  source: string
}

export interface PreferenceLock {
  value: unknown
  /** Name of the plugin / module that locked the field */
  source: string
}

export interface PreferencesHandle<S extends PreferencesSchema> {
  readonly namespace: string
  readonly schema: S
  get<K extends keyof SchemaOutput<S> & string>(key: K): SchemaOutput<S>[K]
  getAll(): SchemaOutput<S>
  set<K extends keyof SchemaOutput<S> & string>(
    key: K,
    value: SchemaOutput<S>[K] | undefined
  ): Promise<void>
  /**
   * Called with the new value on every change of `key`.
   * Removed with the plugin that called `define()`, not with the caller of `watch()`.
   */
  watch<K extends keyof SchemaOutput<S> & string>(
    key: K,
    callback: (value: SchemaOutput<S>[K]) => void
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
  private readonly writes = new Map<string, Promise<void>>()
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

  define<S extends PreferencesSchema>(namespace: string, definition: PreferencesDefinition<S>) {
    if (!namespace || namespace.includes('.')) {
      throw new Error(`[InPageEdit] Invalid preferences namespace "${namespace}"`)
    }
    if (definition.schema?.type !== 'object') {
      throw new Error(`[InPageEdit] Preferences "${namespace}" need an object schema`)
    }
    const registered: RegisteredDefinition = {
      namespace,
      schema: definition.schema,
      form: definition.form,
      owner: callerName(this.ctx),
      scopes: scopeChain(this.ctx),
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

  private handle<S extends PreferencesSchema>(namespace: string, schema: S): PreferencesHandle<S> {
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

  private fieldSchema(namespace: string, key: string): Schema | undefined {
    return this.definitions.get(namespace)?.schema.dict?.[key]
  }

  private isValid(namespace: string, key: string, value: unknown): boolean {
    const schema = this.fieldSchema(namespace, key)
    // Undefined namespaces (plugin not loaded yet) keep values as-is until defined.
    return !schema || parse(schema, value).success
  }

  // ====== layers ======

  /**
   * Site-level defaults (e.g. from a gadget). Users can still change the value.
   * Removed with the caller.
   */
  setDefaults(namespace: string, values: Record<string, unknown>) {
    return this.addLayer(this.defaultLayers, namespace, values)
  }

  /**
   * Values fixed by user code (e.g. common.js). The field is disabled in the settings panel
   * and shows its source. Removed with the caller.
   */
  lock(namespace: string, values: Record<string, unknown>) {
    return this.addLayer(this.lockLayers, namespace, values)
  }

  private addLayer(layers: Layer[], namespace: string, values: Record<string, unknown>) {
    const layer: Layer = { namespace, values: { ...values }, source: callerName(this.ctx) }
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

  /** The latest valid layer setting `namespace.key` */
  private fromLayers(layers: Layer[], namespace: string, key: string): Layer | undefined {
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i]
      if (layer.namespace !== namespace || !(key in layer.values)) continue
      if (this.isValid(namespace, key, layer.values[key])) return layer
    }
  }

  getLock(namespace: string, key: string): PreferenceLock | undefined {
    const layer = this.fromLayers(this.lockLayers, namespace, key)
    return layer && { value: layer.values[key], source: layer.source }
  }

  /** Value the field falls back to when the user stores nothing: site default, else schema default. */
  getEffectiveDefault(namespace: string, key: string): unknown {
    const layer = this.fromLayers(this.defaultLayers, namespace, key)
    if (layer) return layer.values[key]
    const schema = this.fieldSchema(namespace, key)
    const parsed = schema && parse(schema, undefined)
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

  /**
   * Effective values of a namespace. With a schema: its fields. Without one (dynamic keys, like
   * `loader`): every key a user value, site default or lock sets.
   */
  getAll(namespace: string): Record<string, unknown> {
    const def = this.definitions.get(namespace)
    const keys = def
      ? Object.keys(def.schema.dict ?? {})
      : new Set([
          ...[...this.stored.keys()]
            .filter((k) => k.startsWith(`${namespace}.`))
            .map((k) => k.slice(namespace.length + 1)),
          ...[...this.defaultLayers, ...this.lockLayers]
            .filter((layer) => layer.namespace === namespace)
            .flatMap((layer) => Object.keys(layer.values)),
        ])
    return Object.fromEntries([...keys].map((k) => [k, this.get(namespace, k)]))
  }

  /**
   * Store a user value. A value equal to the effective default is not stored,
   * so the field keeps following later default changes. `undefined` resets the field.
   */
  async set(namespace: string, key: string, value: unknown): Promise<void> {
    const storageKey = `${namespace}.${key}`
    const previous = this.writes.get(storageKey) ?? Promise.resolve()
    const write = previous.catch(() => {}).then(() => this.write(namespace, key, storageKey, value))
    this.writes.set(storageKey, write)
    try {
      await write
    } finally {
      if (this.writes.get(storageKey) === write) this.writes.delete(storageKey)
    }
  }

  private async write(namespace: string, key: string, storageKey: string, value: unknown) {
    if (this.getLock(namespace, key)) {
      throw new Error(`[InPageEdit] ${namespace}.${key} is locked by code configuration`)
    }
    if (value === undefined || deepEqual(value, this.getEffectiveDefault(namespace, key))) {
      await this.db.delete(storageKey)
      this.stored.delete(storageKey)
    } else {
      const schema = this.fieldSchema(namespace, key)
      if (schema) {
        const parsed = parse(schema, value)
        if (!parsed.success) throw parsed.error
        value = parsed.data
      }
      await this.db.set(storageKey, value)
      this.stored.set(storageKey, value)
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

function parse(schema: Schema, value: unknown) {
  try {
    return { success: true as const, data: schema(value) as unknown }
  } catch (error) {
    return { success: false as const, error }
  }
}
