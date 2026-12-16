import { WatchlistAction, type InPageEdit } from '@inpageedit/engine'

export type RemotePreferencesSource =
  | { url: string; apiUrl?: never; title?: never }
  | { apiUrl: string; title: string; url?: never }

type RemoteRequest = { mode: 'mediawiki' | 'direct'; url: URL }

const TTL = 15 * 60 * 1000
const TIMEOUT = 2500
const RETRY_DELAY = 60 * 1000
const MAX_LENGTH = 256 * 1024
const MAX_API_RESPONSE = 4 * MAX_LENGTH

// Only reviewed, built-in presentation and editor settings. Remote data must not
// install or enable plugins, change code sources, or populate secret/plugin fields.
const string = (value: unknown) => typeof value === 'string'
const boolean = (value: unknown) => typeof value === 'boolean'
const oneOf = (values: readonly unknown[]) => (value: unknown) => values.includes(value)
const validators = new Map([
  ['i18n.language', string],
  ['theme.theme', oneOf(['auto', 'light', 'dark', 'site'])],
  ['quickEdit.summary', string],
  ['quickEdit.summaryOldRevision', string],
  ['quickEdit.minor', boolean],
  ['quickEdit.watchlist', oneOf(Object.values(WatchlistAction))],
  ['quickEditUI.floatingWindow', boolean],
  ['quickEditUI.outSideClose', boolean],
  ['quickEditUI.editFont', string],
  ['quickEditUI.keyshortcutSave', string],
  ['quickEditUI.keyshortcutSaveMinor', string],
  ['quickDiffUI.keyshortcut', string],
  ['quickDiffUI.layout', oneOf(['preferences', 'table', 'inline'])],
  ['quickMove.reason', string],
  ['quickMove.movetalk', boolean],
  ['quickMove.movesubpages', boolean],
])

type RecordValue = Record<string, unknown>

function filterRecord(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Remote preferences must be a JSON object')
  }
  const entries = Object.entries(value).filter(([key]) => validators.has(key))
  if (entries.some(([key, value]) => !validators.get(key)?.(value))) {
    throw new TypeError('Remote preferences contain an invalid setting value')
  }
  return Object.fromEntries(entries)
}

function httpsUrl(value: string): URL {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new TypeError('Expected an HTTPS URL without credentials or a fragment')
  }
  return url
}

function makeRequest(source: RemotePreferencesSource): RemoteRequest {
  if ('url' in source) {
    if (typeof source.url !== 'string' || 'apiUrl' in source || 'title' in source) {
      throw new TypeError('Specify either a direct URL or a MediaWiki endpoint and title')
    }
    return { mode: 'direct', url: httpsUrl(source.url) }
  }
  const url = httpsUrl(source.apiUrl)
  if (url.search || typeof source.title !== 'string' || !source.title.trim()) {
    throw new TypeError('Expected a MediaWiki endpoint without parameters and a non-empty title')
  }
  url.search = new URLSearchParams({
    action: 'query',
    prop: 'revisions',
    rvprop: 'content|contentmodel',
    rvslots: 'main',
    format: 'json',
    formatversion: '2',
    origin: '*',
    titles: source.title.trim(),
  }).toString()
  return { mode: 'mediawiki', url }
}

async function readLimited(response: Response, limit: number): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) throw new TypeError('Missing remote preferences response body')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts: string[] = []
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) throw new RangeError('Remote preferences response is too large')
      parts.push(decoder.decode(value, { stream: true }))
    }
    parts.push(decoder.decode())
    return parts.join('')
  } catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

async function requestRecord({ mode, url }: RemoteRequest): Promise<RecordValue> {
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) throw new Error('Remote preferences request failed')
  const result = JSON.parse(await readLimited(response, mode === 'direct' ? MAX_LENGTH : MAX_API_RESPONSE))
  if (mode === 'direct') return filterRecord(result)
  const pages = result?.query?.pages
  const slot = Array.isArray(pages) && pages.length === 1
    ? pages[0]?.revisions?.[0]?.slots?.main
    : undefined
  if (slot?.contentmodel !== 'json' || typeof slot.content !== 'string' ||
    new TextEncoder().encode(slot.content).byteLength > MAX_LENGTH || result.error) {
    throw new TypeError('Remote preference page must contain JSON')
  }
  return filterRecord(JSON.parse(slot.content))
}

export async function installRemotePreferences(
  ctx: InPageEdit,
  preferences: Pick<InPageEdit['preferences'], 'lock'>,
  source: RemotePreferencesSource
): Promise<void> {
  try {
    const request = makeRequest(source)
    const db = ctx.storage.createDatabase<RecordValue>('remote-preferences', { ttl: TTL, version: 2 })
    const retry = ctx.storage.createDatabase<boolean>('remote-preferences-retry', { ttl: RETRY_DELAY })
    const key = JSON.stringify([
      ctx.wiki.userInfo.id,
      ctx.wiki.userInfo.name,
      request.mode,
      request.url.href,
    ])
    const entry = await db.getEntry(key).catch(() => undefined)
    let record: RecordValue | undefined
    if (entry) {
      try {
        record = filterRecord(entry.value)
      } catch {
        // Corrupt data is a cache miss even when its timestamp is recent.
      }
    }
    if ((!record || !entry || Date.now() - entry.time >= TTL) &&
      !(await retry.get(key).catch(() => undefined))) {
      try {
        record = await requestRecord(request)
        await db.set(key, record).catch(() => {})
      } catch {
        // Do not reset the timestamp of the last successful payload.
        await retry.set(key, true).catch(() => {})
      }
    }
    if (!record) return
    const groups = new Map<string, RecordValue>()
    for (const [qualified, value] of Object.entries(record)) {
      const dot = qualified.indexOf('.')
      const namespace = qualified.slice(0, dot)
      const values = groups.get(namespace) ?? {}
      values[qualified.slice(dot + 1)] = value
      groups.set(namespace, values)
    }
    for (const [namespace, values] of groups) preferences.lock(namespace, values)
  } catch {
    // An invalid opt-in must not prevent IPE from starting.
  }
}
