import { Service, type InPageEdit } from '@inpageedit/engine'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { createSignal } from 'solid-js'
import { modalNode } from '../../ui/modal-content'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    reauth: ReauthService
  }
  interface BroadcastMessages {
    /** A reauthentication window came back; `nonce` names the request it answers */
    'reauth/done': { nonce: string }
  }
}

export interface ReauthPromptOptions {
  /** `operation` of the `reauthenticate` error, e.g. "editsitejscss" */
  operation: string
  /** Run again once the user has verified their identity */
  retry: () => unknown
  /** Label of the retry button; default "Try again" */
  retryLabel?: string
}

/** URL parameter that marks the page a reauthentication window returns to */
const RETURN_PARAM = 'ipe-reauth'
const RETURN_PAGE = 'Special:BlankPage'

/**
 * MediaWiki asks for a fresh login before security-sensitive writes ($wgReauthenticateForActions:
 * site and user JS/CSS by default since 1.47). The login itself stays on the wiki's own page,
 * which knows its captchas, 2FA, OAuth and SSO: a window opens it, comes back to
 * Special:BlankPage?ipe-reauth=<nonce>, and the IPE loaded there tells the waiting tab.
 * The tab is told through `broadcast`, not `window.opener`: a cross-origin login (SUL3) with COOP
 * severs the opener.
 */
export class ReauthService extends Service {
  static inject = ['modal', 'broadcast', 'wiki', 'currentPage', 'i18n', 'dom']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'reauth', true)
    ctx.i18n.define(
      'reauth',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    const nonce = this.returnNonce()
    if (nonce) this.finishReturn(nonce)
  }

  /** The `operation` of a `reauthenticate` API error, or undefined for any other error */
  static operationOf(error: unknown): string | undefined {
    if (!MediaWikiApiError.is(error)) return
    const found = error.errors.find((e) => e.code === 'reauthenticate') as
      | { data?: { operation?: unknown } }
      | undefined
    const operation = found?.data?.operation
    return typeof operation === 'string' ? operation : undefined
  }

  /** Explain the refusal and offer to verify in a window; retries by itself once it comes back */
  prompt({ operation, retry, retryLabel }: ReauthPromptOptions) {
    const $ = (key: string) => this.ctx.$(`reauth.${key}`)
    const nonce = Math.random().toString(36).slice(2)
    const modal = this.ctx.modal
      .createObject({
        title: $('title'),
        className: 'ipe-reauth ipe-modal-compact-buttons',
        sizeClass: 'small',
        center: true,
      })
      .init()
    modal.setContent(modalNode(() => <p style={{ margin: 0 }}>{$('content')}</p>, modal))
    modal.addButton({
      label: $('verify'),
      className: 'ipe-is-primary',
      // Open the window in the click itself: anything later is blocked as a popup
      method: () => {
        const url = this.ctx.wiki.getUrl('Special:UserLogin', {
          force: operation,
          returnto: RETURN_PAGE,
          returntoquery: `${RETURN_PARAM}=${nonce}`,
        })
        window.open(url, `ipe-reauth-${nonce}`, 'popup,width=520,height=720')
      },
    })
    modal.addButton({
      label: retryLabel ?? $('retry'),
      method: () => {
        modal.close()
        void retry()
      },
    })
    modal.addButton({ label: this.ctx.$('std.cancel'), method: () => modal.close() })
    const stop = this.ctx.broadcast.on('reauth/done', (data) => {
      if (data?.nonce !== nonce || modal.isDestroyed) return
      modal.close()
      void retry()
    })
    modal.setOptions({ onClose: () => stop() })
    modal.show()
    return modal
  }

  private returnNonce() {
    const { currentPage } = this.ctx
    if (currentPage.pageContext.wgCanonicalSpecialPageName !== 'Blankpage') return
    return currentPage.params.get(RETURN_PARAM) || undefined
  }

  private finishReturn(nonce: string) {
    // Other locales load after this renders: read the messages again when they arrive
    const [language, setLanguage] = createSignal(0)
    this.ctx.on('i18n/changed', () => setLanguage((v) => v + 1))
    const $ = (key: string) => (language(), this.ctx.$(`reauth.${key}`))
    this.ctx.broadcast.post('reauth/done', { nonce })
    const target = document.getElementById('mw-content-text')
    if (target) {
      this.ctx.mount(target, () => (
        <div class="ipe-reauth-done">
          <p>{$('done')}</p>
          <button type="button" class="ipe-modal-btn ipe-is-primary" onClick={() => window.close()}>
            {$('close')}
          </button>
        </div>
      ))
    }
    // Leave the message time to go out; browsers refuse to close a window a script did not
    // open (or one a COOP login moved to another browsing context): the button stays for that.
    setTimeout(() => window.close(), 300)
  }
}

export default ReauthService
