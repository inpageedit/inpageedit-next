import {
  Service,
  type InPageEdit,
  type QuickUsageEntry,
  type QuickUsageFile,
  type QuickUsageTarget,
} from '@inpageedit/engine'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { Alert } from '../../ui/Alert'
import { FileCard, FileCardAction, FileGrid, formatFileSize } from '../../ui/FileCard'
import { FileDetail } from '../../ui/FileDetail'
import { openFile } from '../../ui/Lightbox'
import { FileLinks } from '../../ui/FileLinks'
import { IconCopy, IconExternalLink, IconUpload } from '../../ui/icons'
import { ProgressBar } from '../../ui/ProgressBar'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import './style.scss'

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

  /** "Templates" tab and "Images used" sidebar panel of a quick-edit window */
  private attachToQuickEdit(ctx: InPageEdit, view: QuickEditView) {
    if (view.session.page.isNew) return
    // Both list the saved page, so they load once: editing the text does not change them
    const target = { title: view.session.page.title }
    const dispose = ctx.effect(() => {
      const removeTab = view.addTab({
        name: 'templates',
        label: () => this.$('tab.templates'),
        index: 30,
        render: (container) => {
          this.ctx.emit('analytics/event', { feature: 'quick-usage', subtype: 'templates-used' })
          return render(() => this.List({ kind: 'templates', target }), container)
        },
      })
      const removePanel = view.addSidebarPanel({
        name: 'images',
        label: () => this.$('images'),
        index: 10,
        render: (container) => {
          this.ctx.emit('analytics/event', { feature: 'quick-usage', subtype: 'images-used' })
          return render(() => <this.ImagePanel target={target} editor={view} />, container)
        },
      })
      return () => {
        removeTab()
        removePanel()
      }
    })
    view.modal.on(view.modal.Event.Destroy, () => void dispose())
  }

  private $(key: string, params?: Record<string, unknown>) {
    return this.ctx.$(`quickUsageUI.${key}`, params)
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
      sizeClass: kind === 'images' ? 'smallToMedium' : 'dialog',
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
    if (kind === 'images') return <this.ImageGrid target={target} />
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
      <section class="ipe-quick-usage__templates">
        <Show when={state().status === 'loading'}>
          <ProgressBar />
        </Show>
        <Show when={state().status === 'done' && (state() as { entries: QuickUsageEntry[] })}>
          {(done) => (
            <Show when={done().entries.length} fallback={<p>{this.$('empty')}</p>}>
              <ol>
                <For each={done().entries}>{(entry) => this.templateItem(entry)}</For>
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

  /**
   * Thumbnails of the files a page uses, with hover actions (file page, copy, upload or replace).
   * A click opens the file: by default a small viewer window per file.
   */
  private ImageGrid = (props: {
    target: QuickUsageTarget
    onOpen?: (file: QuickUsageFile) => void
  }) => {
    type State =
      | { status: 'loading' }
      | { status: 'done'; files: QuickUsageFile[] }
      | { status: 'failed'; error: unknown }
    const [state, setState] = createSignal<State>({ status: 'loading' })
    this.ctx.quickUsage.files(props.target).then(
      (files) => setState({ status: 'done', files }),
      (error) => setState({ status: 'failed', error })
    )
    /**
     * A small window per file, without backdrop. Showing a file again raises its window; new
     * windows cascade from the last one.
     */
    const viewers = new Map<string, CustomIPEModal>()
    const showViewer = (file: QuickUsageFile) => {
      const open = viewers.get(file.title)
      if (open) return void open.bringToFront()
      const last = [...viewers.values()].at(-1)?.get$modal().getBoundingClientRect()
      const content = document.createElement('section')
      const dispose = render(() => <this.Detail file={file} />, content)
      const modal = this.ctx.modal.show({
        title: file.title,
        className: 'ipe-quick-usage-viewer',
        sizeClass: 'dialog',
        draggable: true,
        backdrop: false,
        content,
      })
      // show() has placed it top-centre by now
      if (last) {
        const el = modal.get$modal()
        el.style.left = `${last.left + window.scrollX + 28}px`
        el.style.top = `${last.top + window.scrollY + 28}px`
      }
      viewers.set(file.title, modal)
      modal.on(modal.Event.Destroy, () => {
        viewers.delete(file.title)
        dispose()
      })
    }
    // The viewers go with the list
    onCleanup(() => [...viewers.values()].forEach((modal) => modal.close()))
    const open = (file: QuickUsageFile) => {
      if (file.missing)
        return this.ctx.get('quickUploadUI') ? this.upload(file) : this.openPage(file)
      ;(props.onOpen ?? showViewer)(file)
    }

    return (
      <section class="ipe-quick-usage__images">
        <Show when={state().status === 'loading'}>
          <ProgressBar />
        </Show>
        <Show when={state().status === 'done' && (state() as { files: QuickUsageFile[] })}>
          {(done) => (
            <Show when={done().files.length} fallback={<p>{this.$('empty')}</p>}>
              <FileGrid>
                <For each={done().files}>
                  {(file) => (
                    <FileCard
                      name={file.filename}
                      title={file.title}
                      thumb={file.thumbUrl}
                      badge={
                        file.missing ? { label: this.$('missing'), tone: 'danger' } : undefined
                      }
                      onClick={() => open(file)}
                      actions={
                        <>
                          <FileCardAction
                            label={this.$('openFilePage')}
                            onClick={() => this.openPage(file)}
                          >
                            <IconExternalLink />
                          </FileCardAction>
                          <FileCardAction
                            label={this.$('copyLink')}
                            onClick={() => void this.copy(`[[${file.title}]]`)}
                          >
                            <IconCopy />
                          </FileCardAction>
                          <Show when={this.ctx.get('quickUploadUI')}>
                            <FileCardAction
                              label={file.missing ? this.$('upload') : this.$('overwrite')}
                              onClick={() => this.upload(file)}
                            >
                              <IconUpload />
                            </FileCardAction>
                          </Show>
                        </>
                      }
                    />
                  )}
                </For>
              </FileGrid>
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

  /** Sidebar panel of a quick-edit window: the grid, and in its place the file clicked */
  private ImagePanel = (props: { target: QuickUsageTarget; editor: QuickEditView }) => {
    const [selected, setSelected] = createSignal<QuickUsageFile>()
    return (
      <>
        <div hidden={!!selected()}>
          <this.ImageGrid target={props.target} onOpen={setSelected} />
        </div>
        <Show when={selected()} keyed>
          {(file: QuickUsageFile) => (
            <this.Detail
              file={file}
              editor={props.editor}
              back={{ label: this.$('back'), onClick: () => setSelected(undefined) }}
            />
          )}
        </Show>
      </>
    )
  }

  /** One file: picture, facts, insert (with an editor) and copy, file page, replace */
  private Detail = (props: {
    file: QuickUsageFile
    editor?: QuickEditView
    back?: { label: string; onClick: () => void }
  }) => {
    const file = props.file
    const facts = [
      file.size !== undefined && { label: this.$('info.size'), value: formatFileSize(file.size) },
      file.width &&
        file.height && {
          label: this.$('info.dimensions'),
          value: `${file.width} × ${file.height}`,
        },
      file.mime && { label: this.$('info.type'), value: file.mime },
    ].filter((fact) => !!fact)
    return (
      <FileDetail
        name={file.filename}
        thumb={file.thumbUrl}
        alt={file.title}
        facts={facts}
        enlargeLabel={this.$('enlarge')}
        onEnlarge={
          file.fileUrl
            ? () => openFile(this.ctx, { url: file.fileUrl!, mime: file.mime, title: file.title })
            : undefined
        }
        back={props.back}
        more={
          <>
            <a href={this.pageUrl(file)} target="_blank" rel="noopener noreferrer">
              <IconExternalLink />
              {this.$('openFilePage')}
            </a>
            <Show when={this.ctx.get('quickUploadUI')}>
              <button type="button" onClick={() => this.upload(file, props.editor)}>
                <IconUpload />
                {this.$('overwrite')}
              </button>
            </Show>
          </>
        }
      >
        <FileLinks
          filename={file.filename}
          labels={{
            insert: this.$('insert'),
            copy: this.$('copyLabel'),
            filename: this.$('filename'),
          }}
          onCopy={(text) => void this.copy(text)}
          onInsert={props.editor ? (text) => props.editor!.insertText(text) : undefined}
        />
      </FileDetail>
    )
  }

  private pageUrl(file: QuickUsageFile) {
    return this.ctx.wikiTitle.newTitle(file.title).getURL().toString()
  }

  private openPage(file: QuickUsageFile) {
    window.open(this.pageUrl(file), '_blank', 'noopener')
  }

  private upload(file: QuickUsageFile, editor?: QuickEditView) {
    void this.ctx.get('quickUploadUI')?.open({
      filename: file.filename,
      overwrite: !file.missing,
      editor,
    })
  }

  private async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      this.ctx.modal.notify('success', { title: this.$('copied'), content: text, closeAfter: 3000 })
    } catch (error) {
      this.ctx.modal.notify('error', { title: this.$('copyFailed'), content: String(error) })
    }
  }
}

export default QuickUsageUIService
