import { MediaWikiApiError } from 'wiki-saikou/core'
import type { MwApiParams } from '../services/api.js'

interface ApiGet {
  get(params: MwApiParams): Promise<{ data: any }>
}

/**
 * One generator batch of a `generator=…&prop=…` query: the batch's pages with their props, merged
 * across the prop continuations, and the cursor of the next batch (undefined after the last).
 *
 * Until `batchcomplete`, MediaWiki sends the prop data of a batch over several responses that list
 * the batch's pages again; each page takes the first value of each prop. `follow` names the prop
 * continue parameters to follow (e.g. `iicontinue`); any other ends the batch, e.g. `iistart`,
 * which walks the older versions of a lone file.
 */
export async function queryBatch(
  api: ApiGet,
  params: MwApiParams,
  options: { cursor?: Record<string, string>; follow: string[]; skip?: string[] }
): Promise<{ pages: any[]; cursor?: Record<string, string> }> {
  const byTitle = new Map<string, any>()
  let next = options.cursor ?? {}
  const seen = new Set<string>()
  for (;;) {
    const key = JSON.stringify(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)))
    if (seen.has(key)) throw new Error('[InPageEdit] query batch repeated a continuation cursor')
    seen.add(key)
    const { data } = await api.get({ action: 'query', ...params, ...next })
    for (const page of data?.query?.pages ?? []) {
      byTitle.set(page.title, { ...page, ...byTitle.get(page.title) })
    }
    const more: Record<string, string> | undefined = data?.continue
    if (!data?.batchcomplete && more && options.follow.some((key) => key in more)) {
      next = more
      continue
    }
    if (!data?.batchcomplete && more && options.skip?.some((key) => key in more)) {
      // Until batchcomplete the response may echo the CURRENT generator cursor. Discover
      // the next batch by running just this generator batch, without the skipped property.
      const { prop: _prop, iiprop: _iiprop, iiurlwidth: _iiurlwidth, ...generatorParams } = params
      const response = await api.get({ action: 'query', ...generatorParams, ...options.cursor })
      return {
        pages: [...byTitle.values()],
        cursor: generatorCursor(response.data?.continue, params.generator),
      }
    }
    return { pages: [...byTitle.values()], cursor: generatorCursor(more, params.generator) }
  }
}

/** The generator's own continue parameters, which start the next batch */
function generatorCursor(
  more: Record<string, string> | undefined,
  generator: MwApiParams[string]
): Record<string, string> | undefined {
  // `continue` is `<generator continue params>||<finished modules>`, e.g. `gimcontinue||`
  const [keys] = String(more?.continue ?? '').split('||')
  if (!more || !generator || !keys) return undefined
  const cursor: Record<string, string> = { continue: `${keys}||` }
  for (const key of keys.split('|')) {
    if (!(key in more)) return undefined
    cursor[key] = more[key]
  }
  return cursor
}

/** A page by page ID, title or revision, in that priority */
export interface PageSelector {
  title?: string
  pageId?: number
  /** Selects the page the revision belongs to */
  revision?: number
}

export function pageSelectorParams(page: PageSelector): MwApiParams {
  if (page.pageId) return { pageids: page.pageId }
  if (page.title) return { titles: page.title }
  if (page.revision) return { revids: page.revision }
  throw new Error('[InPageEdit] give a title, page ID or revision')
}

/** Every template (any transcluded page) a page uses, following continue. Empty for a missing page. */
export function pageTemplates(api: ApiGet, page: PageSelector) {
  return pageList(api, page, 'templates', 'tllimit')
}

/** Every file a page embeds or links with [[File:…]], following continue. Empty for a missing page. */
export function pageImages(api: ApiGet, page: PageSelector) {
  return pageList(api, page, 'images', 'imlimit')
}

async function pageList(
  api: ApiGet,
  page: PageSelector,
  prop: 'templates' | 'images',
  limit: string
): Promise<{ ns: number; title: string }[]> {
  const params: MwApiParams = { prop, [limit]: 'max', ...pageSelectorParams(page) }
  const entries: { ns: number; title: string }[] = []
  let next: Record<string, string> | undefined = {}
  while (next) {
    const { data } = await api.get({ action: 'query', ...params, ...next })
    for (const item of data?.query?.pages ?? []) entries.push(...(item[prop] ?? []))
    next = data?.continue
  }
  return entries
}

/**
 * Runs an imageinfo query with thumbnail parameters, and once more without them when MediaWiki
 * cannot scale one of the files (`urlparamnormal`, e.g. a GIF whose size it cannot read): that
 * error fails the whole query, so one such file would hide every other file. Without thumbnail
 * parameters the files come with their full-size URL only.
 */
export async function withThumbFallback<T>(
  thumb: MwApiParams,
  run: (thumb: MwApiParams) => Promise<T>
): Promise<T> {
  try {
    return await run(thumb)
  } catch (error) {
    if (MediaWikiApiError.is(error) && error.code === 'urlparamnormal') return run({})
    throw error
  }
}
