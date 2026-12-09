import {
  Service,
  type InPageEdit,
  type QuickUsageEntry,
  type QuickUsageTarget,
} from '@inpageedit/engine'
import { createSignal, For, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { Alert } from '../../ui/Alert'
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
      ctx.on('quick-edit-ui/opened', (view) => this.attachToQuickEdit(ctx, view))
    })
  }

  /** "Templates" and "Images" tabs of a quick-edit window */
  private attachToQuickEdit(ctx: InPageEdit, view: QuickEditView) {
    if (view.session.page.isNew) return
    const dispose = ctx.effect(() => {
      const title = view.session.page.title
      const removers = (['templates', 'images'] as const).map((kind, i) =>
        view.addTab({
          name: kind,
          label: () => this.$(`tab.${kind}`),
          index: 30 + i * 10,
          // Lists the saved page, so it loads once: editing the text does not change it
          render: (container) => {
            this.ctx.emit('analytics/event', { feature: 'quick-usage', subtype: `${kind}-used` })
            return render(() => this.List({ kind, target: { title } }), container)
          },
        })
      )
      return () => removers.forEach((remove) => remove())
    })
    view.modal.on(view.modal.Event.Destroy, () => void dispose())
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
    const modal = this.ctx.modal.show({
      title: target.title ? `${this.$(kind)}: ${target.title}` : this.$(kind),
      className: `ipe-quick-usage ipe-quick-usage--${kind}`,
      sizeClass: 'dialog',
      draggable: true,
      backdrop: false,
    })
    const el = document.createElement('section')
    const dispose = render(() => this.List({ kind, target }), el)
    modal.on(modal.Event.Destroy, () => void dispose())
    modal.setContent(el)
    return modal
  }

  /** The list of templates or files, loaded when it is created */
  private List = (props: { kind: QuickUsageKind; target: QuickUsageTarget }) => {
    const { kind, target } = props
    type State =
      | { status: 'loading' }
      | { status: 'done'; entries: QuickUsageEntry[] }
      | { status: 'failed'; error: unknown }
    const [state, setState] = createSignal<State>({ status: 'loading' })
    this.ctx.quickUsage[kind](target).then(
      (entries) => setState({ status: 'done', entries }),
      (error) => setState({ status: 'failed', error })
    )
    return (
      <section
        class={kind === 'templates' ? 'ipe-quick-usage__templates' : 'ipe-quick-usage__images'}
      >
        <Show when={state().status === 'loading'}>
          <ProgressBar />
        </Show>
        <Show when={state().status === 'done' && (state() as { entries: QuickUsageEntry[] })}>
          {(done) => (
            <Show when={done().entries.length} fallback={<p>{this.$('empty')}</p>}>
              <ol>
                <For each={done().entries}>
                  {(entry) =>
                    kind === 'templates' ? this.templateItem(entry) : this.imageItem(entry)
                  }
                </For>
              </ol>
            </Show>
          )}
        </Show>
        <Show when={state().status === 'failed' && (state() as { error: unknown })}>
          {(failed) => (
            <Alert type="error">
              {failed().error instanceof Error
                ? (failed().error as Error).message
                : String(failed().error)}
            </Alert>
          )}
        </Show>
      </section>
    )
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
