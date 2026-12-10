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

/** A page linking to the target. A redirect lists the pages that link through it. */
export interface QuickUsageBacklink extends QuickUsageEntry {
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

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickUsage: QuickUsageService
  }
}

const LIST_PROPS = { templates: 'tl', images: 'im' } as const

/** What a page uses (transcluded templates, embedded files) and which pages link to it. */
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

  /**
   * Files the page uses, with URLs and thumbnails, sorted by title. Files from shared
   * repositories (e.g. Commons) are not missing.
   */
  async files(target: QuickUsageTarget): Promise<QuickUsageFile[]> {
    const params: MwApiParams = {
      action: 'query',
      generator: 'images',
      gimlimit: 'max',
      prop: 'imageinfo',
      iiprop: 'url|mime|size',
      iiurlwidth: 320,
      ...targetParams(target),
    }
    const files: QuickUsageFile[] = []
    let next: Record<string, string> | undefined = {}
    while (next) {
      const { data }: { data: any } = await this.ctx.api.get({ ...params, ...next })
      for (const page of data?.query?.pages ?? []) {
        const info = page.imageinfo?.[0]
        files.push({
          title: page.title,
          filename: String(page.title).replace(/^[^:]+:/, ''),
          missing: !info,
          fileUrl: info?.url,
          thumbUrl: info?.thumburl,
          mime: info?.mime,
          size: info?.size,
          width: info?.width || undefined,
          height: info?.height || undefined,
        })
      }
      next = data?.continue
    }
    // A generator returns pages in no particular order
    return files.sort((a, b) => a.title.localeCompare(b.title))
  }

  /**
   * The first `limit` pages linking to the page, redirects with the pages linking through them.
   * `more` tells there are others: the full list is Special:WhatLinksHere.
   */
  async backlinks(
    target: QuickUsageTarget,
    limit = 50
  ): Promise<{ links: QuickUsageBacklink[]; more: boolean }> {
    const { data }: { data: any } = await this.ctx.api.get({
      action: 'query',
      list: 'backlinks',
      bllimit: limit,
      blredirect: true,
      ...(await this.backlinksTarget(target)),
    })
    const links: QuickUsageBacklink[] = (data?.query?.backlinks ?? []).map((link: any) => ({
      ns: link.ns,
      title: link.title,
      redirect: !!link.redirect,
      redirectLinks: (link.redirlinks ?? []).map(({ ns, title }: QuickUsageEntry) => ({
        ns,
        title,
      })),
    }))
    return { links, more: !!data?.continue }
  }

  /** list=backlinks takes a title or a page ID only */
  private async backlinksTarget(target: QuickUsageTarget): Promise<MwApiParams> {
    if (target.revision) {
      const { data }: { data: any } = await this.ctx.api.get({
        action: 'query',
        revids: target.revision,
      })
      const pageId = data?.query?.pages?.[0]?.pageid
      if (!pageId)
        throw new Error(`[InPageEdit] quickUsage: no page has revision ${target.revision}`)
      return { blpageid: pageId }
    }
    if (target.pageId) return { blpageid: target.pageId }
    if (target.title) return { bltitle: target.title }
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
