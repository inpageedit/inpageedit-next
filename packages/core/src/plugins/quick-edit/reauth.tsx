/**
 * Reauthentication for quick edit. MediaWiki asks for a fresh login before security-sensitive
 * writes ($wgReauthenticateForActions, e.g. site and user JS/CSS); the API refuses them with the
 * error `reauthenticate`. Without this, such a save could never succeed.
 *
 * This is part of quick edit, not a service: quick edit is its only user, and few wikis turn the
 * check on. Should another feature need it (quick move of a JS page, say), promote it to a service
 * then, and consider a general way to load rarely used services on demand once there is a second
 * case to shape it.
 *
 * The login stays on the wiki's own page, which knows its captchas, 2FA, OAuth and SSO: a window
 * opens Special:UserLogin?force=<operation>, and the waiting tab asks the API
 * (`amisecuritysensitiveoperation`) whether the operation is allowed now. Ask the API, not the
 * window: a cross-origin login (SUL3) with COOP severs `window.opener` and makes `popup.closed`
 * read true at once. Do not use mediawiki.authenticationPopup either: it is unstable, 1.47+ only,
 * and pulls Vue and Codex.
 */
import type { InPageEdit } from '@inpageedit/engine'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { createSignal, Show } from 'solid-js'
import { modalNode } from '../../ui/modal-content'
import { ProgressBar } from '../../ui/ProgressBar'

/** URL parameter that marks the page a reauthentication window returns to */
const RETURN_PARAM = 'ipe-reauth'
const RETURN_PAGE = 'Special:BlankPage'
/** While the login window is open; each check is one small `authmanagerinfo` query */
const POLL_INTERVAL = 3000
/** Stop polling after this; the "I have verified" button still works */
const POLL_LIMIT = 10 * 60 * 1000
/** "I have verified" stays disabled this long after a "not yet" */
const CONFIRM_COOLDOWN = 3000

type Translate = (key: string, params?: Record<string, unknown>) => string

/** The `operation` of a `reauthenticate` API error, or undefined for any other error */
export function reauthOperation(error: unknown): string | undefined {
  if (!MediaWikiApiError.is(error)) return
  const found = error.errors.find((e) => e.code === 'reauthenticate') as
    | { data?: { operation?: unknown } }
    | undefined
  const operation = found?.data?.operation
  return typeof operation === 'string' ? operation : undefined
}

/** Whether the user may perform `operation` now without logging in again */
async function isVerified(ctx: InPageEdit, operation: string) {
  const { data } = await ctx.api.get<{
    query?: { authmanagerinfo?: { securitysensitiveoperationstatus?: string } }
  }>({
    action: 'query',
    meta: 'authmanagerinfo',
    amisecuritysensitiveoperation: operation,
  })
  return data?.query?.authmanagerinfo?.securitysensitiveoperationstatus === 'ok'
}

/**
 * Explain the refusal and walk the user through the wiki's login in a window. Resolves true once
 * the API says the operation is allowed (checked while the window is open, when this tab regains
 * focus, or on "I have verified"), false when the user closes the prompt.
 */
export function promptReauth(
  ctx: InPageEdit,
  $: Translate,
  { operation, target }: { operation: string; target: string }
): Promise<boolean> {
  const url = ctx.wiki.getUrl('Special:UserLogin', {
    force: operation,
    returnto: RETURN_PAGE,
    returntoquery: `${RETURN_PARAM}=1`,
  })
  /** 1: log in in the window; 2: come back, this tab checks */
  const [step, setStep] = createSignal<1 | 2>(1)
  /** This tab is checking in the background */
  const [waiting, setWaiting] = createSignal(false)
  /** The browser refused to open the window */
  const [blocked, setBlocked] = createSignal(false)
  const modal = ctx.modal
    .createObject({
      title: $('title', { target }),
      className: 'ipe-reauth ipe-modal-compact-buttons',
      sizeClass: 'small',
      center: true,
    })
    .init()
  const stepStyle = (n: 1 | 2) => ({
    opacity: step() === n ? 1 : 0.55,
    'font-weight': step() === n ? 'bold' : 'normal',
  })
  modal.setContent(
    modalNode(
      () => (
        <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.5rem' }}>
          <p style={{ margin: 0 }}>{$('content')}</p>
          <ol style={{ margin: 0, 'padding-left': '1.5em' }}>
            <li style={stepStyle(1)}>{$('step1')}</li>
            <Show when={blocked()}>
              <p style={{ margin: '0.25rem 0' }}>
                {$('blocked')}{' '}
                <a href={url} target="_blank" rel="opener" onClick={() => startWaiting()}>
                  {$('openLink')}
                </a>
              </p>
            </Show>
            <li style={stepStyle(2)}>{$('step2')}</li>
          </ol>
          <Show when={waiting()}>
            <ProgressBar />
            <p style={{ margin: 0, opacity: 0.75 }}>{$('waiting')}</p>
          </Show>
        </div>
      ),
      modal
    )
  )

  let resolve!: (verified: boolean) => void
  const result = new Promise<boolean>((r) => (resolve = r))
  let done = false
  /** A background check is in flight */
  let polling = false
  /** An "I have verified" check is in flight */
  let confirming = false
  let pollTimer: ReturnType<typeof setInterval> | undefined
  const stop = () => {
    clearInterval(pollTimer)
    setWaiting(false)
    window.removeEventListener('focus', onFocus)
  }
  // Both kinds of check may come back ok: settle once
  const finish = () => {
    if (done || modal.isDestroyed) return
    done = true
    resolve(true)
    modal.close()
    ctx.modal.notify('success', { title: ctx.$('std.success'), content: $('continue') })
  }
  const poll = async () => {
    if (done || polling || confirming || modal.isDestroyed) return
    polling = true
    try {
      if (await isVerified(ctx, operation)) finish()
    } catch (error) {
      ctx.logger('REAUTH').warn('check', error)
    } finally {
      polling = false
    }
  }
  // Always a fresh request: a background check still in flight may have been sent before the
  // login finished, and its "not yet" would be stale.
  const confirm = async (button: HTMLButtonElement | HTMLAnchorElement) => {
    if (done || confirming || modal.isDestroyed) return
    confirming = true
    modal.setLoadingState(true)
    let verified = false
    try {
      verified = await isVerified(ctx, operation)
    } catch (error) {
      ctx.logger('REAUTH').warn('check', error)
    } finally {
      confirming = false
      if (!modal.isDestroyed) modal.setLoadingState(false)
    }
    if (verified) return finish()
    ctx.modal.notify('warning', { title: ctx.$('std.warning'), content: $('notYet') })
    // A cooldown, so repeated clicks do not stack up toasts and requests
    button.setAttribute('disabled', '')
    setTimeout(() => button.removeAttribute('disabled'), CONFIRM_COOLDOWN)
  }
  const onFocus = () => void poll()

  /** The window is open: check in the background and make "I have verified" the next step */
  const startWaiting = () => {
    setBlocked(false)
    stop()
    const started = Date.now()
    pollTimer = setInterval(() => {
      if (Date.now() - started > POLL_LIMIT) {
        clearInterval(pollTimer)
        setWaiting(false)
      } else void poll()
    }, POLL_INTERVAL)
    window.addEventListener('focus', onFocus)
    setWaiting(true)
    if (step() === 2) return
    setStep(2)
    modal.setButtons([
      { label: $('reopen'), method: openWindow },
      {
        label: $('verified'),
        className: 'ipe-is-primary',
        method() {
          void confirm(this)
        },
      },
    ])
    // The clicked button is gone and focus fell to <body>, outside the modal's focus trap: from
    // there Tab can reach the editor's buttons underneath
    modal.get$modal().querySelector<HTMLElement>('.ipe-modal-btn.ipe-is-primary')?.focus()
  }
  // Open the window in the click itself: anything later is blocked as a popup
  const openWindow = () => {
    if (window.open(url, 'ipe-reauth', 'popup,width=520,height=720')) return startWaiting()
    setBlocked(true)
    ctx.modal.notify('warning', { title: ctx.$('std.warning'), content: $('blocked') })
  }

  modal.addButton({ label: $('open'), className: 'ipe-is-primary', method: openWindow })
  modal.setOptions({
    onClose: () => {
      stop()
      if (!done) resolve(false)
    },
  })
  modal.show()
  return result
}

/** The page a reauthentication window returns to */
export function isReauthReturnPage(ctx: InPageEdit) {
  const { currentPage } = ctx
  return (
    currentPage.pageContext.wgCanonicalSpecialPageName === 'Blankpage' &&
    currentPage.params.has(RETURN_PARAM)
  )
}

/**
 * Tell the user they are done here; the waiting tab finds out from the API on its own. `$` must
 * re-read the messages when other locales arrive, after this renders.
 */
export function renderReauthReturnPage(ctx: InPageEdit, $: Translate) {
  const target = document.getElementById('mw-content-text')
  if (target) {
    ctx.mount(target, () => (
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
