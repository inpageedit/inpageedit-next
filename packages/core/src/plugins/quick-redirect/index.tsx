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
import { IconRedirectFilled } from '../../ui/icons'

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
    /**
     * The source page already exists and overwrite was off: a dialog offers Overwrite, Quick Edit
     * and Cancel. Add your own action with `modal.addButton`.
     */
    'quick-redirect-ui/conflict'(payload: {
      options: Readonly<QuickRedirectOptions>
      modal: CustomIPEModal
      /** The source is a file page with an uploaded file */
      isFile: boolean
    }): void
  }
}

/** tabler "file-symlink" */
export class QuickRedirectUIService extends Service {
  static inject = {
    quickRedirect: { required: true },
    modal: { required: true },
    currentPage: { required: true },
    i18n: { required: true },
    wiki: { required: true },
    quickEditUI: { required: false },
  }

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
        icon: () => <IconRedirectFilled />,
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

    const submit = async (force = false) => {
      modal.setLoadingState(true)
      const request = { from: from(), to: to(), reason: reason(), overwrite: force || overwrite() }
      try {
        await this.ctx.quickRedirect.create(request)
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
        if (!request.overwrite && (error as { code?: string })?.code === 'articleexists') {
          void this.showConflict(request, () => submit(true))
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

  /** The source page exists: overwrite it, edit it instead, or give up */
  private async showConflict(options: QuickRedirectOptions, overwrite: () => void) {
    const $ = (key: string, params?: Record<string, string>) =>
      this.ctx.$(`quickRedirectUI.conflict.${key}`, params)
    const isFile = await this.hasFile(options.from).catch(() => false)
    const modal = this.ctx.modal
      .createObject({
        title: $('title'),
        className: 'ipe-quick-redirect-conflict ipe-modal-compact-buttons',
        sizeClass: 'small',
        center: true,
      })
      .init()
    modal.setContent(
      modalNode(
        () => (
          <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.5rem' }}>
            <p style={{ margin: 0 }}>{$('content', { from: options.from })}</p>
            {isFile && <p style={{ margin: 0 }}>{$('file')}</p>}
          </div>
        ),
        modal
      )
    )
    modal.addButton({
      label: $('overwrite'),
      className: 'ipe-is-danger',
      method: () => {
        modal.close()
        overwrite()
      },
    })
    modal.addButton({
      label: $('edit'),
      className: 'ipe-is-ghost',
      method: () => {
        modal.close()
        if (this.ctx.quickEditUI) void this.ctx.quickEditUI.open({ title: options.from })
        else location.assign(this.ctx.wiki.getUrl(options.from, { action: 'edit' }))
      },
    })
    modal.addButton({ label: this.ctx.$('std.cancel'), method: () => modal.close() })
    modal.show()
    this.ctx.emit('quick-redirect-ui/conflict', { options, modal, isFile })
  }

  /** A file page with an uploaded file (local or from a shared repository) */
  private async hasFile(title: string) {
    const { data } = await this.ctx.api.get<{
      query?: { pages?: { ns: number; imagerepository?: string }[] }
    }>({ action: 'query', titles: title, prop: 'imageinfo', iiprop: 'timestamp' })
    const page = data?.query?.pages?.[0]
    return page?.ns === 6 && !!page.imagerepository
  }
}

export default QuickRedirectUIService
