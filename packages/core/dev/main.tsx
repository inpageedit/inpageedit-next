import { render } from '@solidjs/web'
import { createSignal, For } from 'solid-js'
import loaderTemplateRaw from './loader.template.js?raw'
import hostileSkin from './hostile-skin.css?raw'
import { setupMockWiki } from './mock'
import { MOCK_REAUTH_KEY } from './mockDevWiki'
import logo from '../../../website/.vitepress/public/images/logo/ipe-uwu.png'

const ENTRY_URL = new URL(import.meta.env.DEV ? '/src/index.ts' : '/index.js', location.href)
const LOADER = loaderTemplateRaw.replaceAll('__ENTRY_URL__', ENTRY_URL.href)

type Theme = 'auto' | 'light' | 'dark'

function CopyButton(props: { value: string }) {
  const [copied, setCopied] = createSignal(false)
  return (
    <button
      class="dev-btn"
      onClick={async () => {
        await navigator.clipboard.writeText(props.value)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied() ? '✓ Copied' : 'Copy'}
    </button>
  )
}

/** Vector 2022's theme classes on <html>, one per switch value */
const SKIN_THEME_CLASSES: Record<Theme, string> = {
  auto: 'skin-theme-clientpref-os',
  light: 'skin-theme-clientpref-day',
  dark: 'skin-theme-clientpref-night',
}

/**
 * The fake skin's theme switch (the page, not IPE: IPE follows it only when its own theme is
 * "follow site skin") and the hostile-skin test.
 */
function Toolbar() {
  const [theme, setTheme] = createSignal<Theme>('auto')
  const [hostile, setHostile] = createSignal(false)
  const applyTheme = (value: Theme) => {
    setTheme(value)
    document.documentElement.classList.remove(...Object.values(SKIN_THEME_CLASSES))
    document.documentElement.classList.add(SKIN_THEME_CLASSES[value])
  }
  const toggleHostile = () => {
    const on = !hostile()
    setHostile(on)
    document.getElementById('dev-hostile-skin')?.remove()
    if (on) {
      const style = document.createElement('style')
      style.id = 'dev-hostile-skin'
      style.textContent = hostileSkin
      document.head.append(style)
    }
  }
  return (
    <div class="dev-toolbar">
      <a href="/ui.html">UI gallery</a>
      <div class="dev-segmented" role="radiogroup" aria-label="Skin theme" title="Skin theme">
        <For each={['auto', 'light', 'dark'] as Theme[]}>
          {(value) => (
            <button
              role="radio"
              aria-checked={theme() === value ? 'true' : 'false'}
              class={{ 'is-active': theme() === value }}
              onClick={() => applyTheme(value)}
            >
              {value}
            </button>
          )}
        </For>
      </div>
      <label class="dev-switch" title="Inject skin CSS that restyles bare elements">
        <input type="checkbox" checked={hostile()} onChange={toggleHostile} />
        <span>Hostile skin</span>
      </label>
    </div>
  )
}

/** Special:UserLogin?force=…: stands in for the wiki's own reauthentication form */
function MockLogin() {
  const params = new URLSearchParams(location.search)
  const login = () => {
    localStorage.setItem(MOCK_REAUTH_KEY, String(Date.now()))
    const query = params.get('returntoquery')
    location.assign(`/wiki/${params.get('returnto') ?? 'Example'}${query ? `?${query}` : ''}`)
  }
  return (
    <main class="dev-main">
      <article class="mw-body" id="content">
        <h1 class="firstHeading">Log in (mock)</h1>
        <p>
          Reauthenticating for <code>{params.get('force') ?? '-'}</code>. A real wiki shows its own
          form here: password, 2FA, OAuth or SSO.
        </p>
        <button type="button" class="dev-btn" onClick={login}>
          Log in
        </button>
      </article>
    </main>
  )
}

function App(props: { blankPage: boolean }) {
  return (
    <>
      <header class="dev-header">
        <div class="dev-brand">
          <img src={logo} alt="" />
          <div>
            <strong>InPageEdit NEXT</strong>
            <span>dev playground</span>
          </div>
        </div>
        <Toolbar />
      </header>

      <main class="dev-main">
        <article class="mw-body" id="content">
          <h1 class="firstHeading">{props.blankPage ? 'Blank page' : 'Example'}</h1>
          <div id="mw-content-text">
            <div class="mw-parser-output" hidden={props.blankPage}>
              <p>
                This page fakes a MediaWiki page (<code>mw.config</code> and an in-memory API) and
                loads the real autoloader. Nothing you save leaves the browser. Use the toolbox in
                the bottom-right corner, or try the links below.
              </p>
              <p>
                <a href="/wiki/Template:Notice" title="Template:Notice">
                  Template:Notice
                </a>
                {' · '}
                <a
                  href="/w/index.php?title=Missing_page&action=edit&redlink=1"
                  class="new"
                  title="Missing page"
                >
                  Missing page
                </a>
                {' · '}
                <a href="/w/index.php?title=Example&diff=101&oldid=100">diff 100 → 101</a>
                {' · '}
                <a href="/w/index.php?title=MediaWiki:Common.js&action=edit">
                  MediaWiki:Common.js (asks for reauthentication)
                </a>
              </p>
              <p>
                <button type="button">A bare page button</button>{' '}
                <input type="text" placeholder="A bare page input" />
              </p>
            </div>
          </div>
        </article>

        <aside class="dev-aside">
          <section class="dev-card">
            <h2>Entrypoint</h2>
            <div class="dev-row">
              <a href={ENTRY_URL.href}>{ENTRY_URL.href}</a>
              <CopyButton value={ENTRY_URL.href} />
            </div>
          </section>
          <section class="dev-card">
            <h2>Loader</h2>
            <p>Paste into the console or your common.js to debug on a real wiki.</p>
            <pre>
              <code>{LOADER}</code>
            </pre>
            <CopyButton value={LOADER} />
          </section>
        </aside>
      </main>
    </>
  )
}

const root = document.getElementById('app')!
root.replaceChildren()
const special = decodeURIComponent(location.pathname).match(/^\/wiki\/Special:(\w+)$/)?.[1]
if (special === 'UserLogin') {
  // MediaWiki loads no user scripts on its login page
  render(() => <MockLogin />, root)
} else {
  const blankPage = special === 'BlankPage'
  render(() => <App blankPage={blankPage} />, root)
  ;(window as any).mockWiki = setupMockWiki({ blankPage })
  import('../src/index')
}
