import {
  QuickRedirectAbortError,
  QuickRedirectSourceExistsError,
  Service,
  type InPageEdit,
  type QuickRedirectOptions,
} from '@inpageedit/engine'
import { createSignal, createUniqueId } from 'solid-js'
import type { CustomIPEModal } from '../../services/modal'
import { Field } from '../../ui/form'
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
    wikiPage: { required: true },
    wikiTitle: { required: true },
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
          overwrite: options.overwrite,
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
        if (error instanceof QuickRedirectSourceExistsError) {
          this.resolveExistingSource(error.options)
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

  private resolveExistingSource({ from, to }: Readonly<Required<QuickRedirectOptions>>) {
    const $ = (key: string, params?: Record<string, string>) =>
      this.ctx.$(`quickRedirectUI.${key}`, params)
    const modal = this.ctx.modal
      .createObject({
        title: $('conflict.title'),
        className: 'ipe-quick-redirect-conflict ipe-modal-compact-buttons',
        content: $('conflict.content', { from }),
        center: true,
      })
      .init()
    modal.addButton({
      label: this.ctx.quickEditUI ? $('conflict.quickEdit') : $('conflict.edit'),
      className: 'ipe-is-primary ipe-is-ghost',
      method: () => {
        modal.close()
        if (this.ctx.quickEditUI) {
          void this.ctx.quickEditUI.open({
            title: from,
            summary: $('conflict.reason', { to }),
            reloadAfterSave: false,
          })
        } else {
          location.assign(this.ctx.wiki.getUrl(from, { action: 'edit' }))
        }
      },
    })
    if (this.ctx.wiki.hasRight('delete')) {
      modal.addButton({
        label: $('conflict.quickDelete'),
        className: 'ipe-is-danger ipe-is-ghost',
        method: async () => {
          modal.setLoadingState(true)
          try {
            const page = await this.ctx.wikiPage.WikiPage.newFromApi({ titles: from, prop: 'info' })
            if (!page.pageInfo.pageid) throw new Error($('conflict.missing'))
            const title = page.pageInfo.title
            modal.setLoadingState(false)
            modal.close()
            const file = this.ctx.wikiTitle.newTitle(title).getNamespaceId() === 6
            const confirm = this.ctx.modal
              .createObject({
                title: $('conflict.quickDelete'),
                className: 'ipe-quick-redirect-delete ipe-modal-compact-buttons',
                content: $(file ? 'conflict.confirmFile' : 'conflict.confirm', { from: title }),
                center: true,
              })
              .init()
            confirm.addButton({
              label: $('conflict.delete'),
              className: 'ipe-is-danger',
              method: async () => {
                confirm.setLoadingState(true)
                try {
                  await page.delete($('conflict.deleteReason', { to }))
                  confirm.setLoadingState(false)
                  confirm.close()
                  this.ctx.modal.notify('success', { content: $('conflict.deleted') })
                } catch (error) {
                  confirm.setLoadingState(false)
                  this.ctx.modal.notify('error', {
                    content: error instanceof Error ? error.message : String(error),
                  })
                }
              },
            })
            confirm.addButton({
              label: this.ctx.$('std.cancel'),
              method: () => confirm.close(),
            })
            confirm.show()
          } catch (error) {
            modal.setLoadingState(false)
            this.ctx.modal.notify('error', {
              content: error instanceof Error ? error.message : String(error),
            })
          }
        },
      })
    }
    modal.addButton({ label: this.ctx.$('std.cancel'), method: () => modal.close() })
    modal.show()
  }
}

export default QuickRedirectUIService
