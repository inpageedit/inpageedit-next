import { Service, type InPageEdit } from '@inpageedit/engine'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { createSignal, Show } from 'solid-js'
import { modalNode } from '../../ui/modal-content'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    reauth: ReauthService
  }
}

export interface ReauthPromptOptions {
  /** `operation` of the `reauthenticate` error, e.g. "editsitejscss" */
  operation: string
  /** Run again once the user has verified their identity */
  retry: () => unknown
}

/** URL parameter that marks the page a reauthentication window returns to */
const RETURN_PARAM = 'ipe-reauth'
const RETURN_PAGE = 'Special:BlankPage'
/** While the login window is open; each check is one small `authmanagerinfo` query */
const POLL_INTERVAL = 3000
/** Stop polling after this; the "I have verified" button still works */
const POLL_LIMIT = 10 * 60 * 1000

/**
 * MediaWiki asks for a fresh login before security-sensitive writes ($wgReauthenticateForActions:
 * site and user JS/CSS by default since 1.47). The login stays on the wiki's own page, which knows
 * its captchas, 2FA, OAuth and SSO: a window opens Special:UserLogin?force=<operation>, and the
 * waiting tab asks the API (`amisecuritysensitiveoperation`) whether the operation is allowed now.
 * Ask the API, not the window: a cross-origin login (SUL3) with COOP severs `window.opener` and
 * makes `popup.closed` read true at once. Do not use mediawiki.authenticationPopup either: it is
 * unstable, 1.47+ only, and pulls Vue and Codex.
 */
export class ReauthService extends Service {
  static inject = ['modal', 'api', 'wiki', 'currentPage', 'i18n', 'dom']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'reauth', true)
    ctx.i18n.define(
      'reauth',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    if (this.isReturnPage()) this.renderReturnPage()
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

  /** Whether the user may perform `operation` now without logging in again */
  async isVerified(operation: string) {
    const { data } = await this.ctx.api.get<{
      query?: { authmanagerinfo?: { securitysensitiveoperationstatus?: string } }
    }>({
      action: 'query',
      meta: 'authmanagerinfo',
      amisecuritysensitiveoperation: operation,
    })
    return data?.query?.authmanagerinfo?.securitysensitiveoperationstatus === 'ok'
  }

  /**
   * Explain the refusal and offer the wiki's login in a window. Once the API says the operation is
   * allowed (checked while the window is open, when this tab regains focus, or on "I have
   * verified"), the prompt closes and `retry` runs. Close the returned modal to give up.
   */
  prompt({ operation, retry }: ReauthPromptOptions) {
    const $ = (key: string) => this.ctx.$(`reauth.${key}`)
    const [notYet, setNotYet] = createSignal(false)
    const modal = this.ctx.modal
      .createObject({
        title: $('title'),
        className: 'ipe-reauth ipe-modal-compact-buttons',
        sizeClass: 'small',
        center: true,
      })
      .init()
    modal.setContent(
      modalNode(
        () => (
          <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.5rem' }}>
            <p style={{ margin: 0 }}>{$('content')}</p>
            <Show when={notYet()}>
              <p style={{ margin: 0 }}>
                <strong>{$('notYet')}</strong>
              </p>
            </Show>
          </div>
        ),
        modal
      )
    )

    let done = false
    /** A background check is in flight */
    let polling = false
    /** An "I have verified" check is in flight */
    let confirming = false
    let pollTimer: ReturnType<typeof setInterval> | undefined
    const stop = () => {
      clearInterval(pollTimer)
      window.removeEventListener('focus', onFocus)
    }
    // Both kinds of check may come back ok: retry once
    const finish = () => {
      if (done || modal.isDestroyed) return
      done = true
      modal.close()
      void retry()
    }
    const poll = async () => {
      if (done || polling || confirming || modal.isDestroyed) return
      polling = true
      try {
        if (await this.isVerified(operation)) finish()
      } catch (error) {
        this.ctx.logger('REAUTH').warn('check', error)
      } finally {
        polling = false
      }
    }
    // Always a fresh request: a background check still in flight may have been sent before the
    // login finished, and its "not yet" would be stale.
    const confirm = async () => {
      if (done || confirming || modal.isDestroyed) return
      confirming = true
      setNotYet(false)
      modal.setLoadingState(true)
      try {
        if (await this.isVerified(operation)) return finish()
        setNotYet(true)
      } catch (error) {
        this.ctx.logger('REAUTH').warn('check', error)
        setNotYet(true)
      } finally {
        confirming = false
        if (!modal.isDestroyed) modal.setLoadingState(false)
      }
    }
    const onFocus = () => void poll()

    modal.addButton({
      label: $('open'),
      className: 'ipe-is-primary',
      // Open the window in the click itself: anything later is blocked as a popup
      method: () => {
        const url = this.ctx.wiki.getUrl('Special:UserLogin', {
          force: operation,
          returnto: RETURN_PAGE,
          returntoquery: `${RETURN_PARAM}=1`,
        })
        window.open(url, 'ipe-reauth', 'popup,width=520,height=720')
        setNotYet(false)
        stop()
        const started = Date.now()
        pollTimer = setInterval(() => {
          if (Date.now() - started > POLL_LIMIT) clearInterval(pollTimer)
          else void poll()
        }, POLL_INTERVAL)
        window.addEventListener('focus', onFocus)
      },
    })
    modal.addButton({ label: $('verified'), method: () => void confirm() })
    modal.addButton({ label: this.ctx.$('std.cancel'), method: () => modal.close() })
    modal.setOptions({ onClose: stop })
    modal.show()
    return modal
  }

  private isReturnPage() {
    const { currentPage } = this.ctx
    return (
      currentPage.pageContext.wgCanonicalSpecialPageName === 'Blankpage' &&
      currentPage.params.has(RETURN_PARAM)
    )
  }

  /** Tell the user they are done here; the waiting tab finds out from the API on its own */
  private renderReturnPage() {
    // Other locales load after this renders: read the messages again when they arrive
    const [language, setLanguage] = createSignal(0)
    this.ctx.on('i18n/changed', () => setLanguage((v) => v + 1))
    const $ = (key: string) => (language(), this.ctx.$(`reauth.${key}`))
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
    // Browsers refuse to close a window a script did not open (or one a COOP login moved to
    // another browsing context): the button stays for that.
    window.close()
  }
}

export default ReauthService
