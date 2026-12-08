import {
  Context,
  type Events as CordisEvents,
  type Inject,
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
import { PresetService } from './services/preset/index.js'
import { promiseWithResolvers } from './utils/object.js'

export interface InPageEditConfig {
  api: ApiServiceConfig
  storage?: StorageServiceConfig
  /** Facts the host knows up front (current user etc.). See {@link WikiBootstrap}. */
  bootstrap?: WikiBootstrap
  logLevel?: LoggerLevel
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
  'preset',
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
  readonly logger: Logger
  readonly config: InPageEditConfig
  /** Resolves when every builtin service is ready */
  readonly ready: Promise<this>

  constructor(config: InPageEditConfig) {
    super({ name: 'InPageEdit' })
    this.config = config
    this.logger = createLogger({
      name: 'IPE',
      color: '#33aaff',
      level: config.logLevel ?? LoggerLevel.info,
    })

    this.plugin(ApiService, config.api)
    this.plugin(StorageService, config.storage ?? {})
    this.plugin(WikiMetadataService, { bootstrap: config.bootstrap })
    this.plugin(WikiPageService)
    this.plugin(WikiTitleService)
    this.plugin(WikiFileService)
    this.plugin(PreferencesService)
    this.plugin(I18nService)
    this.plugin(PresetService)
    this.markBuiltin(BUILTIN_SERVICES)
    this.ready = this.withInject([...BUILTIN_SERVICES])
  }

  /** Let plugins use these services without `inject`. Only for services that live as long as the instance. */
  markBuiltin(names: readonly string[]) {
    for (const name of names) {
      const internal = this[Context.internal][name]
      if (internal?.type === 'service') internal.builtin = true
    }
  }

  /** Resolves with a context once the given services are available. */
  withInject(inject: Inject): Promise<this> {
    const { promise, resolve } = promiseWithResolvers<this>()
    this.inject(inject, (ctx) => resolve(ctx as this))
    return promise
  }
}

export interface Events<C extends InPageEdit = InPageEdit> extends CordisEvents<C> {}
export type IPEPlugin<C = any> = CordisPlugin<InPageEdit, C>
export interface InPageEdit {
  [Context.events]: Events<this>
}
