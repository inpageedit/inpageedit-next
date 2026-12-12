import { MockWiki } from './mockWiki.js'

/**
 * MockWiki plus `action=move` and paged `prop=templates|images` queries.
 * Usage lists are seeded through `usage`, two entries per response to exercise `continue` (files:
 * see `usageFiles`);
 * `list=backlinks|embeddedin` answers from `backlinks` and `embeddedin`, cut at their limits.
 */
export class MockWikiPageTools extends MockWiki {
  usage = new Map<string, { templates: string[]; images: string[] }>()
  backlinks = new Map<string, { title: string; ns?: number; redirlinks?: string[] }[]>()
  embeddedin = new Map<string, string[]>()
  moves: Record<string, any>[] = []

  constructor() {
    super()
    const base = this.fetch
    this.fetch = async (input, init) => {
      const req = new Request(input, init)
      const params = await readParams(req.clone())
      if (params.action === 'move') return Response.json(this.move(params))
      if (params.action === 'query' && String(params.list).includes('backlinks')) {
        return Response.json(this.backlinksList(params))
      }
      if (params.action === 'query' && params.generator === 'images') {
        return Response.json(this.usageFiles(params))
      }
      if (params.action === 'query' && ['templates', 'images'].includes(params.prop)) {
        return Response.json(this.usageList(params))
      }
      return base(req)
    }
  }

  private move(params: Record<string, any>) {
    this.moves.push(params)
    const from = String(params.from)
    const to = String(params.to)
    const page = this.pages.get(from)
    if (!page) return apiError('missingtitle')
    if (this.pages.has(to)) return apiError('articleexists')
    this.pages.delete(from)
    this.pages.set(to, page)
    const redirectcreated = !params.noredirect
    if (redirectcreated) this.write(from, `#REDIRECT [[${to}]]`)
    return { move: { from, to, reason: params.reason ?? '', redirectcreated } }
  }

  /** imageinfo of a file; a file exists when its file page does */
  protected fileInfo(title: string): Record<string, any> | undefined {
    if (!this.pages.has(title)) return undefined
    const url = `https://example.com/images/${title.replace(/^File:/, '')}`
    return { url, thumburl: url, mime: 'image/png' }
  }

  /** Thumbnails per response: MediaWiki scales 50, here 2 to exercise iicontinue */
  thumbLimit = 2

  /**
   * `generator=images&prop=imageinfo` as MediaWiki answers it: a batch of `gimlimit` files, its
   * imageinfo `thumbLimit` at a time (iicontinue lists the whole batch again), and a batch of one
   * file continuing into its older versions (iistart)
   */
  private usageFiles(params: Record<string, any>) {
    const all = this.usage.get(String(params.titles))?.images ?? []
    const limit = params.gimlimit === 'max' ? all.length : Number(params.gimlimit)
    const offset = Number(params.gimcontinue ?? 0)
    const batch = all.slice(offset, offset + limit)
    const end = offset + limit
    if (params.prop !== 'imageinfo') {
      return {
        batchcomplete: true,
        ...(end < all.length && {
          continue: { gimcontinue: String(end), continue: 'gimcontinue||' },
        }),
        query: { pages: batch.map((title) => ({ ns: 6, title })) },
      }
    }
    const from = Number(params.iicontinue ?? 0)
    const pages = batch.map((title, i) => {
      const info = this.fileInfo(title)
      if (!info) return { ns: 6, title, missing: true }
      return i >= from && i < from + this.thumbLimit
        ? { ns: 6, title, imageinfo: [info] }
        : { ns: 6, title }
    })
    if (from + this.thumbLimit < batch.length) {
      const iicontinue = String(from + this.thumbLimit)
      return {
        continue: { iicontinue, gimcontinue: String(offset), continue: 'gimcontinue||' },
        query: { pages },
      }
    }
    if (batch.length === 1 && 'imageinfo' in pages[0]) {
      return {
        continue: {
          iistart: '2013-03-02T10:36:29Z',
          ...(params.gimcontinue && { gimcontinue: params.gimcontinue }),
          continue: params.gimcontinue ? 'gimcontinue||' : '||',
        },
        query: { pages },
      }
    }
    return {
      batchcomplete: true,
      ...(end < all.length && {
        continue: { gimcontinue: String(end), continue: 'gimcontinue||' },
      }),
      query: { pages },
    }
  }

  private backlinksList(params: Record<string, any>) {
    const title = String(params.bltitle)
    const all = this.backlinks.get(title) ?? []
    const limit = Number(params.bllimit)
    const backlinks = all.slice(0, limit).map(({ title, ns = 0, redirlinks }) => ({
      ns,
      title,
      ...(redirlinks && {
        redirect: true,
        redirlinks: redirlinks.map((t) => ({ ns: 0, title: t })),
      }),
    }))
    const embedded = String(params.list).includes('embeddedin')
      ? (this.embeddedin.get(title) ?? [])
      : []
    const eilimit = Number(params.eilimit)
    const more = all.length > limit || embedded.length > eilimit
    return {
      ...(more && { continue: { blcontinue: `0|${limit}`, continue: '-||' } }),
      query: {
        backlinks,
        ...(String(params.list).includes('embeddedin') && {
          embeddedin: embedded.slice(0, eilimit).map((t) => ({ ns: 0, title: t })),
        }),
      },
    }
  }

  private usageList(params: Record<string, any>) {
    const prop = params.prop as 'templates' | 'images'
    const title = String(params.titles)
    const all = this.usage.get(title)?.[prop] ?? []
    const offset = Number(params[`${prop === 'templates' ? 'tl' : 'im'}continue`] ?? 0)
    const slice = all.slice(offset, offset + 2)
    const page = this.pages.has(title)
      ? { pageid: 1, ns: 0, title, [prop]: slice.map((t) => ({ ns: 10, title: t })) }
      : { ns: 0, title, missing: true }
    const next = offset + 2
    return {
      ...(next < all.length && {
        continue: {
          [`${prop === 'templates' ? 'tl' : 'im'}continue`]: String(next),
          continue: '||',
        },
      }),
      query: { pages: [page] },
    }
  }
}

async function readParams(req: Request): Promise<Record<string, any>> {
  const params: Record<string, any> = Object.fromEntries(new URL(req.url).searchParams)
  if (req.method === 'POST') {
    if (req.headers.get('content-type')?.includes('multipart/form-data')) {
      ;(await req.formData()).forEach((v, k) => (params[k] = v))
    } else {
      Object.assign(params, Object.fromEntries(new URLSearchParams(await req.text())))
    }
  }
  return params
}

function apiError(code: string) {
  return { errors: [{ code, text: code, module: 'move' }] }
}
