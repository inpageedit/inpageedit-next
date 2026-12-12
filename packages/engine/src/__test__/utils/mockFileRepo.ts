import { WikiSaikouCore } from 'wiki-saikou/core'

/**
 * A foreign file repository wiki that understands siteinfo, allmessages and action=upload
 * (including the `exists` / `duplicate` warnings and stashing by filekey).
 */
export class MockFileRepo {
  files = new Map<string, { size: number; sha: string; text: string; comment: string }>()
  requests: Record<string, any>[] = []
  messages: Record<string, string> = {
    licenses: '* Free\n** cc-by-4.0|CC BY 4.0',
    'license-header': 'Licensing',
  }
  extensions = ['png', 'jpg']
  userInfo = { id: 900, name: 'Foreign Uploader' }
  beforeSiteInfo?: () => Promise<void>
  uploadImageInfo = true
  fileUrl?: string
  private stash = new Map<string, { size: number; sha: string }>()
  private nextKey = 1

  constructor(readonly endpoint = 'https://upload.example.com/api.php') {}

  private async handle(params: Record<string, any>): Promise<any> {
    this.requests.push(params)
    if (params.action === 'query') {
      if (params.meta?.includes('tokens')) return { query: { tokens: { csrftoken: 'token+\\' } } }
      if (params.meta === 'userinfo') return { query: { userinfo: this.userInfo } }
      if (params.generator === 'allimages') return { query: { pages: [] } }
      if (params.prop === 'imageinfo') {
        return { query: { pages: [{ imageinfo: [{ url: this.fileUrl }] }] } }
      }
      if (params.meta === 'siteinfo') {
        const extensions = this.extensions.map((ext) => ({ ext }))
        await this.beforeSiteInfo?.()
        return {
          query: {
            general: { lang: 'en', maxuploadsize: 1024 },
            fileextensions: extensions,
          },
        }
      }
      if (params.meta === 'allmessages') {
        return {
          query: {
            allmessages: String(params.ammessages)
              .split('|')
              .map((name) => ({ name, content: this.messages[name] })),
          },
        }
      }
    }
    if (params.action === 'upload') {
      const filename = String(params.filename)
      let blob: { size: number; sha: string }
      if (params.filekey) {
        const stashed = this.stash.get(params.filekey)
        if (!stashed) return error('stashfailed')
        blob = stashed
      } else if (params.file instanceof Blob) {
        blob = { size: params.file.size, sha: await params.file.text() }
      } else {
        return error('nofile')
      }
      if (blob.size > 1024) return error('file-too-large')
      if (!params.ignorewarnings) {
        const warnings: Record<string, unknown> = {}
        if (this.files.has(filename)) warnings.exists = filename
        const dup = [...this.files].filter(([, f]) => f.sha === blob.sha).map(([n]) => n)
        if (dup.length) warnings.duplicate = dup
        if (Object.keys(warnings).length) {
          const filekey = `key${this.nextKey++}`
          this.stash.set(filekey, blob)
          return { upload: { result: 'Warning', warnings, filekey } }
        }
      }
      this.files.set(filename, {
        ...blob,
        text: String(params.text ?? ''),
        comment: String(params.comment ?? ''),
      })
      return {
        upload: {
          result: 'Success',
          filename,
          imageinfo: this.uploadImageInfo ? { url: `https://upload.example.com/images/${filename}` } : undefined,
        },
      }
    }
    return error('unknown_action')
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init)
    const params: Record<string, any> = Object.fromEntries(new URL(req.url).searchParams)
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
    return Response.json(await this.handle(params))
  }

  createClient() {
    return new WikiSaikouCore({
      baseURL: this.endpoint,
      fexiosConfigs: { fetch: this.fetch },
      throwOnApiError: true,
    })
  }
}

function error(code: string) {
  return { errors: [{ code, text: code, module: 'upload' }] }
}
