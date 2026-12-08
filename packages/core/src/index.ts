/**
 * Autoloader: the file one-click users load from their common.js / gadget.
 * Keep its path (dist/index.js) and its side effects stable.
 */
import { Endpoints } from './constants/endpoints'
import { createBrowserInPageEdit, type InPageEdit } from './browser'
import { readPageContext, apiEndpointOf } from './bootstrap/rlconf'
import { installModuleQueue } from './bootstrap/modules'
import { installHmrRuntime } from './bootstrap/hmr'

export * from './browser'

declare global {
  interface Window {
    ipe?: InPageEdit
    RLQ?: { push(callback: () => void): void } | Array<() => void>
  }
}

const AUTOLOADED = Symbol.for('InPageEdit.autoloaded')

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

async function autoload() {
  const w = window as any
  if (w[AUTOLOADED]) return
  w[AUTOLOADED] = true

  // A 0.19 instance (site gadget) may already run: take over from it. 0.19.2+ checks AUTOLOADED and
  // stays out when it loads after us; older 0.19 would stop this instance instead.
  if (typeof w.ipe?.stop === 'function') await w.ipe.stop()

  // Throws MissingPageContextError outside a MediaWiki page: the rejection is the console report
  // (production builds strip console.* calls) and stops the startup.
  const page = readPageContext()

  const ipe = createBrowserInPageEdit({ page })
  window.ipe = ipe
  if (STYLE_URL)
    ipe.inject(['resourceLoader'], (ctx) => void ctx.resourceLoader.loadStyle(STYLE_URL))
  // Always present: plugin authors hot-reload their plugin on a live wiki running a release
  installHmrRuntime(ipe)

  const modulesInstalled = installModuleQueue(ipe)
  await ipe.start()
  await ipe.ready
  await modulesInstalled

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

autoload()
