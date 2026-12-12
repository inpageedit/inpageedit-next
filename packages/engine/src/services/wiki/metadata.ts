import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import type { WikiSiteInfo, WikiUserBlockInfo, WikiUserInfo } from '../../types/WikiMetadata.js'
import type { Database } from '../storage/index.js'
import type { MwApiParams } from '../api.js'
import { makeSearchParams, makeURL, resolveServer, wikiUrlencode } from '../../utils/url.js'

/**
 * Facts the host already knows without asking the API (in browsers: from mw.config).
 * The engine does not care where they come from.
 */
export interface WikiBootstrap {
  /** The user this page was rendered for. `id: 0` is anonymous. */
  user?: { id: number; name: string | null }
  /** Interface language of that user (`wgUserLanguage`) */
  userLanguage?: string
  /** Origin of the host page, if it differs from the wiki’s canonical server. */
  pageOrigin?: string
}

export interface WikiMetadataConfig {
  bootstrap?: WikiBootstrap
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    wiki: WikiMetadataService
    getUrl: WikiMetadataService['getUrl']
  }
  interface Events {
    /** Caches should be dropped. Listeners clear their own caches. */
    'clear-cache'(): void | Promise<void>
    /** The API now answers for another user than the one IPE started with (e.g. switched account in another tab). */
    'wiki/user-changed'(payload: { previous: WikiUserInfo; current: WikiUserInfo }): void
  }
}

type Kind = 'siteinfo' | 'userinfo'

const QUERY: Record<Kind, MwApiParams> = {
  siteinfo: {
    meta: 'siteinfo|filerepoinfo',
    siprop: 'general|specialpagealiases|namespacealiases|namespaces|magicwords|fileextensions',
    friprop: 'canUpload|displayname|initialCapital|local|name|rootUrl|scriptDirUrl|thumbUrl|url',
  },
  userinfo: { meta: 'userinfo', uiprop: 'groups|rights|blockinfo|options' },
}

const TTL: Record<Kind, number> = {
  siteinfo: 1000 * 60 * 60 * 24 * 3,
  userinfo: 1000 * 60 * 30,
}

const CACHE_VERSION = 6

export class WikiMetadataService extends Service<WikiMetadataConfig> {
  static inject = ['api', 'apiService', 'storage']

  private _siteinfo!: WikiSiteInfo
  private _userinfo!: WikiUserInfo
  private readonly db: Database<any>

  constructor(
    public ctx: InPageEdit,
    public config: WikiMetadataConfig = {}
  ) {
    super(ctx, 'wiki', false)
    this.db = ctx.storage.createDatabase('wiki-metadata', { version: CACHE_VERSION })
  }

  private get logger() {
    return this.ctx.logger('WIKI_METADATA')
  }

  protected async start() {
    const [siteinfo, user] = await Promise.all([this.loadSiteInfo(), this.loadUserInfo()])
    this.assertActive()
    this._siteinfo = siteinfo
    this._userinfo = user.info
    // Only after the assignment: a revalidation finishing first would be overwritten by stale data
    if (user.stale) void this.revalidateUserInfo()
    this.ctx.set('getUrl', this.getUrl.bind(this))
    this.ctx.on('clear-cache', () => this.db.clear())
  }

  private assertActive() {
    if (!this.ctx.scope.isActive) throw new Error('[InPageEdit] wiki metadata service is inactive')
  }

  private async fetchFromApi<T>(kind: Kind): Promise<T> {
    this.assertActive()
    const { data } = await this.ctx.api.get({ action: 'query', ...QUERY[kind] })
    if (typeof data?.query !== 'object' || data.query === null) {
      throw new Error('Invalid query data', { cause: data })
    }
    return (kind === 'siteinfo' ? data.query : data.query[kind]) as T
  }

  private async loadSiteInfo(): Promise<WikiSiteInfo> {
    const cached = await this.db.get('siteinfo', TTL.siteinfo)
    if (cached) return cached
    const fresh = await this.fetchFromApi<WikiSiteInfo>('siteinfo')
    this.assertActive()
    await this.db.set('siteinfo', fresh)
    return fresh
  }

  /**
   * The bootstrap user (what the page was rendered for) is authoritative:
   * a cache written for another account is refetched, never used.
   * Otherwise stale-while-revalidate: `stale` asks the caller to revalidate in the background.
   */
  private async loadUserInfo(): Promise<{ info: WikiUserInfo; stale: boolean }> {
    const entry = await this.db.getEntry('userinfo')
    const expected = this.config.bootstrap?.user
    const cached = entry?.value as WikiUserInfo | undefined
    if (cached && expected && cached.id !== expected.id) {
      this.logger.info('Cached user differs from the current one, refetching userinfo')
    } else if (cached && entry) {
      return { info: cached, stale: Date.now() - entry.time > TTL.userinfo }
    }
    const fresh = await this.fetchFromApi<WikiUserInfo>('userinfo')
    this.assertActive()
    await this.db.set('userinfo', fresh)
    return { info: fresh, stale: false }
  }

  private async revalidateUserInfo() {
    try {
      const fresh = await this.fetchFromApi<WikiUserInfo>('userinfo')
      this.assertActive()
      await this.db.set('userinfo', fresh)
      this.assertActive()
      const previous = this._userinfo
      this._userinfo = fresh
      if (previous.id !== fresh.id) {
        this.ctx.emit('wiki/user-changed', { previous, current: fresh })
      }
    } catch (e) {
      if (this.ctx.scope.isActive) this.logger.warn('Failed to revalidate userinfo', e)
    }
  }

  async invalidateCache() {
    await this.db.clear()
  }

  // ====== site info ======
  get siteInfo() {
    return this._siteinfo
  }
  get general() {
    return this.siteInfo.general
  }
  get specialPageAliases() {
    return this.siteInfo.specialpagealiases
  }
  get namespaceAliases() {
    return this.siteInfo.namespacealiases
  }
  get namespaces() {
    return this.siteInfo.namespaces
  }
  get namespaceMap() {
    return Object.values(this.namespaces)
      .map((ns) => ({
        id: ns.id,
        canonical: ns.canonical,
        aliases: this.namespaceAliases.filter((a) => a.id === ns.id).map((a) => a.alias),
      }))
      .sort((a, b) => a.id - b.id)
  }
  get magicWords() {
    return this.siteInfo.magicwords
  }
  get allowedFileExtensions(): string[] {
    return (this.siteInfo.fileextensions ?? []).map((e) => e.ext)
  }
  get fileRepos() {
    return this.siteInfo.repos || []
  }

  // ====== user info ======
  get userInfo() {
    return this._userinfo
  }
  /** What the host page was rendered for (user, interface language), when it told us */
  get bootstrap(): WikiBootstrap | undefined {
    return this.config.bootstrap
  }

  get userOptions() {
    return this.userInfo.options
  }
  get userGroups() {
    return this.userInfo.groups
  }
  get userRights() {
    return this.userInfo.rights
  }
  get isUserBlocked() {
    return !!(
      this.userInfo.blockedbyid &&
      this.userInfo.blockexpiry &&
      new Date(this.userInfo.blockexpiry).getTime() > Date.now()
    )
  }
  getBlockInfo(): WikiUserBlockInfo | null {
    if (!this.isUserBlocked) return null
    const u = this.userInfo
    return {
      blockid: u.blockid!,
      blockedby: u.blockedby!,
      blockedbyid: u.blockedbyid!,
      blockreason: u.blockreason!,
      blockedtimestamp: u.blockedtimestamp!,
      blockexpiry: u.blockexpiry!,
    }
  }
  hasRight(right: string) {
    return this.userRights.includes(right)
  }
  hasAnyRight(...rights: string[]) {
    return rights.some((r) => this.hasRight(r))
  }
  inGroup(name: string) {
    return this.userGroups.includes(name)
  }
  inAnyGroup(...names: string[]) {
    return this.userGroups.some((g) => names.includes(g))
  }

  // ====== urls ======
  /** e.g. "https://mediawiki.org" */
  get baseUrl() {
    return resolveServer(this.general.server, this.ctx.apiService.endpoint)
  }
  get landingPageUrl() {
    return this.general.base
  }
  get mainPageName() {
    return this.general.mainpage
  }
  get mainPageUrl() {
    return this.getUrl(this.mainPageName)
  }
  /** e.g. "/wiki/$1" */
  get articlePath() {
    return this.general.articlepath
  }
  /** e.g. "/w" */
  get scriptPath() {
    return this.general.scriptpath
  }
  get articleBaseUrl() {
    return `${this.baseUrl}${this.articlePath}`
  }
  get scriptBaseUrl() {
    return `${this.baseUrl}${this.scriptPath}`
  }
  getScriptUrl(name = 'index') {
    const entry = name.replace(/\.php$/, '')
    if (entry === 'index' && this.general.script) {
      return new URL(this.general.script, this.baseUrl).href
    }
    return `${this.scriptBaseUrl}/${entry}.php`
  }
  getMainpageUrl(params?: Record<string, any>): string {
    return makeURL(
      resolveServer(this.general.base, this.ctx.apiService.endpoint),
      params
    ).toString()
  }
  getUrl(title: string, params?: Record<string, any>): string
  getUrl(pageId: number, params?: Record<string, any>): string
  getUrl(titleOrPageId: string | number, params?: Record<string, any>): string {
    const searchParams = makeSearchParams(params)
    let url: URL
    if (typeof titleOrPageId === 'string' && titleOrPageId !== '') {
      // A replacer function: a string replacement would read `$&`, `$'`… in the title as patterns
      const path = wikiUrlencode(titleOrPageId)
      url = new URL(this.articleBaseUrl.replace('$1', () => path))
    } else {
      if (typeof titleOrPageId === 'number') searchParams.set('curid', String(titleOrPageId))
      url = new URL(this.getScriptUrl('index'))
    }
    url.search = searchParams.toString()
    return url.toString()
  }
}
