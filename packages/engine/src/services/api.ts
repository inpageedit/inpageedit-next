import { Service } from '@cordisjs/core'
import type { MwApiParams, MwApiResponse, WikiSaikouCore } from 'wiki-saikou/core'
import type { InPageEdit } from '../InPageEdit.js'
import type { WikiFileRepo } from '../types/WikiMetadata.js'
import { resolveServer } from '../utils/url.js'

export type ApiClient = WikiSaikouCore
export type ApiResponse<T = any> = Awaited<ReturnType<WikiSaikouCore['get']>> & {
  data: MwApiResponse<T>
}
export type { MwApiParams, MwApiResponse }

/**
 * Creates a client for an endpoint other than the primary one (e.g. a foreign file repo).
 * The host decides how to authenticate: the browser uses CORS + central login cookies,
 * Node hosts may share the primary cookie jar or look up their own credentials.
 */
export type ApiClientProvider = (endpoint: string, primary: ApiClient) => ApiClient

export interface ApiServiceConfig {
  client: ApiClient
  createClient?: ApiClientProvider
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    api: ApiClient
    apiService: ApiService
  }
}

export class ApiService extends Service<ApiServiceConfig> {
  readonly client: ApiClient
  private readonly clients = new Map<string, ApiClient>()

  constructor(
    public ctx: InPageEdit,
    public config: ApiServiceConfig
  ) {
    super(ctx, 'apiService', true)
    if (!config?.client) throw new Error('[InPageEdit] api.client is required')
    this.client = config.client
    ctx.set('api', this.client)
  }

  /** API endpoint of the primary wiki, e.g. "https://example.org/w/api.php" */
  get endpoint(): string {
    return this.client.config.baseURL
  }

  /** Stable identifier of the primary wiki, used to isolate storage between wikis. */
  get wikiKey(): string {
    const url = new URL(this.endpoint, 'https://localhost')
    return `${url.host}${url.pathname.replace(/\/api\.php$/, '')}`
  }

  getClient(endpoint: string): ApiClient {
    const href = new URL(endpoint, this.endpoint).toString()
    if (href === new URL(this.endpoint).toString()) return this.client
    let client = this.clients.get(href)
    if (!client) {
      if (!this.config.createClient) {
        throw new Error(
          `[InPageEdit] No ApiClientProvider configured, cannot reach foreign endpoint ${href}`
        )
      }
      client = this.config.createClient(href, this.client)
      this.clients.set(href, client)
    }
    return client
  }

  getClientByFileRepo(repo: WikiFileRepo): ApiClient {
    // A local repo is this wiki; its scriptDirUrl is missing when the wiki sits at the domain root
    if (repo.local) return this.client
    if (!repo.scriptDirUrl) throw new Error(`[InPageEdit] File repo "${repo.name}" has no api.php`)
    return this.getClient(`${resolveServer(repo.scriptDirUrl, this.endpoint)}/api.php`)
  }
}
