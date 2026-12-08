import {
  Service,
  type InPageEdit,
  type QuickUsageEntry,
  type QuickUsageTarget,
} from '@inpageedit/engine'
import { createSignal, For, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import { ProgressBar } from '../../ui/ProgressBar'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

export type QuickUsageKind = 'templates' | 'images'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickUsageUI: QuickUsageUIService
  }
}

/** Lists of the templates and files a page uses, also linked from the quick edit window. */
export class QuickUsageUIService extends Service {
  static inject = ['quickUsage', 'modal', 'wiki', 'wikiTitle', 'i18n']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickUsageUI', true)
    ctx.i18n.define(
      'quickUsageUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    ctx.inject(['quickEditUI'], (ctx) => {
      ctx.on('quick-edit-ui/opened', (view) => {
        if (view.session.page.isNew) return
        const title = view.session.page.title
        const opened: CustomIPEModal[] = []
        const quickUploadUI = this.ctx.get('quickUploadUI')
        const link = (kind: QuickUsageKind) => (
          <a
            href={`#ipe://quick-usage/${kind}?title=${encodeURIComponent(title)}`}
            onClick={(e) => {
              e.preventDefault()
              opened.push(this.show(kind, { title }))
            }}
          >
            {this.$(kind)}
          </a>
        )
        const unmount = ctx.mount(view.slots.afterEditor, () => (
          <div
            class="ipe-quick-edit__usages"
            style={{ display: 'flex', gap: '1em', 'flex-wrap': 'wrap' }}
          >
            {link('templates')}
            {link('images')}
            {quickUploadUI && (
              <a
                href="#ipe://quick-upload/"
                onClick={(e) => {
                  e.preventDefault()
                  void quickUploadUI.open()
                }}
              >
                {this.$('quickUpload')}
              </a>
            )}
          </div>
        ))
        view.modal.on(view.modal.Event.Destroy, () => {
          unmount()
          opened.forEach((modal) => modal.destroy())
        })
      })
    })
  }

  private $(key: string) {
    return this.ctx.$(`quickUsageUI.${key}`)
  }

  /** Templates the page transcludes, each with a quick edit link when quick edit is loaded. */
  showTemplates(target: QuickUsageTarget) {
    return this.show('templates', target)
  }

  /** Files the page uses, each with a preview link when quick preview is loaded. */
  showImages(target: QuickUsageTarget) {
    return this.show('images', target)
  }

  /** Open a non-blocking, draggable window listing what the page uses. */
  show(kind: QuickUsageKind, target: QuickUsageTarget): CustomIPEModal {
    this.ctx.emit('analytics/event', { feature: 'quick-usage', subtype: `${kind}-used` })
    const [entries, setEntries] = createSignal<QuickUsageEntry[] | undefined>()
    const modal = this.ctx.modal.show({
      title: this.$(kind),
      className: `ipe-quick-usage ipe-quick-usage--${kind}`,
      sizeClass: 'dialog',
      draggable: true,
      backdrop: false,
    })
    const el = document.createElement('section')
    el.className = kind === 'templates' ? 'ipe-quick-usage__templates' : 'ipe-quick-usage__images'
    const dispose = render(
      () => (
        <Show when={entries()} fallback={<ProgressBar />}>
          {(list) => (
            <Show when={list().length} fallback={<p>{this.$('empty')}</p>}>
              <ol>
                <For each={list()}>
                  {(entry) =>
                    kind === 'templates' ? this.templateItem(entry) : this.imageItem(entry)
                  }
                </For>
              </ol>
            </Show>
          )}
        </Show>
      ),
      el
    )
    modal.on(modal.Event.Destroy, () => void dispose())
    modal.setContent(el)

    this.ctx.quickUsage[kind](target).then(setEntries, (error) => {
      modal.close()
      this.ctx.modal.notify('error', {
        content: error instanceof Error ? error.message : String(error),
      })
    })
    return modal
  }

  private templateItem(entry: QuickUsageEntry): JSX.Element {
    const title = this.ctx.wikiTitle.newTitle(entry.title)
    const quickEditUI = this.ctx.get('quickEditUI')
    return (
      <li>
        <a href={title.getURL().toString()} target="_blank" rel="noopener noreferrer">
          {title.getPrefixedText()}
        </a>
        {quickEditUI && [' (', quickEditUI.createLink({ title: entry.title }, { label: '' }), ')']}
      </li>
    )
  }

  private imageItem(entry: QuickUsageEntry): JSX.Element {
    const title = this.ctx.wikiTitle.newTitle(entry.title)
    const quickPreviewUI = this.ctx.get('quickPreviewUI')
    // Special:Redirect resolves files from shared repositories too
    const src = this.ctx.wiki.getUrl(`Special:Redirect/file/${title.getMainDBKey()}`)
    return (
      <li>
        <a href={title.getURL().toString()} target="_blank" rel="noopener noreferrer">
          {title.getPrefixedText()}
        </a>
        {quickPreviewUI && [
          ' (',
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault()
              void quickPreviewUI.previewFile(src, title.getPrefixedText())
            }}
          >
            {this.$('preview')}
          </a>,
          ')',
        ]}
      </li>
    )
  }
}

export default QuickUsageUIService
