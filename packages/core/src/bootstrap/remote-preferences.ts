import type { InPageEdit } from '@inpageedit/engine'

export interface RemotePreferencesSource {
  apiUrl: string
  title: string
}

const TTL = 15 * 60 * 1000
const TIMEOUT = 2500
const MAX_LENGTH = 256 * 1024

// Only reviewed, built-in presentation and editor settings. Remote data must not
// install or enable plugins, change code sources, or populate secret/plugin fields.
const ALLOWED_KEYS = new Set([
  'i18n.language',
  'theme.theme',
  'quickEdit.summary',
  'quickEdit.summaryOldRevision',
  'quickEdit.minor',
  'quickEdit.watchlist',
  'quickEditUI.floatingWindow',
  'quickEditUI.outSideClose',
  'quickEditUI.editFont',
  'quickEditUI.keyshortcutSave',
  'quickEditUI.keyshortcutSaveMinor',
  'quickDiffUI.keyshortcut',
  'quickDiffUI.layout',
  'quickMove.reason',
  'quickMove.movetalk',
  'quickMove.movesubpages',
])

type RecordValue = Record<string, unknown>

function filterRecord(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Remote preferences must be a JSON object')
  }
  return Object.fromEntries(Object.entries(value).filter(([key]) => ALLOWED_KEYS.has(key)))
}

function requestUrl(source: RemotePreferencesSource): URL {
  const url = new URL(source.apiUrl)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new TypeError('Expected an HTTPS MediaWiki API endpoint without credentials or parameters')
  }
  if (typeof source.title !== 'string' || !source.title.trim()) {
    throw new TypeError('Remote preference page title is required')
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
  return url
}

async function requestRecord(url: URL): Promise<RecordValue> {
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (!response.ok) throw new Error('Remote preferences request failed')
  const result = await response.json()
  const pages = result?.query?.pages
  const slot = Array.isArray(pages) && pages.length === 1
    ? pages[0]?.revisions?.[0]?.slots?.main
    : undefined
  if (slot?.contentmodel !== 'json' || typeof slot.content !== 'string' ||
    slot.content.length > MAX_LENGTH || result.error) {
    throw new TypeError('Remote preference page must contain JSON')
  }
  return filterRecord(JSON.parse(slot.content))
}

export async function installRemotePreferences(
  ctx: InPageEdit,
  source: RemotePreferencesSource
): Promise<void> {
  try {
    const url = requestUrl(source)
    const db = ctx.storage.createDatabase<RecordValue>('remote-preferences', { ttl: TTL, version: 1 })
    const key = JSON.stringify([ctx.wiki.userInfo.id, ctx.wiki.userInfo.name, url.href])
    const entry = await db.getEntry(key).catch(() => undefined)
    let record = entry ? filterRecord(entry.value) : undefined
    if (!entry || Date.now() - entry.time >= TTL) {
      try {
        record = await requestRecord(url)
        await db.set(key, record).catch(() => {})
      } catch {
        // Keep the last valid payload; without one the site's local preferences stay in effect.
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
    for (const [namespace, values] of groups) ctx.preferences.lock(namespace, values)
  } catch {
    // An invalid opt-in must not prevent IPE from starting.
  }
}
