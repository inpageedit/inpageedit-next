import { WatchlistAction, type InPageEdit } from '@inpageedit/engine'

export interface RemotePreferencesSource {
  apiUrl: string
  title: string
}

const TTL = 15 * 60 * 1000
const TIMEOUT = 2500
const MAX_LENGTH = 256 * 1024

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
  preferences: Pick<InPageEdit['preferences'], 'lock'>,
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
    for (const [namespace, values] of groups) preferences.lock(namespace, values)
  } catch {
    // An invalid opt-in must not prevent IPE from starting.
  }
}
