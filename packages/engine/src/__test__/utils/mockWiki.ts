import { WikiSaikouCore } from 'wiki-saikou/core'
import { MOCK_SITE_INFO, MOCK_USER_INFO } from './constants.js'

export const MOCK_ENDPOINT = 'https://example.com/w/api.php'

interface Revision {
  revid: number
  timestamp: string
  content: string
  summary: string
}

/**
 * A tiny in-memory MediaWiki that understands the queries the engine sends,
 * including the optimistic lock of action=edit.
 */
export class MockWiki {
  pages = new Map<string, { pageid: number; revisions: Revision[] }>()
  requests: Record<string, any>[] = []
  private nextPageId = 1
  private nextRevId = 100
  /** Monotonic fake clock, so timestamps always differ */
  private clock = Date.parse('2026-01-01T00:00:00Z')

  now() {
    this.clock += 1000
    return new Date(this.clock).toISOString().replace(/\.\d{3}Z$/, 'Z')
  }

  /** Write a revision directly, as another user would. */
  write(title: string, content: string) {
    let page = this.pages.get(title)
    if (!page) this.pages.set(title, (page = { pageid: this.nextPageId++, revisions: [] }))
    page.revisions.push({ revid: this.nextRevId++, timestamp: this.now(), content, summary: '' })
    return page
  }

  private pageInfo(title: string, rvsection?: string, revid?: number) {
    const page = this.pages.get(title)
    if (!page) {
      return { ns: 0, title, missing: true, pageid: 0, actions: { edit: true } }
    }
    const latest = page.revisions.at(-1)!
    const rev = revid ? page.revisions.find((r) => r.revid === revid)! : latest
    let content = rev.content
    if (rvsection !== undefined && rvsection !== '') {
      const parts = content.split(/(?=^==)/m)
      const hasLead = !/^==/.test(parts[0] ?? '')
      const sections = hasLead ? parts : ['', ...parts]
      content = sections[Number(rvsection)] ?? ''
    }
    return {
      pageid: page.pageid,
      ns: 0,
      title,
      lastrevid: latest.revid,
      touched: latest.timestamp,
      actions: { edit: true, move: true, delete: false },
      revisions: [{ revid: rev.revid, timestamp: rev.timestamp, content }],
    }
  }

  /** The account the API answers for; tests switch it to simulate another login. */
  userinfo: typeof MOCK_USER_INFO = MOCK_USER_INFO
  siteInfo: typeof MOCK_SITE_INFO = MOCK_SITE_INFO

  private handle(params: Record<string, any>): any {
    this.requests.push(params)
    const { action } = params
    if (action === 'query') {
      if (params.meta?.includes('tokens')) return { query: { tokens: { csrftoken: 'token+\\' } } }
      if (params.meta === 'siteinfo|filerepoinfo') return { query: this.siteInfo }
      if (params.meta === 'userinfo') return { query: { userinfo: this.userinfo } }
      let title = params.titles as string | undefined
      let revid: number | undefined
      if (params.revids) {
        revid = Number(params.revids)
        for (const [t, p] of this.pages) {
          if (p.revisions.some((r) => r.revid === revid)) title = t
        }
      }
      if (params.pageids) {
        for (const [t, p] of this.pages) if (p.pageid === Number(params.pageids)) title = t
        if (!title) return { query: { pages: [{ pageid: Number(params.pageids), missing: true }] } }
      }
      return {
        curtimestamp: this.now(),
        query: {
          pages: [this.pageInfo(String(title).replace(/_/g, ' '), params.rvsection, revid)],
        },
      }
    }
    if (action === 'edit') {
      if ((params.assert === 'user' && !this.userinfo.id) ||
          (params.assert === 'anon' && this.userinfo.id) ||
          (params.assertuser && params.assertuser !== this.userinfo.name)) {
        return error('assertnameduserfailed')
      }
      if (params.title !== undefined && params.pageid !== undefined) return error('invalidparammix')
      if (params.title === undefined && params.pageid === undefined) return error('missingparam')
      const title = params.pageid
        ? Array.from(this.pages).find(([, page]) => page.pageid === Number(params.pageid))?.[0]
        : String(params.title)
      if (!title) return error('nosuchpageid')
      const page = this.pages.get(title)
      const latest = page?.revisions.at(-1)
      if (params.createonly && page) return error('articleexists')
      if (params.nocreate && !page) return error('missingtitle')
      if (latest && Number(params.section) > 0 &&
          Number(params.section) > (latest.content.match(/^==/gm)?.length ?? 0)) {
        return error('nosuchsection')
      }
      if (latest && ((params.baserevid && latest.revid !== Number(params.baserevid)) ||
          (params.basetimestamp && latest.timestamp > params.basetimestamp))) {
        return error('editconflict')
      }
      if (!latest && params.starttimestamp && this.deletedAfter(title, params.starttimestamp)) {
        return error('pagedeleted')
      }
      let text = String(params.text)
      if (params.section !== undefined && params.section !== '' && latest) {
        const parts = latest.content.split(/(?=^==)/m)
        const hasLead = !/^==/.test(parts[0] ?? '')
        const sections = hasLead ? parts : ['', ...parts]
        sections[Number(params.section)] = text.endsWith('\n') ? text : text + '\n'
        text = sections.join('')
      }
      const written = this.write(title, text)
      const rev = written.revisions.at(-1)!
      rev.summary = String(params.summary ?? '')
      return { edit: { result: 'Success', pageid: written.pageid, title, newrevid: rev.revid } }
    }
    return error('unknown_action')
  }

  private deleted = new Map<string, string>()
  delete(title: string) {
    this.pages.delete(title)
    this.deleted.set(title, this.now())
  }
  private deletedAfter(title: string, since: string) {
    const at = this.deleted.get(title)
    return !!at && at > since
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    const params: Record<string, any> = Object.fromEntries(url.searchParams)
    if (req.method === 'POST') {
      if (req.headers.get('content-type')?.includes('multipart/form-data')) {
        ;(await req.formData()).forEach(
          // Multipart bodies carry CRLF line breaks; MediaWiki normalises them back.
          (v, k) => (params[k] = typeof v === 'string' ? v.replace(/\r\n/g, '\n') : v)
        )
      } else {
        Object.assign(params, Object.fromEntries(new URLSearchParams(await req.text())))
      }
    }
    return Response.json(this.handle(params))
  }

  createClient() {
    return new WikiSaikouCore({
      baseURL: MOCK_ENDPOINT,
      fexiosConfigs: { fetch: this.fetch },
      throwOnApiError: true,
    })
  }
}

function error(code: string) {
  return { errors: [{ code, text: code, module: 'edit' }] }
}
