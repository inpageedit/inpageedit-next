/**
 * Autoloader: the file one-click users load from their common.js / gadget.
 * Keep its path (dist/index.js) and its side effects stable.
 */
// Only the SDK's public API: this file is also the complete example the SDK guide points to
import {
  apiEndpointOf,
  compareVersions,
  createBrowserInPageEdit,
  Endpoints,
  InPageEdit,
  installHmrRuntime,
  installModuleQueue,
  installRemotePreferences,
  type RemotePreferencesSource,
  OfficialFeatures,
  parseVersion,
  Market,
  readPageContext,
} from './browser'

export * from './browser'

/** MediaWiki's queue: a callback, or `[modules, callback]` to run once they are loaded */
type RLQEntry = (() => void) | [string | string[], () => void]

declare global {
  interface Window {
    ipe?: InPageEdit
    __IPE_REMOTE_PREFERENCES__?: RemotePreferencesSource
    RLQ?: { push(entry: RLQEntry): void } | RLQEntry[]
  }
}

/**
 * Releases ship the stylesheet as a sibling `style.css`, and a wiki loads only this script, so the
 * autoloader fetches it. Read the script URL now: `document.currentScript` (the UMD fallback) is
 * only set while the script is first evaluated.
 *
 * Only a script served as core's own `dist/index.js` or `lib/index.umd.js` has that sibling. When
 * an app bundles core (the website), the URL is one of the app's chunks: never derive a stylesheet
 * URL from it, the request 404s on every page.
 */
// The UMD bundle has no import.meta (it becomes `{}`). Also keep `new URL('…', import.meta.url)`
// off one line: Vite would treat that as a source asset to bundle.
const SCRIPT_URL =
  import.meta.env.VITE_BUILD_FORMAT === 'bundle'
    ? (document.currentScript as HTMLScriptElement | null)?.src
    : import.meta.url
const IS_RELEASE_SCRIPT =
  !!SCRIPT_URL && /\/(dist\/index|lib\/index\.umd)\.js$/.test(new URL(SCRIPT_URL).pathname)
const STYLE_URL =
  import.meta.env.PROD && IS_RELEASE_SCRIPT ? new URL('style.css', SCRIPT_URL).href : undefined

/**
 * One IPE per page, the newest wins. A page can load IPE twice (a site gadget and the user's own
 * JS, possibly different versions, in either order): every version from 0.19.2 on applies the same
 * rule, so the outcome does not depend on load order. A running instance whose version cannot be
 * compared is left alone.
 */
function isNewerThanRunning(running: { version?: unknown }) {
  const mine = parseVersion(InPageEdit.version)
  const theirs = typeof running.version === 'string' ? parseVersion(running.version) : null
  return !!mine && !!theirs && compareVersions(mine, theirs) > 0
}

/** Shared with 0.19.2+, which writes the same key: 1.0 knows which version a user comes from. */
const LAST_VERSION_KEY = 'InPageEdit:lastVersion'

// localStorage throws when storage is blocked; the version record is a nicety, never fatal.
function readLastVersion() {
  try {
    return localStorage.getItem(LAST_VERSION_KEY) ?? undefined
  } catch {
    return undefined
  }
}
function writeLastVersion(version: string) {
  try {
    localStorage.setItem(LAST_VERSION_KEY, version)
  } catch {}
}

async function autoload() {
  const running = window.ipe as { version?: unknown; stop?: () => unknown } | undefined
  if (running) {
    if (typeof running.stop !== 'function' || !isNewerThanRunning(running)) return
    await running.stop()
  }

  // Throws MissingPageContextError if mw.config lacks the site facts: the rejection is the console
  // report (production builds strip console.* calls) and stops the startup.
  const page = readPageContext()

  const ipe = createBrowserInPageEdit({ page, previousVersion: readLastVersion() })
  window.ipe = ipe
  // Before the market: core's stylesheet must enter the style slot ahead of any plugin's, so a
  // plugin wins ties with core
  if (STYLE_URL)
    ipe.inject(['resourceLoader'], (ctx) => void ctx.resourceLoader.loadStyle(STYLE_URL))
  ipe.plugin(OfficialFeatures)
  ipe.plugin(Market)
  // Always present: plugin authors hot-reload their plugin on a live wiki running a release
  installHmrRuntime(ipe)

  const modulesInstalled = installModuleQueue(ipe)
  await ipe.start()
  await ipe.ready
  await modulesInstalled
  if (window.__IPE_REMOTE_PREFERENCES__) {
    await installRemotePreferences(ipe, window.__IPE_REMOTE_PREFERENCES__)
  }
  writeLastVersion(ipe.version)

  // Kept for existing gadgets. Fired through RLQ because mw may not be loaded yet.
  ;(window.RLQ ||= []).push(() => (window as any).mw?.hook?.('InPageEdit.ready').fire(ipe))

  ipe
    .logger('AUTOLOAD')
    .info(
      '\n' +
        '    ____      ____                   ______    ___ __ \n   /  _/___  / __ \\____ _____ ____  / ____/___/ (_) /_\n   / // __ \\/ /_/ / __ `/ __ `/ _ \\/ __/ / __  / / __/\n _/ // / / / ____/ /_/ / /_/ /  __/ /___/ /_/ / / /_  \n/___/_/ /_/_/    \\__,_/\\__, /\\___/_____/\\__,_/_/\\__/  \n                      /____/                v' +
        ipe.version +
        `\n- Wiki API Endpoint: ${apiEndpointOf(page)}\n- Documentation:     ${Endpoints.HOME_URL}\n- Bug Reports:       ${Endpoints.GITHUB_URL}`
    )
}

/**
 * Start once mw.config holds the site facts. An RLQ callback runs as soon as MediaWiki's startup
 * module has run, before any other module; loaded from common.js or a gadget, startup has already
 * run and the callback runs at once, injected earlier (a userscript) it waits for startup. Off
 * MediaWiki it never runs, so IPE stays silent there.
 *
 * Up to MediaWiki 1.44 startup itself sets the site facts (wgServer…). From 1.45 they come with
 * the mediawiki.base module, which startup only begins to load: when they are missing, queue again
 * in RLQ's `[modules, callback]` form, which mediawiki.base runs once loaded. `mw.loader.using`
 * cannot wait instead: it is defined by mediawiki.base too. Keep the callback from throwing: on a
 * real wiki an exception would escape into startup's RLQ processing.
 */
;(window.RLQ ||= []).push(() => {
  if (typeof (window as any).mw?.config?.get('wgServer') === 'string') void autoload()
  else window.RLQ!.push([['mediawiki.base'], () => void autoload()])
})
