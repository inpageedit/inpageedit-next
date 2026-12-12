import {
  Context,
  ScopeStatus,
  type Events as CordisEvents,
  type Plugin as CordisPlugin,
} from '@cordisjs/core'
import { createLogger, LoggerLevel, type Logger } from '@inpageedit/logger'
import { ApiService, type ApiServiceConfig } from './services/api.js'
import { StorageService, type StorageServiceConfig } from './services/storage/index.js'
import { WikiMetadataService, type WikiBootstrap } from './services/wiki/metadata.js'
import { WikiPageService } from './services/wiki/page.js'
import { WikiTitleService } from './services/wiki/title.js'
import { WikiFileService } from './services/wiki/file.js'
import { PreferencesService } from './services/preferences/index.js'
import { I18nService } from './services/i18n/index.js'
import { LoaderService } from './services/loader/index.js'
import { Schema } from './schema.js'

export interface InPageEditConfig {
  api: ApiServiceConfig
  storage?: StorageServiceConfig
  /** Facts the host knows up front (current user etc.). See {@link WikiBootstrap}. */
  bootstrap?: WikiBootstrap
  logLevel?: LoggerLevel
  /** The IPE version that last ran for this user and wiki, if the host records it */
  previousVersion?: string
}

/** Services usable without `inject`: they exist for the whole lifetime of an instance. */
export const BUILTIN_SERVICES = [
  'api',
  'apiService',
  'storage',
  'wiki',
  'getUrl',
  'wikiPage',
  'wikiTitle',
  'wikiFile',
  'preferences',
  'i18n',
  'loader',
] as const

/**
 * ✏️ InPageEdit NEXT engine: environment-agnostic orchestration of wiki editing tasks.
 *
 * One instance serves one wiki. Hosts (the browser distribution, CLIs, MCP servers…)
 * provide the API client, the storage driver and the bootstrap facts.
 *
 * @see https://www.ipe.wiki/
 */
export class InPageEdit extends Context {
  static readonly version: string = import.meta.env.__VERSION__ || '0.0.0'
  readonly version = InPageEdit.version
  /**
   * The Schemastery that preferences are validated with. Plugins loaded at runtime (market,
   * CDN) use it instead of bundling their own copy:
   * `ctx.preferences.define('x', { schema: ctx.Schema.object(…) })`.
   */
  readonly Schema = Schema
  /**
   * The version that last ran for this user and wiki; `undefined` on first run or when the host
   * does not record it. Plugins compare it with `version` to migrate their own data.
   */
  readonly previousVersion?: string
  readonly logger: Logger
  readonly config: InPageEditConfig
  /** Resolves once; rejects on builtin failure or if stopped before initialization completes. */
  readonly ready: Promise<this>
  private _stopped = false

  constructor(config: InPageEditConfig) {
    super({ name: 'InPageEdit' })
    this.config = config
    this.previousVersion = config.previousVersion
    this.logger = createLogger({
      name: 'IPE',
      color: '#33aaff',
      level: config.logLevel ?? LoggerLevel.info,
    })

    this.markBuiltin(BUILTIN_SERVICES)
    const services = new Set<unknown>(
      [
        this.plugin(ApiService, config.api),
        this.plugin(StorageService, config.storage ?? {}),
        this.plugin(WikiMetadataService, { bootstrap: config.bootstrap }),
        this.plugin(WikiPageService),
        this.plugin(WikiTitleService),
        this.plugin(WikiFileService),
        this.plugin(PreferencesService),
        this.plugin(I18nService),
        this.plugin(LoaderService),
      ].map((fork) => fork.runtime)
    )
    this.ready = new Promise((resolve, reject) => {
      this.on('dispose', () => {
        this._stopped = true
        reject(new Error('[InPageEdit] stopped before it was ready'))
      })
      this.inject([...BUILTIN_SERVICES], () => {
        if (!this._stopped) resolve(this)
      })
      // A failed service only cancels its own scope (the plugin's main scope, not the fork):
      // `start()` still resolves and the inject above never fires, so `ready` would hang forever.
      this.on('internal/status', (scope) => {
        if (scope.status === ScopeStatus.FAILED && services.has(scope.runtime)) {
          reject(scope.error)
        }
      })
    })
    // Hosts may await start() first, or stop before they start waiting for ready.
    // Keep ready rejected for callers without creating an unhandled rejection in that gap.
    void this.ready.catch(() => undefined)
  }

  override async start(): Promise<void> {
    // Cordis stop() disposes builtin registrations; a stopped engine is not restartable.
    if (this._stopped) throw new Error('[InPageEdit] cannot restart a stopped instance')
    await this.lifecycle.start()
  }

  /**
   * Let plugins use these services without `inject`. Only for services that live as long as the
   * instance. Works before or after the services are plugged: a service with `inject` registers its
   * name only once constructed, so the name is declared here, and an existing one gets the flag.
   * Services must publish with `ctx.set()`: `ctx.provide(name, value)` ignores a declared name.
   */
  markBuiltin(names: readonly string[]) {
    for (const name of names) {
      this.provide(name, undefined, true)
      const internal = this[Context.internal][name]
      if (internal?.type === 'service') internal.builtin = true
    }
  }
}

export interface Events<C extends InPageEdit = InPageEdit> extends CordisEvents<C> {}
export type IPEPlugin<C = any> = CordisPlugin<InPageEdit, C>
export interface InPageEdit {
  [Context.events]: Events<this>
}
