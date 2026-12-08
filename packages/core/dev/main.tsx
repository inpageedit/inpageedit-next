import { render } from '@solidjs/web'
import { createSignal } from 'solid-js'
import loaderTemplateRaw from './loader.template.js?raw'
import { setupMockWiki } from './mock'

const ENTRY_URL = new URL(import.meta.env.DEV ? '/src/index.ts' : '/index.js', location.href)
const LOADER = loaderTemplateRaw.replaceAll('__ENTRY_URL__', ENTRY_URL.href)

function CopyButton(props: { value: string }) {
  const [copied, setCopied] = createSignal(false)
  return (
    <button
      class="copy-btn"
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

function App() {
  return (
    <>
      <h1>InPageEdit NEXT</h1>
      <p>
        This page fakes a MediaWiki page (RLCONF + an in-memory API) and loads the real autoloader.
        To debug on a real wiki, paste the loader below into the browser console or your common.js.
      </p>
      <h2>Page content</h2>
      <section class="card" id="mw-content-text">
        <div class="mw-parser-output">
          <p>
            In-article links:{' '}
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
          </p>
        </div>
      </section>
      <h2>Entrypoint</h2>
      <section class="card">
        <a href={ENTRY_URL.href}>{ENTRY_URL.href}</a> <CopyButton value={ENTRY_URL.href} />
      </section>
      <h2>Loader</h2>
      <section class="card" style={{ position: 'relative' }}>
        <pre>
          <code>{LOADER}</code>
        </pre>
        <CopyButton value={LOADER} />
      </section>
    </>
  )
}

const root = document.getElementById('app')!
root.replaceChildren()
render(() => <App />, root)
;(window as any).mockWiki = setupMockWiki()
import('../src/index')
