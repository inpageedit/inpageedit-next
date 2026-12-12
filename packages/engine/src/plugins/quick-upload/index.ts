import { Service } from '@cordisjs/core'
import { Schema } from '../../schema.js'
import type { InPageEdit } from '../../InPageEdit.js'
import type { ApiClient } from '../../services/api.js'
import type { Database } from '../../services/storage/index.js'
import type { UploadFileParams, WikiImageInfo } from '../../services/wiki/file.js'
import type { WikiFileRepo } from '../../types/WikiMetadata.js'
import { buildFilePageText, parseLicenses, sanitizeFilename, type LicenseOption } from './utils.js'
import { withThumbFallback } from '../../utils/query.js'
import { emitAfterWrite } from '../../utils/events.js'
import en from './locales/en.json'

export * from './utils.js'

/** Where uploads go: the repo the wiki uploads to (often a shared foreign repo). */
export interface QuickUploadTarget {
  repo: WikiFileRepo
  /** API client of the repo's wiki */
  client: ApiClient
  /** The repo belongs to this wiki (uploads go through the primary API) */
  isPrimary: boolean
  /** Content language of the repo's wiki, for license messages */
  language: string
  /** Allowed file extensions, lowercase without dot. Empty: unknown, accept everything. */
  extensions: string[]
  /** Bytes; undefined when the wiki does not say */
  maxUploadSize?: number
}

export interface QuickUploadLicenses {
  options: LicenseOption[]
  /** Heading the license template goes under (MediaWiki:License-header) */
  header: string
}

/** A file the user uploaded, as listed by `getRecentUploads`. */
export interface QuickUploadRecentFile {
  /** File name without namespace */
  filename: string
  /** Direct URL of the file */
  fileUrl: string
  /** Scaled preview for images; undefined for files without one */
  thumbUrl?: string
  /** URL of the file page on this wiki */
  pageUrl: string
  /** ISO 8601 time of the upload */
  timestamp: string
  size: number
  mime: string
}

export interface QuickUploadRecentUploads {
  files: QuickUploadRecentFile[]
  /** Pass to `getRecentUploads` for the next page; undefined on the last page */
  continue?: Record<string, string>
}

export interface QuickUploadRequest {
  /** Target file name, without namespace */
  filename: string
  /** One of `file`, `url` or `filekey` (a stashed upload from an earlier warning) */
  file?: Blob
  url?: string
  filekey?: string
  /** File page text */
  description?: string
  /** License template name; appended to the description under the license heading */
  license?: string
  /** Upload summary. Default: the `summary` preference */
  summary?: string
  /** Upload even when MediaWiki warns (existing file, duplicates…) */
  ignoreWarnings?: boolean
}

export type QuickUploadResult =
  | {
      result: 'Success'
      filename: string
      /** Direct URL of the uploaded file, or empty when unavailable */
      fileUrl: string
      /** URL of the file page on this wiki, or empty when unavailable */
      pageUrl: string
      imageinfo?: WikiImageInfo
    }
  | {
      result: 'Warning'
      filename: string
      /**
       * MediaWiki warnings by code, e.g. `exists` (name taken), `duplicate` (string[] of
       * same-content files), `was-deleted`, `badfilename`. Upload again with `ignoreWarnings`.
       */
      warnings: Record<string, unknown>
      /** Stashed upload; pass as `filekey` to retry without sending the file again */
      filekey?: string
    }
  | {
      /**
       * Accepted by the wiki but not published yet, e.g. queued for moderation. Never produced
       * by IPE itself: a `quick-upload/upload-result` listener returns it.
       */
      result: 'Pending'
      filename: string
      /** Shown to the user */
      message: string
    }

export class QuickUploadAbortError extends Error {
  readonly name = 'QuickUploadAbortError'
  constructor(readonly reason: unknown) {
    super(typeof reason === 'string' ? reason : 'Aborted by a listener')
  }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickUpload: QuickUploadService
  }
  interface Events {
    /** Before uploading. Change `request` in place; return a reason to abort. */
    'quick-upload/before-upload'(payload: {
      request: QuickUploadRequest
      target: QuickUploadTarget
    }): unknown
    /**
     * After the API answered: `result` for a success or a warning, `error` for an API or network
     * error. Return a result to replace it (an error then is not thrown), or nothing to keep it.
     */
    'quick-upload/upload-result'(payload: {
      request: QuickUploadRequest
      target: QuickUploadTarget
      result?: QuickUploadResult
      error?: unknown
    }): QuickUploadResult | void | Promise<QuickUploadResult | void>
    /** The file was uploaded (not emitted for warnings, pending uploads or errors) */
    'quick-upload/uploaded'(
      request: QuickUploadRequest,
      result: Extract<QuickUploadResult, { result: 'Success' }>
    ): void
  }
}

export const QuickUploadPreferences = Schema.object({
  summary: Schema.string().default('[IPE-NEXT] Quick upload'),
  /** Text each new file's description starts with, e.g. a site's file-page template */
  defaultDescription: Schema.string().default(''),
  /** Site opt-in for the URL entry point; the target wiki still enforces its own settings. */
  allowUrlUploads: Schema.boolean().default(false),
})

const SITEINFO_TTL = 1000 * 60 * 60 * 24 * 3

interface ForeignSiteInfo {
  lang: string
  extensions: string[]
  maxUploadSize?: number
}

export class QuickUploadService extends Service {
  static inject = ['wiki', 'wikiFile', 'apiService', 'storage', 'preferences', 'i18n']

  readonly prefs
  private readonly i18nReady: Promise<void>
  private readonly db: Database<ForeignSiteInfo>
  private targetPromise?: Promise<QuickUploadTarget>
  private licensesPromise?: Promise<QuickUploadLicenses>
  private cacheEpoch = 0
  private cacheWrites: Promise<unknown> = Promise.resolve()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickUpload', false)
    this.i18nReady = ctx.i18n.define('quickUpload', {
      en,
      'zh-hans': () => import('./locales/zh-hans.json'),
      'zh-hant': () => import('./locales/zh-hant.json'),
      'zh-hk': () => import('./locales/zh-hk.json'),
      ja: () => import('./locales/ja.json'),
    })
    this.prefs = ctx.preferences.define('quickUpload', {
      schema: QuickUploadPreferences,
      form: {
        category: 'editor',
        title: '.prefs.title',
        index: 40,
        fields: [
          { key: 'summary', type: 'text', label: '.prefs.summary' },
          { key: 'defaultDescription', type: 'textarea', label: '.prefs.defaultDescription' },
        ],
      },
    })
    this.db = ctx.storage.createDatabase('quick-upload-siteinfo', { ttl: SITEINFO_TTL })
    ctx.on('clear-cache', async () => {
      this.cacheEpoch++
      this.targetPromise = undefined
      this.licensesPromise = undefined
      await this.writeCache(() => this.db.clear())
    })
  }

  protected async start() {
    await this.i18nReady
  }

  /** The repo uploads go to, with its limits. Cached; rejected lookups are retried next call. */
  getTarget(): Promise<QuickUploadTarget> {
    if (!this.targetPromise) {
      const request = this.resolveTarget(this.cacheEpoch).catch((error) => {
        if (this.targetPromise === request) this.targetPromise = undefined
        throw error
      })
      this.targetPromise = request
    }
    return this.targetPromise
  }

  private writeCache<T>(write: () => Promise<T>): Promise<T> {
    const result = this.cacheWrites.then(write)
    this.cacheWrites = result.catch(() => undefined)
    return result
  }

  private async resolveTarget(epoch: number): Promise<QuickUploadTarget> {
    const repo = this.ctx.wikiFile.writableFileRepo
    if (!repo) throw new Error(this.ctx.$('quickUpload.error.noRepo'))
    const client = this.ctx.apiService.getClientByFileRepo(repo)
    const isPrimary = client === this.ctx.api
    const info: ForeignSiteInfo = isPrimary
      ? {
          lang: this.ctx.wiki.general.lang,
          extensions: this.ctx.wiki.allowedFileExtensions,
          maxUploadSize: this.ctx.wiki.general.maxuploadsize,
        }
      : await this.fetchSiteInfo(client, epoch)
    return {
      repo,
      client,
      isPrimary,
      language: info.lang,
      extensions: info.extensions.map((e) => e.toLowerCase()),
      maxUploadSize: info.maxUploadSize,
    }
  }

  private async fetchSiteInfo(client: ApiClient, epoch: number): Promise<ForeignSiteInfo> {
    const key = client.config.baseURL
    // A lookup started after clear-cache must not see the pre-clear persistent value.
    await this.cacheWrites
    if (epoch === this.cacheEpoch) {
      const cached = await this.db.get(key)
      if (cached) return cached
    }
    const { data } = await client.get({
      action: 'query',
      meta: 'siteinfo',
      siprop: 'general|fileextensions',
    })
    const general = data?.query?.general
    if (!general) throw new Error('Invalid siteinfo of the file repository', { cause: data })
    const info: ForeignSiteInfo = {
      lang: general.lang,
      extensions: ((data.query.fileextensions ?? []) as { ext: string }[]).map((e) => e.ext),
      maxUploadSize: general.maxuploadsize,
    }
    await this.writeCache(async () => {
      if (epoch === this.cacheEpoch) await this.db.set(key, info)
    })
    return info
  }

  /** License choices and heading of the target repo's wiki (MediaWiki:Licenses). Cached. */
  getLicenses(): Promise<QuickUploadLicenses> {
    if (!this.licensesPromise) {
      const request = this.fetchLicenses().catch((error) => {
        if (this.licensesPromise === request) this.licensesPromise = undefined
        throw error
      })
      this.licensesPromise = request
    }
    return this.licensesPromise
  }

  private async fetchLicenses(): Promise<QuickUploadLicenses> {
    const { client, language } = await this.getTarget()
    const { data } = await client.get({
      action: 'query',
      meta: 'allmessages',
      ammessages: 'licenses|license-header',
      amlang: language,
    })
    const msgs: Record<string, string> = {}
    for (const m of data?.query?.allmessages ?? []) {
      if (typeof m.content === 'string') msgs[m.name] = m.content
    }
    return { options: parseLicenses(msgs.licenses), header: msgs['license-header'] ?? '' }
  }

  /**
   * The current user's uploads to the target repo, newest first. Lists only files whose latest
   * version is the user's (`list=allimages` with `aiuser`).
   */
  async getRecentUploads(
    options: { continue?: Record<string, string>; limit?: number } = {}
  ): Promise<QuickUploadRecentUploads> {
    const target = await this.getTarget()
    const user = target.isPrimary
      ? this.ctx.wiki.userInfo
      : (await target.client.get({ action: 'query', meta: 'userinfo' })).data?.query?.userinfo
    if (!user?.id || !user.name) return { files: [] }
    const { data } = await withThumbFallback({ iiurlwidth: 320 }, (thumb) =>
      target.client.get({
        action: 'query',
        generator: 'allimages',
        gaiuser: user.name,
        gaisort: 'timestamp',
        gaidir: 'older',
        gailimit: options.limit ?? 30,
        prop: 'imageinfo',
        iiprop: 'url|timestamp|size|mime',
        ...thumb,
        ...options.continue,
      })
    )
    const files: QuickUploadRecentFile[] = []
    for (const page of data?.query?.pages ?? []) {
      const info = page.imageinfo?.[0]
      if (!info) continue
      const filename = String(page.title).replace(/^[^:]+:/, '')
      files.push({
        filename,
        fileUrl: info.url,
        thumbUrl: info.thumburl,
        pageUrl: this.ctx.wiki.getUrl(`File:${filename}`),
        timestamp: info.timestamp,
        size: info.size,
        mime: info.mime,
      })
    }
    // A generator returns pages in no particular order
    files.sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    return { files, continue: data?.continue }
  }

  /** Build the API parameters for a request (exposed for previews and other hosts). */
  async buildParams(request: QuickUploadRequest): Promise<Partial<UploadFileParams>> {
    const header = request.license ? (await this.getLicenses()).header : ''
    return {
      filename: sanitizeFilename(request.filename),
      // UploadFileParams says File; any Blob is sent the same way
      file: request.file as File | undefined,
      url: request.url,
      filekey: request.filekey,
      comment: request.summary ?? this.prefs.get('summary'),
      text: buildFilePageText(request.description, request.license, header),
      ignorewarnings: request.ignoreWarnings || undefined,
    }
  }

  /**
   * Upload one file. Resolves with `Success`, `Warning` when MediaWiki wants a confirmation
   * (retry with `ignoreWarnings`), or whatever a `quick-upload/upload-result` listener returns
   * (e.g. `Pending`); throws on API and network errors (see `classifyUploadError`) and
   * {@link QuickUploadAbortError} when a listener aborts.
   */
  async upload(input: QuickUploadRequest): Promise<QuickUploadResult> {
    if (!input.file && !input.url && !input.filekey) {
      throw new Error(this.ctx.$('quickUpload.error.noSource'))
    }
    const target = await this.getTarget()
    const payload = {
      request: { ...input, filename: sanitizeFilename(input.filename) },
      target,
    }
    const aborted = await this.ctx.serial('quick-upload/before-upload', payload)
    if (aborted !== undefined) throw new QuickUploadAbortError(aborted)
    const { request } = payload

    const params = await this.buildParams(request)
    let outcome: { result: QuickUploadResult } | { error: unknown }
    try {
      const { data } = await this.ctx.wikiFile.upload(params, target.repo)
      outcome = { result: await this.toResult(data, params.filename!, target) }
    } catch (error) {
      outcome = { error }
    }
    try {
      const rewritten = await this.ctx.serial('quick-upload/upload-result', {
        request,
        target,
        ...outcome,
      })
      if (rewritten) outcome = { result: rewritten }
    } catch (error) {
      if (!('result' in outcome) || outcome.result.result !== 'Success') throw error
      this.ctx.logger('InPageEdit').warn('Upload succeeded, but an upload-result listener failed', error)
    }
    if ('error' in outcome) throw outcome.error

    const { result } = outcome
    if (result.result === 'Success') {
      emitAfterWrite(this.ctx, 'quick-upload/uploaded', () =>
        this.ctx.emit('quick-upload/uploaded', request, result)
      )
    }
    return result
  }

  private uploadLink(resolve: () => string): string {
    try {
      return resolve()
    } catch (error) {
      this.ctx.logger('InPageEdit').warn('Upload succeeded, but a file link could not be constructed', error)
      return ''
    }
  }

  private async toResult(data: any, filename: string, target: QuickUploadTarget): Promise<QuickUploadResult> {
    const upload = data?.upload
    if (upload?.result === 'Success') {
      const name: string = upload.filename || filename
      let fileUrl: string = upload.imageinfo?.url || ''
      if (!fileUrl) {
        try {
          fileUrl = (await this.ctx.wikiFile.lookupFileUrl(`File:${name}`, target.repo)) ?? ''
        } catch (error) {
          this.ctx.logger('InPageEdit').warn('Upload succeeded, but the file URL could not be read', error)
        }
      }
      return {
        result: 'Success',
        filename: name,
        fileUrl,
        pageUrl: this.uploadLink(() => this.ctx.wiki.getUrl(`File:${name}`)),
        imageinfo: upload.imageinfo,
      }
    }
    if (upload?.result === 'Warning') {
      return {
        result: 'Warning',
        filename,
        warnings: { ...upload.warnings },
        filekey: upload.filekey || upload.sessionkey,
      }
    }
    throw new Error(`Unexpected upload result: ${upload?.result ?? 'none'}`, { cause: data })
  }
}

export default QuickUploadService
