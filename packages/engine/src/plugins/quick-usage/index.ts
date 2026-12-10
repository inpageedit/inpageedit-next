import { Service } from '@cordisjs/core'
import type { InPageEdit } from '../../InPageEdit.js'
import type { MwApiParams } from '../../services/api.js'

/** A page to inspect; priority revision > pageId > title. */
export interface QuickUsageTarget {
  title?: string
  pageId?: number
  /** Usage is tracked per page: a revision only selects its page */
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

/** What MediaWiki's parser finds in the source of a specific saved revision. */
export interface QuickUsageRevision {
  templates: QuickUsageEntry[]
  /** Unprefixed file names as returned by action=parse. */
  images: string[]
}

type GalleryImageInfo = {
  url?: string
  thumburl?: string
  mime?: string
  size?: number
  width?: number
  height?: number
}

type GalleryResponse = {
  continue?: Record<string, string>
  query?: { pages?: { title: string; imageinfo?: GalleryImageInfo[] }[] }
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickUsage: QuickUsageService
  }
}

const LIST_PROPS = { templates: 'tl', images: 'im' } as const

/** What a page uses (transcluded templates, embedded files) and which pages link to or transclude it. */
export class QuickUsageService extends Service {
  static inject = ['api']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickUsage', false)
  }

  /** Templates (any transcluded page) the page uses. Empty for a missing page. */
  templates(target: QuickUsageTarget): Promise<QuickUsageEntry[]> {
    return this.list(target, 'templates')
  }

  /** Files the page embeds or links with [[File:…]]. Empty for a missing page. */
  images(target: QuickUsageTarget): Promise<QuickUsageEntry[]> {
    return this.list(target, 'images')
  }

  /** Parse a saved revision once for both usage lists. Transclusions are resolved today. */
  async revisionUsage(revision: number): Promise<QuickUsageRevision> {
    const { data } = await this.ctx.api.get<{ parse: QuickUsageRevision }>({
      action: 'parse',
      oldid: revision,
      prop: 'templates|images',
      formatversion: 2,
    })
    return data.parse
  }

  /** Fetch current metadata for the bare file names returned by revisionUsage(). */
  async filesByName(names: readonly string[]): Promise<QuickUsageFile[]> {
    const titles = [...new Set(names)].map((name) => `File:${name}`)
    const files = new Map<string, QuickUsageFile>()
    // 50 titles works without apihighlimits. Avoid a query altogether for an empty list.
    for (let i = 0; i < titles.length; i += 50) {
      // Percent-encoded file names can exceed URL limits even within the 50-title cap.
      const batch = await this.collectFiles({ titles: titles.slice(i, i + 50).join('|') }, 'post')
      for (const file of batch) {
        const previous = files.get(file.title)
        if (!previous || previous.missing) files.set(file.title, file)
      }
    }
    return this.sortFiles([...files.values()])
  }

  /**
   * Files the page uses, with URLs and thumbnails, sorted by title. Files from shared
   * repositories (e.g. Commons) are not missing.
   */
  async files(target: QuickUsageTarget): Promise<QuickUsageFile[]> {
    return this.sortFiles(
      await this.collectFiles({ generator: 'images', gimlimit: 'max', ...targetParams(target) })
    )
  }

  private sortFiles(files: QuickUsageFile[]): QuickUsageFile[] {
    return files.sort((a, b) => a.title.localeCompare(b.title))
  }

  private async collectFiles(
    target: MwApiParams,
    method: 'get' | 'post' = 'get'
  ): Promise<QuickUsageFile[]> {
    const params: MwApiParams = {
      action: 'query',
      prop: 'imageinfo',
      iiprop: 'url|mime|size',
      iilimit: 1,
      iiurlwidth: 320,
      ...target,
    }
    const byTitle = new Map<string, GalleryImageInfo | undefined>()
    let next: Record<string, string> | undefined = {}
    while (next) {
      const { data }: { data: GalleryResponse } = await this.ctx.api[method]<GalleryResponse>({
        ...params,
        ...next,
      })
      const pages = data?.query?.pages ?? []
      for (const { title, imageinfo } of pages) {
        // Property continuation can repeat generator titles without their metadata. Keep the
        // first imageinfo (current version), not an empty row or a later upload revision.
        if (!byTitle.get(title)) byTitle.set(title, imageinfo?.[0])
      }

      next = data?.continue
      // For one file, MediaWiki uses iistart to continue its upload history. It can also
      // use it to retry metadata that did not fit, so only stop once we have that file.
      if (
        next?.iistart &&
        Object.keys(next).every((key) => key === 'continue' || key === 'iistart') &&
        pages.length === 1 &&
        byTitle.get(pages[0].title)
      ) {
        break
      }
    }

    return Array.from(
      byTitle,
      ([title, info]): QuickUsageFile => ({
        title,
        filename: title.replace(/^[^:]+:/, ''),
        missing: !info,
        fileUrl: info?.url,
        thumbUrl: info?.thumburl,
        mime: info?.mime,
        size: info?.size,
        width: info?.width || undefined,
        height: info?.height || undefined,
      })
    )
  }

  /**
   * Pages linking to or transcluding the page, in one query: the first `limit` of each, merged by
   * page (links first), redirects with the pages linking through them. `more` tells there are
   * others: the full list is Special:WhatLinksHere.
   */
  async backlinks(
    target: QuickUsageTarget,
    limit = 50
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
    if (target.pageId) return { pageId: target.pageId }
    if (target.title) return { title: target.title }
    throw new Error('[InPageEdit] quickUsage: give a title, page ID or revision')
  }

  private async list(target: QuickUsageTarget, prop: keyof typeof LIST_PROPS) {
    const params: MwApiParams = {
      action: 'query',
      prop,
      [`${LIST_PROPS[prop]}limit`]: 'max',
      ...targetParams(target),
    }
    const entries: QuickUsageEntry[] = []
    let next: Record<string, string> | undefined = {}
    while (next) {
      const { data }: { data: any } = await this.ctx.api.get({ ...params, ...next })
      for (const page of data?.query?.pages ?? []) entries.push(...(page[prop] ?? []))
      next = data?.continue
    }
    return entries
  }
}

function targetParams(target: QuickUsageTarget): MwApiParams {
  if (target.revision) return { revids: target.revision }
  if (target.pageId) return { pageids: target.pageId }
  if (target.title) return { titles: target.title }
  throw new Error('[InPageEdit] quickUsage: give a title, page ID or revision')
}

export default QuickUsageService
