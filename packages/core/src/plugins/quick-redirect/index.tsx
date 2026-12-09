import {
  QuickRedirectAbortError,
  Service,
  type InPageEdit,
  type QuickRedirectOptions,
} from '@inpageedit/engine'
import { createSignal, createUniqueId } from 'solid-js'
import type { CustomIPEModal } from '../../services/modal'
import { CheckBox, Field } from '../../ui/form'
import { createSlots, modalNode } from '../../ui/modal-content'
import { TwinSwapInput } from '../../ui/TwinSwapInput'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

export type QuickRedirectOpenOptions = Partial<QuickRedirectOptions>

/** Stable, always-empty containers for other plugins to fill. Never re-rendered. */
export interface QuickRedirectSlots {
  /** Top of the form: notices, warnings */
  notices: HTMLElement
  /** After the options */
  options: HTMLElement
  /** End of the form */
  footer: HTMLElement
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickRedirectUI: QuickRedirectUIService
  }
  interface Events {
    /** The form is shown. `root` is the form; its inner structure is not a stable API: use `slots`. */
    'quick-redirect-ui/opened'(payload: {
      options: QuickRedirectOpenOptions
      modal: CustomIPEModal
      root: HTMLFormElement
      slots: QuickRedirectSlots
    }): void
  }
}

/** tabler "file-symlink" */
const IconRedirect = () => (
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
    <path d="M4 21v-4a3 3 0 0 1 3 -3h5" />
    <path d="M9 17l3 -3l-3 -3" />
    <path d="M14 3v4a1 1 0 0 0 1 1h4" />
    <path d="M5 11v-6a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2h-9.5" />
  </svg>
)

export class QuickRedirectUIService extends Service {
  static inject = ['quickRedirect', 'modal', 'currentPage', 'i18n']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickRedirectUI', true)
    ctx.i18n.define(
      'quickRedirectUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    ctx.inject(['toolbox'], (ctx) => {
      ctx.toolbox.addButton({
        id: 'quick-redirect',
        group: 'group1',
        index: 2,
        icon: () => <IconRedirect />,
        tooltip: () => ctx.$('quickRedirectUI.quickRedirect'),
        onClick: () => this.open(),
      })
    })
  }

  /** Open the redirect form. Without `from` and `to` it targets the page currently shown. */
  open(options: QuickRedirectOpenOptions = {}) {
    const $ = (key: string) => this.ctx.$(`quickRedirectUI.${key}`)
    const { currentPage } = this.ctx
    const current = currentPage.isEditable ? currentPage.wikiTitle?.getPrefixedText() : undefined
    const [from, setFrom] = createSignal(options.from ?? '')
    const [to, setTo] = createSignal(options.to ?? (options.from ? '' : (current ?? '')))
    const [reason, setReason] = createSignal(
      options.reason ?? this.ctx.quickRedirect.prefs.get('reason')
    )
    const [overwrite, setOverwrite] = createSignal(!!options.overwrite)
    const idPrefix = `ipe-quick-redirect-${createUniqueId()}`

    const modal = this.ctx.modal
      .createObject({
        title: $('quickRedirect'),
        className: 'ipe-quick-redirect ipe-modal-compact-buttons',
        sizeClass: 'smallToMedium',
        center: true,
      })
      .init()

    const submit = async () => {
      modal.setLoadingState(true)
      try {
        await this.ctx.quickRedirect.create({
          from: from(),
          to: to(),
          reason: reason(),
          overwrite: overwrite(),
        })
        modal.setLoadingState(false)
        modal.close()
        this.ctx.modal.notify('success', {
          title: this.ctx.$('std.success'),
          content: $('success'),
        })
      } catch (error) {
        modal.setLoadingState(false)
        if (error instanceof QuickRedirectAbortError) {
          this.ctx.modal.notify('warning', { content: error.message })
          return
        }
        this.ctx.modal.notify('error', {
          title: $('error'),
          content: error instanceof Error ? error.message : String(error),
        })
      }
    }

    const slots: QuickRedirectSlots = createSlots('ipe-quick-redirect', [
      'notices',
      'options',
      'footer',
    ])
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
          <Field label={this.ctx.$('std.reason')} for={`${idPrefix}-reason`}>
            <input
              id={`${idPrefix}-reason`}
              name="reason"
              value={reason()}
              style={{ width: '100%' }}
              onInput={(e) => setReason(e.currentTarget.value)}
            />
          </Field>
          <div>
            <CheckBox name="overwrite" checked={overwrite()} onChange={setOverwrite}>
              {$('overwrite')}
            </CheckBox>
          </div>
          {slots.options}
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
    this.ctx.emit('quick-redirect-ui/opened', { options, modal, root: form, slots })
    return modal
  }
}

export default QuickRedirectUIService
