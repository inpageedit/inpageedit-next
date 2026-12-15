import { MockWikiPageTools } from '../../engine/src/__test__/utils/mockWikiPageTools'

/** Set by the mock login page (dev/main.tsx), shared by every tab of the dev server */
export const MOCK_REAUTH_KEY = 'ipe-dev:reauthenticated-at'
/** Short, so the reauthentication flow can be tried again a minute later */
const MOCK_REAUTH_TIME = 60_000

function isReauthenticated() {
  return Date.now() - Number(localStorage.getItem(MOCK_REAUTH_KEY) ?? 0) < MOCK_REAUTH_TIME
}

/**
 * Dev-page wiki: the test mocks plus rough `parse`, `compare` and `upload`, enough to click
 * through every official feature without a real wiki. The HTML is a stand-in, not MediaWiki's.
 */
export class MockDevWiki extends MockWikiPageTools {
  files = new Map<string, MockDevFile>()

  constructor() {
    super()
    // A few earlier uploads, for "My recent uploads"
    this.files.set('Manual.pdf', {
      url: 'data:application/pdf,',
      size: 1024,
      mime: 'application/pdf',
      timestamp: new Date(Date.now() - 7 * 86_400_000).toISOString(),
    })
    for (let i = 1; i <= 5; i++) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="160" height="120" fill="hsl(${i * 60} 60% 55%)"/><text x="80" y="70" font-size="32" text-anchor="middle" fill="white">${i}</text></svg>`
      this.files.set(`Sample ${i}.svg`, {
        url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
        size: svg.length,
        mime: 'image/svg+xml',
        timestamp: new Date(Date.now() - (6 - i) * 86_400_000).toISOString(),
      })
    }
    const base = this.fetch
    this.fetch = async (input, init) => {
      const req = new Request(input, init)
      const params = await readParams(req.clone())
      if (params.action === 'query' && params.meta === 'siteinfo') {
        // Asked by quick-upload about a (foreign) file repository
        return Response.json({
          query: {
            general: { lang: 'zh', maxuploadsize: 100 * 1024 * 1024 },
            fileextensions: ['png', 'gif', 'jpg', 'jpeg', 'webp', 'svg', 'pdf', 'mp4'].map(
              (ext) => ({ ext })
            ),
          },
        })
      }
      if (params.action === 'query' && params.generator === 'allimages') {
        return Response.json(this.allimages(params))
      }
      if (params.action === 'parse') return Response.json(this.parse(params))
      if (params.action === 'compare') return Response.json(this.compare(params))
      if (params.action === 'upload') return Response.json(this.upload(params))
      if (params.action === 'query' && params.meta === 'authmanagerinfo') {
        const status = isReauthenticated() ? 'ok' : 'reauth'
        return Response.json({
          query: { authmanagerinfo: { securitysensitiveoperationstatus: status } },
        })
      }
      if (
        params.action === 'edit' &&
        /^MediaWiki:.+\.(js|css)$/i.test(params.title ?? '') &&
        !isReauthenticated()
      ) {
        return Response.json({
          errors: [
            {
              code: 'reauthenticate',
              text: `You must [${location.origin}/wiki/Special:UserLogin?force=editsitejscss verify your identity] to perform this action.`,
              module: 'edit',
              data: { operation: 'editsitejscss' },
            },
          ],
        })
      }
      return base(req)
    }
  }

  private textOf(title?: string, revid?: number) {
    for (const [t, page] of this.pages) {
      const rev = revid
        ? page.revisions.find((r) => r.revid === revid)
        : t === title
          ? page.revisions.at(-1)
          : undefined
      if (rev) return { title: t, rev }
    }
  }

  private parse(params: Record<string, any>) {
    const title = String(params.title ?? params.page ?? 'API')
    const text = String(params.text ?? this.textOf(title)?.rev.content ?? '')
    return {
      parse: {
        title,
        pageid: 0,
        text: renderWikitext(text),
        categories: [...text.matchAll(/\[\[Category:([^\]|]+)/gi)].map((m) => ({
          category: m[1].trim(),
          sortkey: '',
        })),
        langlinks: [],
        links: [],
        templates: [],
        images: [],
        externallinks: [],
        sections: [],
        parsewarnings: [],
        displaytitle: title,
        iwlinks: [],
        properties: {},
      },
    }
  }

  private compare(params: Record<string, any>) {
    const side = (prefix: 'from' | 'to') => {
      if (params[`${prefix}text`] !== undefined) {
        return {
          text: String(params[`${prefix}text`]),
          meta: { [`${prefix}title`]: params[`${prefix}title`] },
        }
      }
      let found = params[`${prefix}rev`]
        ? this.textOf(undefined, Number(params[`${prefix}rev`]))
        : this.textOf(String(params[`${prefix}title`] ?? ''))
      if (prefix === 'to' && params.torelative) {
        const from = this.textOf(undefined, Number(params.fromrev))
        const revs = from ? this.pages.get(from.title)!.revisions : []
        const i = revs.findIndex((r) => r.revid === from?.rev.revid)
        const rel = { prev: revs[i - 1], next: revs[i + 1], cur: revs.at(-1) }[
          params.torelative as 'prev' | 'next' | 'cur'
        ]
        found = rel && from ? { title: from.title, rev: rel } : undefined
      }
      if (!found) return undefined
      return {
        text: found.rev.content,
        meta: {
          [`${prefix}title`]: found.title,
          [`${prefix}revid`]: found.rev.revid,
          [`${prefix}timestamp`]: found.rev.timestamp,
          [`${prefix}user`]: 'Example user',
          [`${prefix}size`]: found.rev.content.length,
          [`${prefix}parsedcomment`]: found.rev.summary ?? '',
        },
      }
    }
    const from = side('from')
    const to = side('to')
    if (!from || !to)
      return { errors: [{ code: 'nosuchrevid', text: 'nosuchrevid', module: 'compare' }] }
    // `torelative=prev` compares the earlier revision on the left
    const [left, right] = params.torelative === 'prev' ? [to, from] : [from, to]
    const body =
      params.difftype === 'inline'
        ? inlineDiff(left.text, right.text)
        : diffRows(left.text, right.text)
    return { compare: { ...left.meta, ...right.meta, body } }
  }

  /** Files are the uploads (and samples) of this mock */
  protected override fileInfo(title: string) {
    const file = this.files.get(title.replace(/^File:/, ''))
    if (!file) return undefined
    const image = file.mime.startsWith('image/')
    return {
      url: file.url,
      thumburl: image ? file.url : undefined,
      mime: file.mime,
      size: file.size,
      ...(image && { width: 160, height: 120 }),
    }
  }

  /** `generator=allimages` sorted by time, newest first; every file counts as the user's */
  private allimages(params: Record<string, any>) {
    const limit = Number(params.gailimit) || 10
    const offset = Number(params.gaicontinue) || 0
    const sorted = [...this.files].sort(([, a], [, b]) => b.timestamp.localeCompare(a.timestamp))
    const pages = sorted.slice(offset, offset + limit).map(([name, f]) => ({
      title: `File:${name}`,
      imageinfo: [
        { url: f.url, thumburl: f.url, timestamp: f.timestamp, size: f.size, mime: f.mime },
      ],
    }))
    const next = offset + limit
    return {
      query: { pages },
      ...(next < sorted.length && {
        continue: { gaicontinue: String(next), continue: 'gaicontinue||' },
      }),
    }
  }

  private upload(params: Record<string, any>) {
    const filename = String(params.filename)
    if (!params.ignorewarnings && this.files.has(filename)) {
      return {
        upload: { result: 'Warning', warnings: { exists: filename }, filekey: `key-${filename}` },
      }
    }
    const file = params.file instanceof Blob ? params.file : undefined
    const url = file ? URL.createObjectURL(file) : `https://example.com/images/${filename}`
    this.files.set(filename, {
      url,
      size: file?.size ?? 0,
      mime: file?.type || 'application/octet-stream',
      timestamp: new Date().toISOString(),
    })
    this.write(`File:${filename}`, String(params.text ?? ''))
    return { upload: { result: 'Success', filename, imageinfo: { url } } }
  }
}

interface MockDevFile {
  url: string
  size: number
  mime: string
  timestamp: string
}

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function renderWikitext(text: string) {
  const inline = (line: string) =>
    escape(line)
      .replace(/'''(.+?)'''/g, '<b>$1</b>')
      .replace(/''(.+?)''/g, '<i>$1</i>')
      .replace(/\[\[Category:[^\]]+\]\]/gi, '')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '<a href="/wiki/$1">$2</a>')
      .replace(/\[\[([^\]]+)\]\]/g, '<a href="/wiki/$1">$1</a>')
  const html: string[] = []
  let paragraph: string[] = []
  const flush = () => {
    const body = paragraph.map(inline).join(' ').trim()
    if (body) html.push(`<p>${body}</p>`)
    paragraph = []
  }
  for (const line of text.split('\n')) {
    const heading = line.match(/^(={2,6})\s*(.+?)\s*\1\s*$/)
    if (heading) {
      flush()
      html.push(`<h${heading[1].length}>${escape(heading[2])}</h${heading[1].length}>`)
    } else if (!line.trim()) flush()
    else paragraph.push(line)
  }
  flush()
  return html.join('\n')
}

function diffRows(from: string, to: string) {
  const a = from.split('\n')
  const b = to.split('\n')
  const rows: string[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue
    const left =
      a[i] === undefined
        ? '<td colspan="2" class="diff-empty"></td>'
        : `<td class="diff-marker">−</td><td class="diff-deletedline"><div>${escape(a[i])}</div></td>`
    const right =
      b[i] === undefined
        ? '<td colspan="2" class="diff-empty"></td>'
        : `<td class="diff-marker">+</td><td class="diff-addedline"><div>${escape(b[i])}</div></td>`
    rows.push(
      `<tr><td colspan="2" class="diff-lineno">Line ${i + 1}:</td><td colspan="2" class="diff-lineno">Line ${i + 1}:</td></tr><tr>${left}${right}</tr>`
    )
  }
  return rows.join('')
}

// The mock only tests the renderer and switch; a real wiki computes the edit script.
function inlineDiff(from: string, to: string) {
  const before = from.split('\n')
  const after = to.split('\n')
  const body = Array.from({ length: Math.max(before.length, after.length) }, (_, i) => {
    if (before[i] === after[i]) return ''
    return `<div class="mw-diff-inline-changed">${before[i] === undefined ? '' : `<del>${escape(before[i])}</del>`}${after[i] === undefined ? '' : `<ins>${escape(after[i])}</ins>`}</div>`
  }).join('')
  return body ? `<tr><td colspan="4">${body}</td></tr>` : ''
}

async function readParams(req: Request): Promise<Record<string, any>> {
  const params: Record<string, any> = Object.fromEntries(new URL(req.url).searchParams)
  if (req.method === 'POST') {
    if (req.headers.get('content-type')?.includes('multipart/form-data')) {
      ;(await req.formData()).forEach(
        (v, k) => (params[k] = typeof v === 'string' ? v.replace(/\r\n/g, '\n') : v)
      )
    } else {
      Object.assign(params, Object.fromEntries(new URLSearchParams(await req.text())))
    }
  }
  return params
}
