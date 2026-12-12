import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import type { IWikiTitle, WatchlistAction } from '../../models/index.js'
import type { WikiFileRepo } from '../../types/WikiMetadata.js'
import { md5, toHex } from '../../utils/hash.js'
import { resolveServer } from '../../utils/url.js'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    wikiFile: WikiFileService
  }
}

/**
 * @see https://www.mediawiki.org/wiki/API:Upload
 */
export interface UploadFileParams {
  file: File
  filekey: string
  url: string
  filename: string
  comment: string
  text: string
  tags: string[] | string
  watchlist: WatchlistAction
  ignorewarnings: boolean
  filesize: number
  offset: number
  chunk: File
  stash: boolean
  checkstatus: boolean
}

export type UploadFileResult =
  | {
      result: 'Success'
      filename: string
      imageinfo: WikiImageInfo
    }
  | {
      result: 'Failure' | 'Warning' | 'Continue' | 'Poll'
      filekey: string
      sessionkey?: string
      warnings?: {
        /** file with this filekey already exists */
        exists?: string
        /** uploaded file is the same as stored file with this timestamp */
        nochange?: { timestamp: string }
        /** uploaded file is duplicated with these files */
        duplicate?: string[]
      }
      imageinfo: never
    }

export interface WikiImageInfo {
  timestamp: string
  user: string
  userid: number
  size: number
  width: number
  height: number
  duration: number
  parsedcomment: string
  comment: string
  html: string
  canonicaltitle: string
  url: string
  descriptionurl: string
  sha1: string
  metadata: { name: string; value: any }[]
  commonmetadata: unknown[]
  extmetadata: unknown
  mime: string
  mediatype: string
  bitdepth: number
}

export class WikiFileService extends Service {
  static inject = ['wiki', 'wikiTitle', 'wikiPage', 'apiService']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'wikiFile', true)
  }

  get fileRepos() {
    return this.ctx.wiki.fileRepos || []
  }
  get defaultFileRepo(): WikiFileRepo | undefined {
    return this.localFileRepo || this.fileRepos[0]
  }
  get localFileRepo(): WikiFileRepo | undefined {
    return this.fileRepos.find((repo) => repo.local)
  }
  get writableFileRepo(): WikiFileRepo | undefined {
    // Prefer a repo the user can upload to; otherwise fall back to a non-local
    // repo that exposes its own api.php (e.g. a writable shared/foreign repo).
    return (
      this.fileRepos.find((repo) => repo.canUpload) ??
      this.fileRepos.find((repo) => !repo.local && repo.scriptDirUrl)
    )
  }

  getFileName(title: string | IWikiTitle) {
    title = this.ctx.wikiTitle.newTitle(title, 6)
    // NS_FILE, NS_MEDIA
    if (![6, -2].includes(title.getNamespaceId())) {
      throw new Error('Not a file title')
    }
    return title.getMainDBKey().split('/').pop() || ''
  }
  getHashPath(title: string | IWikiTitle, hashLevel = 2) {
    const fileName = this.getFileName(title)
    const fileNameHash = toHex(md5(fileName))
    let path = []
    for (let i = 1; i <= hashLevel; i++) {
      path.push(fileNameHash.slice(0, i))
    }
    path.push(fileName)
    return path.join('/')
  }
  /** Compute a URL for a repository with a known public hash layout. For other repos, use lookupFileUrl. */
  getFileUrl(title: string | IWikiTitle, repo?: WikiFileRepo, hashLevel = 2) {
    repo = repo || this.defaultFileRepo
    if (!repo) {
      throw new Error('No file repository found')
    }
    const hashPath = this.getHashPath(title, hashLevel).split('/').map(encodeURIComponent).join('/')
    const url = new URL(resolveServer(repo.rootUrl, this.ctx.apiService.endpoint), this.ctx.wiki.baseUrl)
    url.pathname = `${url.pathname.replace(/\/$/, '')}/${hashPath}`
    return url.toString()
  }

  /** Read the file URL from the wiki rather than guessing the repository's layout. */
  async lookupFileUrl(title: string | IWikiTitle, repo?: WikiFileRepo): Promise<string | undefined> {
    const filename = this.getFileName(title)
    const api = repo ? this.ctx.apiService.getClientByFileRepo(repo) : this.ctx.api
    const { data } = await api.get({
      action: 'query',
      titles: `File:${filename}`,
      prop: 'imageinfo',
      iiprop: 'url',
    })
    const url = data?.query?.pages?.[0]?.imageinfo?.[0]?.url
    return typeof url === 'string' ? url : undefined
  }

  async upload(params: Partial<UploadFileParams>, repo?: WikiFileRepo) {
    repo = repo || this.writableFileRepo
    if (!repo) {
      throw new Error('No writable file repository found')
    }

    if (!params.file && !params.url && !params.chunk && !params.filekey) {
      throw new Error('At least one of "file", "url", "chunk", or "filekey" is required')
    }

    const api = this.ctx.apiService.getClientByFileRepo(repo)
    return api.postWithToken<{ upload: UploadFileResult }>(
      'csrf',
      {
        action: 'upload',
        ...params,
      },
      { fexiosOptions: { timeout: 0 } }
    )
  }
}
