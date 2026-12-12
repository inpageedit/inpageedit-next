import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import type { MwApiParams } from '../../services/api.js'
import {
  pageImages,
  pageSelectorParams,
  pageTemplates,
  queryBatch,
  withThumbFallback,
} from '../../utils/query.js'

/**
 * A page to inspect, by page ID, title or revision in that priority. Usage is tracked per page: a
 * revision selects its page only when neither of the others is given, so a caller can pass it
 * along for `quick-usage/load` listeners at no request cost.
 */
export interface QuickUsageTarget {
  title?: string
  pageId?: number
  revision?: number
}

export interface QuickUsageEntry {
  ns: number
  title: string
}

/**
 * A page linking to or transcluding the target, as on Special:WhatLinksHere. A redirect lists the
 * pages that link through it.
 */
export interface QuickUsageBacklink extends QuickUsageEntry {
  /** Links to the target (a redirect to it counts) */
  link: boolean
  /** Transcludes the target, e.g. uses it as a template */
  transclusion: boolean
  redirect: boolean
  /** Pages linking to the redirect; empty for a page that is not one */
  redirectLinks: QuickUsageEntry[]
}

/** A file a page uses, with what the wiki knows about it. */
export interface QuickUsageFile {
  /** Prefixed title, e.g. `File:Example.png` */
  title: string
  /** File name without namespace */
  filename: string
  /** Neither this wiki nor a shared repository has the file */
  missing: boolean
  /** Direct URL; undefined when missing */
  fileUrl?: string
  /** Scaled preview for images */
  thumbUrl?: string
  mime?: string
  /** Bytes */
  size?: number
  /** Pixels, for images and videos */
  width?: number
  height?: number
}

/** One page of the files a page uses, and the cursor of the next (undefined after the last) */
export interface QuickUsageFilesPage {
  files: QuickUsageFile[]
  cursor?: string
}

/**
 * Payload of `quick-usage/load`. `load` fetches the data: replace it to supply your own, or wrap
 * it to change what it returns; it must resolve with the same shape.
 */
export type QuickUsageLoad =
  | {
      kind: 'templates' | 'images'
      target: QuickUsageTarget
      load: () => Promise<QuickUsageEntry[]>
    }
  | {
      kind: 'files'
      target: QuickUsageTarget
      cursor?: string
      limit: number
      load: () => Promise<QuickUsageFilesPage>
    }
  | {
      kind: 'backlinks'
      target: QuickUsageTarget
      limit: number
      load: () => Promise<{ links: QuickUsageBacklink[]; more: boolean }>
    }

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickUsage: QuickUsageService
  }
  interface Events {
    /**
     * Before loading usage data. Replace or wrap `payload.load` to supply the data yourself, e.g.
     * a revision's usage when `target.revision` is set; return a reason to abort.
     */
    'quick-usage/load'(payload: QuickUsageLoad): unknown
  }
}

/** What a page uses (transcluded templates, embedded files) and which pages link to or transclude it. */
export class QuickUsageService extends Service {
  static inject = ['api']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickUsage', false)
  }

  /** Templates (any transcluded page) the page uses. Empty for a missing page. */
  templates(target: QuickUsageTarget): Promise<QuickUsageEntry[]> {
    const payload: Extract<QuickUsageLoad, { kind: 'templates' | 'images' }> = {
      kind: 'templates',
      target,
      load: () => pageTemplates(this.ctx.api, payload.target),
    }
    return this.load(payload)
  }

  /** Files the page embeds or links with [[File:…]]. Empty for a missing page. */
  images(target: QuickUsageTarget): Promise<QuickUsageEntry[]> {
    const payload: Extract<QuickUsageLoad, { kind: 'templates' | 'images' }> = {
      kind: 'images',
      target,
      load: () => pageImages(this.ctx.api, payload.target),
    }
    return this.load(payload)
  }

  /**
   * Files the page uses, with URLs and thumbnails, sorted by title. Files from shared
   * repositories (e.g. Commons) are not missing. A page using hundreds of files makes as many
   * requests: show them a page at a time with `filesPage`.
   */
  async files(target: QuickUsageTarget): Promise<QuickUsageFile[]> {
    const files: QuickUsageFile[] = []
    let cursor: string | undefined
    const seen = new Set<string>()
    do {
      const page = await this.filesPage(target, cursor)
      files.push(...page.files)
      cursor = page.cursor
      if (cursor !== undefined) {
        if (seen.has(cursor)) throw new Error('[InPageEdit] file gallery repeated a continuation cursor')
        seen.add(cursor)
      }
    } while (cursor)
    return files
  }

  /**
   * One page of the files a page uses, sorted by title: the current version of each, with URL and
   * thumbnail. Pass the returned `cursor` for the next page; it is undefined after the last.
   */
  filesPage(target: QuickUsageTarget, cursor?: string, limit = 50): Promise<QuickUsageFilesPage> {
    const payload: Extract<QuickUsageLoad, { kind: 'files' }> = {
      kind: 'files',
      target,
      cursor,
      limit,
      load: () => this.fetchFilesPage(payload.target, payload.cursor, payload.limit),
    }
    return this.load(payload)
  }

  private async fetchFilesPage(
    target: QuickUsageTarget,
    cursor: string | undefined,
    limit: number
  ): Promise<QuickUsageFilesPage> {
    // 50: MediaWiki scales at most 50 thumbnails a request, the rest of a larger batch comes with
    // iicontinue in further requests that list the whole batch again
    const { pages, cursor: next } = await withThumbFallback({ iiurlwidth: 320 }, (thumb) =>
      queryBatch(
        this.ctx.api,
        {
          generator: 'images',
          gimlimit: limit,
          prop: 'imageinfo',
          iiprop: 'url|mime|size',
          ...thumb,
          ...pageSelectorParams(target),
        },
        {
          cursor: cursor ? { gimcontinue: cursor, continue: 'gimcontinue||' } : undefined,
          follow: ['iicontinue'],
          // iistart normally walks a lone file's history, not the next gallery batch.
          skip: ['iistart'],
        }
      )
    )
    const files = pages.map((page): QuickUsageFile => {
      const info = page.imageinfo?.[0]
      return {
        title: page.title,
        filename: String(page.title).replace(/^[^:]+:/, ''),
        missing: !info,
        fileUrl: info?.url,
        thumbUrl: info?.thumburl,
        mime: info?.mime,
        size: info?.size,
        width: info?.width || undefined,
        height: info?.height || undefined,
      }
    })
    // A generator returns a batch in no particular order. Batches follow the database key
    // (underscores, binary order), so sort by that and pages join up: not localeCompare
    const key = (file: QuickUsageFile) => file.filename.replaceAll(' ', '_')
    files.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
    return { files, cursor: next?.gimcontinue }
  }

  /**
   * Pages linking to or transcluding the page, in one query: the first `limit` of each, merged by
   * page (links first), redirects with the pages linking through them. `more` tells there are
   * others: the full list is Special:WhatLinksHere.
   */
  backlinks(
    target: QuickUsageTarget,
    limit = 50
  ): Promise<{ links: QuickUsageBacklink[]; more: boolean }> {
    const payload: Extract<QuickUsageLoad, { kind: 'backlinks' }> = {
      kind: 'backlinks',
      target,
      limit,
      load: () => this.fetchBacklinks(payload.target, payload.limit),
    }
    return this.load(payload)
  }

  /** Runs `quick-usage/load`, then the payload's `load`, which a listener may have replaced */
  private async load<T extends QuickUsageLoad>(
    payload: T
  ): Promise<Awaited<ReturnType<T['load']>>> {
    const aborted = await this.ctx.serial('quick-usage/load', payload)
    if (aborted !== undefined) {
      throw new Error(typeof aborted === 'string' ? aborted : 'Aborted by a listener')
    }
    return payload.load() as Promise<Awaited<ReturnType<T['load']>>>
  }

  private async fetchBacklinks(
    target: QuickUsageTarget,
    limit: number
  ): Promise<{ links: QuickUsageBacklink[]; more: boolean }> {
    const page = await this.pageOf(target)
    const { data }: { data: any } = await this.ctx.api.get({
      action: 'query',
      list: 'backlinks|embeddedin',
      bllimit: limit,
      blredirect: true,
      eilimit: limit,
      ...('pageId' in page
        ? { blpageid: page.pageId, eipageid: page.pageId }
        : { bltitle: page.title, eititle: page.title }),
    })
    const byTitle = new Map<string, QuickUsageBacklink>()
    const entry = ({ ns, title }: QuickUsageEntry) => {
      let found = byTitle.get(title)
      if (!found) {
        found = { ns, title, link: false, transclusion: false, redirect: false, redirectLinks: [] }
        byTitle.set(title, found)
      }
      return found
    }
    for (const link of data?.query?.backlinks ?? []) {
      const found = entry(link)
      found.link = true
      found.redirect = !!link.redirect
      found.redirectLinks = (link.redirlinks ?? []).map(({ ns, title }: QuickUsageEntry) => ({
        ns,
        title,
      }))
    }
    for (const page of data?.query?.embeddedin ?? []) entry(page).transclusion = true
    return { links: [...byTitle.values()], more: !!data?.continue }
  }

  /** list=backlinks and list=embeddedin take a title or a page ID only */
  private async pageOf(target: QuickUsageTarget): Promise<{ title: string } | { pageId: number }> {
    if (target.pageId) return { pageId: target.pageId }
    if (target.title) return { title: target.title }
    if (target.revision) {
      const { data }: { data: any } = await this.ctx.api.get({
        action: 'query',
        revids: target.revision,
      })
      const pageId = data?.query?.pages?.[0]?.pageid
      if (!pageId)
        throw new Error(`[InPageEdit] quickUsage: no page has revision ${target.revision}`)
      return { pageId }
    }
    throw new Error('[InPageEdit] quickUsage: give a title, page ID or revision')
  }
}

export default QuickUsageService
