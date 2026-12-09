import {
  QuickMoveAbortError,
  Service,
  type InPageEdit,
  type QuickMoveOptions,
} from '@inpageedit/engine'
import { createSignal, createUniqueId, Show } from 'solid-js'
import type { CustomIPEModal } from '../../services/modal'
import { CheckBox, Field } from '../../ui/form'
import { createSlots, modalNode } from '../../ui/modal-content'
import { TwinSwapInput } from '../../ui/TwinSwapInput'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

export type QuickMoveOpenOptions = Partial<QuickMoveOptions>

/** Stable, always-empty containers for other plugins to fill. Never re-rendered. */
export interface QuickMoveSlots {
  /** Top of the form: notices, warnings */
  notices: HTMLElement
  /** After the options */
  options: HTMLElement
  /** End of the form */
  footer: HTMLElement
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickMoveUI: QuickMoveUIService
  }
  interface Events {
    /** The form is shown. `root` is the form; its inner structure is not a stable API: use `slots`. */
    'quick-move-ui/opened'(payload: {
      options: QuickMoveOpenOptions
      modal: CustomIPEModal
      root: HTMLFormElement
      slots: QuickMoveSlots
    }): void
  }
}

/** tabler "forms" */
const IconMove = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="ipe-icon"
  >
    <path stroke="none" d="M0 0h24v24H0z" fill="none" />
    <path d="M12 3a3 3 0 0 0 -3 3v12a3 3 0 0 0 3 3" />
    <path d="M6 3a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3" />
    <path d="M13 7h7a1 1 0 0 1 1 1v8a1 1 0 0 1 -1 1h-7" />
    <path d="M5 7h-1a1 1 0 0 0 -1 1v8a1 1 0 0 0 1 1h1" />
    <path d="M17 12h.01" />
    <path d="M13 12h.01" />
  </svg>
)

export class QuickMoveUIService extends Service {
  static inject = ['quickMove', 'modal', 'currentPage', 'wiki', 'wikiTitle', 'i18n']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickMoveUI', true)
    ctx.i18n.define(
      'quickMoveUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    ctx.inject(['toolbox'], (ctx) => {
      ctx.toolbox.addButton({
        id: 'quick-move',
        group: 'group1',
        index: 1,
        icon: () => <IconMove />,
        tooltip: () => ctx.$('quickMoveUI.quickMove'),
        onClick: () => this.open(),
      })
    })
  }

  /** The page shown, when it is a real page that could be moved */
  private currentTitle(): string | undefined {
    const { currentPage } = this.ctx
    return currentPage.isEditable ? currentPage.wikiTitle?.getPrefixedText() : undefined
  }

  /** Open the move form. Without `from` it moves the page currently shown. */
  open(options: QuickMoveOpenOptions = {}) {
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`quickMoveUI.${key}`, params)
    const [from, setFrom] = createSignal(options.from ?? this.currentTitle() ?? '')
    const [to, setTo] = createSignal(options.to ?? '')
    const [reason, setReason] = createSignal(
      options.reason ?? this.ctx.quickMove.prefs.get('reason')
    )
    const [movetalk, setMovetalk] = createSignal(!!options.movetalk)
    const [movesubpages, setMovesubpages] = createSignal(!!options.movesubpages)
    const [noredirect, setNoredirect] = createSignal(!!options.noredirect)
    const canSuppressRedirect = this.ctx.wiki.hasRight('suppressredirect')
    const idPrefix = `ipe-quick-move-${createUniqueId()}`

    const modal = this.ctx.modal
      .createObject({
        title: $('quickMove'),
        className: 'ipe-quick-move ipe-modal-compact-buttons',
        sizeClass: 'smallToMedium',
        center: true,
      })
      .init()

    const submit = async () => {
      modal.setLoadingState(true)
      try {
        const result = await this.ctx.quickMove.move({
          from: from(),
          to: to(),
          reason: reason(),
          movetalk: movetalk(),
          movesubpages: movesubpages(),
          noredirect: canSuppressRedirect && noredirect(),
        })
        const current = this.ctx.currentPage.wikiTitle
        if (current?.equals(result.from)) {
          // The page shown no longer lives here: go to its new home
          location.href = this.ctx.wikiTitle.newTitle(result.to).getURL().toString()
          return
        }
        modal.setLoadingState(false)
        modal.close()
        this.ctx.modal.notify('success', {
          title: this.ctx.$('std.success'),
          content: $('success', { from: result.from, to: result.to }),
        })
      } catch (error) {
        modal.setLoadingState(false)
        this.notifyError(error)
      }
    }

    const slots: QuickMoveSlots = createSlots('ipe-quick-move', ['notices', 'options', 'footer'])
    // The form lays slot children out directly, so an empty slot adds no gap
    for (const slot of Object.values(slots)) slot.style.display = 'contents'
    let form!: HTMLFormElement
    const content = modalNode(
      () => (
        <form
          ref={(el) => (form = el)}
          style={{ display: 'flex', 'flex-direction': 'column', gap: '1rem' }}
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {slots.notices}
          <TwinSwapInput
            swapLabel={$('swap')}
            inputs={[
              {
                name: 'from',
                id: `${idPrefix}-from`,
                label: $('from'),
                value: from(),
                onInput: setFrom,
                required: true,
              },
              {
                name: 'to',
                id: `${idPrefix}-to`,
                label: $('to'),
                value: to(),
                onInput: setTo,
                required: true,
              },
            ]}
          />
          <div>
            <CheckBox name="movetalk" checked={movetalk()} onChange={setMovetalk}>
              {$('movetalk')}
            </CheckBox>
          </div>
          <div>
            <CheckBox name="movesubpages" checked={movesubpages()} onChange={setMovesubpages}>
              {$('movesubpages')}
            </CheckBox>
          </div>
          <Show when={canSuppressRedirect}>
            <div>
              <CheckBox name="noredirect" checked={noredirect()} onChange={setNoredirect}>
                {$('noredirect')}
              </CheckBox>
            </div>
          </Show>
          {slots.options}
          <Field label={this.ctx.$('std.reason')} for={`${idPrefix}-reason`}>
            <input
              id={`${idPrefix}-reason`}
              name="reason"
              value={reason()}
              style={{ width: '100%' }}
              onInput={(e) => setReason(e.currentTarget.value)}
            />
          </Field>
          {slots.footer}
        </form>
      ),
      modal
    )
    modal.setContent(content)
    modal.addButton({
      label: $('submit'),
      className: 'ipe-is-primary ipe-is-ghost',
      method: () => form.requestSubmit(),
    })
    modal.show()
    this.ctx.emit('quick-move-ui/opened', { options, modal, root: form, slots })
    return modal
  }

  private notifyError(error: unknown) {
    if (error instanceof QuickMoveAbortError) {
      this.ctx.modal.notify('warning', { content: error.message })
      return
    }
    this.ctx.modal.notify('error', {
      title: this.ctx.$('quickMoveUI.error'),
      content: error instanceof Error ? error.message : String(error),
    })
  }
}

export default QuickMoveUIService
