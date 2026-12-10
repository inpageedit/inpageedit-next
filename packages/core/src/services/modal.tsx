import { Service, type InPageEdit } from '@inpageedit/engine'
import { IPEModal, IPEModalEvent, type IPEModalOptions } from '@inpageedit/modal'
import { render } from '@solidjs/web'
import '@inpageedit/modal/style.css'
import { ProgressBar } from '../ui/ProgressBar'

export * from '@inpageedit/modal'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    modal: ModalService
  }
}

export class CustomIPEModal extends IPEModal {
  constructor(options: Partial<IPEModalOptions> = {}) {
    options.modalAnimation ||= { show: 'ipe-modal-fade-in', hide: 'ipe-modal-fade-out' }
    super(options)
  }

  private loading?: {
    inputs: (HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement)[]
    dispose: () => void
    el: HTMLElement
  }

  /**
   * While loading, close() is refused (Esc, the close button, clicks outside, closeAll): the
   * request is already sent and its effect cannot be undone by closing. Turn loading off before
   * closing on success. destroy() still works, for disposal.
   */
  close(): this {
    if (this.loading) return this
    return super.close()
  }

  /** Cover the whole window (header and footer included) with a progress bar and disable its controls. */
  setLoadingState(state: boolean) {
    this.get$window().classList.toggle('ipe-is-loading', state)
    if (state && !this.loading) {
      const inputs = [
        ...this.get$window().querySelectorAll<
          HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement
        >('input:not([disabled]),button:not([disabled]),textarea:not([disabled])'),
      ]
      inputs.forEach((el) => (el.disabled = true))
      const el = document.createElement('div')
      el.className = 'ipe-modal-loading-cover'
      const dispose = render(
        () => <ProgressBar style={{ width: '80%', 'max-width': '800px' }} />,
        el
      )
      this.get$window().append(el)
      this.loading = { inputs, dispose, el }
    } else if (!state && this.loading) {
      this.loading.inputs.forEach((el) => (el.disabled = false))
      this.loading.dispose()
      this.loading.el.remove()
      this.loading = undefined
    }
    return this
  }
}

type Statics = typeof CustomIPEModal

/**
 * Modals opened through this service close when the calling plugin is disposed.
 */
export class ModalService extends Service {
  readonly IPEModal = CustomIPEModal
  readonly IPEModalEvent = IPEModalEvent

  constructor(public ctx: InPageEdit) {
    super(ctx, 'modal', true)
  }

  /**
   * Tie a modal's lifetime to the caller: disposing the caller destroys the modal at once.
   * Release on Destroy, not Close: Close fires before the leave animation, and releasing there
   * runs the cleanup, which destroys the modal mid-animation.
   */
  private own<M extends IPEModal>(modal: M): M {
    const dispose = this.ctx.effect(() => () => void modal.destroy())
    modal.on(modal.Event.Destroy, () => void dispose())
    return modal
  }

  private withCloseLabel<T extends Partial<IPEModalOptions>>(options: T): T {
    return { ...options, closeLabel: options.closeLabel ?? this.ctx.$('std.close') }
  }

  createObject(...[options]: Parameters<Statics['createObject']>): CustomIPEModal {
    return this.own(CustomIPEModal.createObject(this.withCloseLabel(options)) as CustomIPEModal)
  }
  show(...[options]: Parameters<Statics['show']>): CustomIPEModal {
    return this.own(CustomIPEModal.show(this.withCloseLabel(options)) as CustomIPEModal)
  }
  dialog(...[options, callback]: Parameters<Statics['dialog']>): CustomIPEModal {
    return this.own(CustomIPEModal.dialog(this.withCloseLabel(options), callback) as CustomIPEModal)
  }
  confirm(...[options, callback]: Parameters<Statics['confirm']>): CustomIPEModal {
    return this.own(
      CustomIPEModal.confirm(this.withCloseLabel(options), callback) as CustomIPEModal
    )
  }
  notify(...[type, options, callback]: Parameters<Statics['notify']>): CustomIPEModal {
    return this.own(
      CustomIPEModal.notify(type, this.withCloseLabel(options), callback) as CustomIPEModal
    )
  }
  close(...args: Parameters<Statics['close']>) {
    return CustomIPEModal.close(...args)
  }
  closeAll(...args: Parameters<Statics['closeAll']>) {
    return CustomIPEModal.closeAll(...args)
  }
}
