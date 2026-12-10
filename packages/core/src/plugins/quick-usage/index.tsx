import {
  Service,
  type InPageEdit,
  type QuickUsageBacklink,
  type QuickUsageEntry,
  type QuickUsageFile,
  type QuickUsageRevision,
  type QuickUsageTarget,
} from '@inpageedit/engine'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { Alert } from '../../ui/Alert'
import { FileCard, FileCardAction, FileGrid, FileThumb, formatFileSize } from '../../ui/FileCard'
import { showLightbox } from '../../ui/Lightbox'
import { FileLinks } from '../../ui/FileLinks'
import { IconCopy, IconExternalLink, IconUpload } from '../../ui/icons'
import { ProgressBar } from '../../ui/ProgressBar'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import './style.scss'

export type QuickUsageKind = 'templates' | 'images' | 'backlinks'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickUsageUI: QuickUsageUIService
  }
}

/**
 * Lists of the templates and files a page uses and of the pages linking to it, also tabs of the
 * quick edit window.
 */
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

  /** "Templates", "Images" and "Links here" tabs of a quick-edit window */
  private attachToQuickEdit(ctx: InPageEdit, view: QuickEditView) {
    if (view.session.page.isNew) return
    const dispose = ctx.effect(() => {
      let parsed: { revision: number; result: Promise<QuickUsageRevision> } | undefined
      const loadRevision = (revision: number) => {
        if (parsed?.revision !== revision) {
          const result = this.ctx.quickUsage.revisionUsage(revision).catch((error) => {
            // Only drop this request; a late failure must not clear a newer revision's cache.
            if (parsed?.result === result) parsed = undefined
            throw error
          })
          parsed = { revision, result }
        }
        return parsed.result
      }
      const add = (kind: QuickUsageKind, index: number) =>
        view.addTab({
          name: kind,
          label: () => this.$(`tab.${kind}`),
          index,
          // Lists saved usage; typing in the editor does not change it.
          render: (container) => {
            this.ctx.emit('analytics/event', { feature: 'quick-usage', subtype: `${kind}-used` })
            const title = view.session.page.title
            const revision = view.session.revision
            const load =
              kind !== 'backlinks' && revision?.isOld ? () => loadRevision(revision.id) : undefined
            return render(
              () => this.List({ kind, target: { title }, editor: view, loadRevision: load }),
              container
            )
          },
        })
      const addUsage = () => [add('templates', 30), add('images', 31)]
      let removeUsage = addUsage()
      const removeBacklinks = add('backlinks', 32)
      const key = () =>
        [view.session.page.title, view.session.revision?.id, view.session.revision?.isOld].join('|')
      let revisionKey = key()
      const offConflict = ctx.on('quick-edit-ui/conflict', (refreshing) => {
        if (refreshing !== view || revisionKey === key()) return
        revisionKey = key()
        parsed = undefined
        const tab = view.activeTab()
        // Previously mounted panels must not outlive the revision they describe.
        removeUsage.forEach((remove) => remove())
        removeUsage = addUsage()
        if (tab === 'templates' || tab === 'images') view.activateTab(tab)
      })
      return () => {
        offConflict()
        removeBacklinks()
        removeUsage.forEach((remove) => remove())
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

  /** Pages linking to or transcluding the page, redirects with the pages linking through them. */
  showBacklinks(target: QuickUsageTarget) {
    return this.show('backlinks', target)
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
  private List = (props: {
    kind: QuickUsageKind
    target: QuickUsageTarget
    /** The quick-edit window the list is in: uploads from it can insert into it */
    editor?: QuickEditView
    loadRevision?: () => Promise<QuickUsageRevision>
  }) => {
    const { kind, target, loadRevision } = props
    if (kind === 'images') {
      const load = loadRevision
        ? async () => this.ctx.quickUsage.filesByName((await loadRevision()).images)
        : () => this.ctx.quickUsage.files(target)
      return this.ImageGrid({ load, editor: props.editor })
    }
    if (kind === 'backlinks') return this.Backlinks({ target })
    type State =
      | { status: 'loading' }
      | { status: 'done'; entries: QuickUsageEntry[] }
      | { status: 'failed'; error: unknown }
    const [state, setState] = createSignal<State>({ status: 'loading' })
    const entries = loadRevision
      ? loadRevision().then((usage) => usage.templates)
      : this.ctx.quickUsage.templates(target)
    entries.then(
      (entries) => setState({ status: 'done', entries }),
      (error) => setState({ status: 'failed', error })
    )
    return (
      <section class="ipe-quick-usage__templates ipe-prose">
        <Show when={state().status === 'loading'}>
          <ProgressBar />
        </Show>
        <Show when={state().status === 'done' && (state() as { entries: QuickUsageEntry[] })}>
          {(done) => (
            <Show when={done().entries.length} fallback={<p>{this.$('empty')}</p>}>
              <ol>
                <For each={done().entries}>{(entry) => <li>{this.pageLink(entry)}</li>}</For>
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

  /** A page's link, then its quick edit link when quick edit is loaded */
  private pageLink(entry: QuickUsageEntry): JSX.Element {
    const title = this.ctx.wikiTitle.newTitle(entry.title)
    const quickEditUI = this.ctx.get('quickEditUI')
    return [
      <a href={title.getURL().toString()} target="_blank" rel="noopener noreferrer">
        {title.getPrefixedText()}
      </a>,
      quickEditUI && [' (', quickEditUI.createLink({ title: entry.title }, { label: '' }), ')'],
    ]
  }

  /**
   * The first pages linking to or transcluding the page, each redirect with the pages linking
   * through it. The full list, with its filters, is Special:WhatLinksHere.
   */
  private Backlinks = (props: { target: QuickUsageTarget }) => {
    const LIMIT = 50
    type State =
      | { status: 'loading' }
      | { status: 'done'; links: QuickUsageBacklink[]; more: boolean }
      | { status: 'failed'; error: unknown }
    const [state, setState] = createSignal<State>({ status: 'loading' })
    this.ctx.quickUsage.backlinks(props.target, LIMIT).then(
      ({ links, more }) => setState({ status: 'done', links, more }),
      (error) => setState({ status: 'failed', error })
    )
    const specialUrl = () =>
      props.target.title
        ? this.ctx.wikiTitle
            .newTitle(`Special:WhatLinksHere/${props.target.title}`)
            .getURL()
            .toString()
        : undefined
    return (
      <section class="ipe-quick-usage__backlinks ipe-prose">
        <Show when={state().status === 'loading'}>
          <ProgressBar />
        </Show>
        <Show
          when={
            state().status === 'done' && (state() as { links: QuickUsageBacklink[]; more: boolean })
          }
        >
          {(done) => (
            <>
              <Show when={done().links.length} fallback={<p>{this.$('empty')}</p>}>
                <ol>
                  <For each={done().links}>
                    {(link) => (
                      <li>
                        {this.pageLink(link)}
                        <Show when={link.transclusion}>
                          {' '}
                          <span class="ipe-quick-usage__tag">{this.$('transclusion')}</span>
                        </Show>
                        <Show when={link.redirect}>
                          {' '}
                          <span class="ipe-quick-usage__tag">{this.$('redirect')}</span>
                          <Show when={link.redirectLinks.length}>
                            <ul>
                              <For each={link.redirectLinks}>
                                {(entry) => <li>{this.pageLink(entry)}</li>}
                              </For>
                            </ul>
                          </Show>
                        </Show>
                      </li>
                    )}
                  </For>
                </ol>
              </Show>
              <Show when={specialUrl()}>
                {(url) => (
                  <p class="ipe-quick-usage__all">
                    <a href={url()} target="_blank" rel="noopener noreferrer">
                      <IconExternalLink />
                      {done().more
                        ? this.$('backlinksMore', { count: LIMIT })
                        : this.$('backlinksSpecial')}
                    </a>
                  </p>
                )}
              </Show>
            </>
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

  /** Thumbnails of the files a page uses: preview, file page, copy, upload or replace */
  private ImageGrid = (props: {
    load: () => Promise<QuickUsageFile[]>
    editor?: QuickEditView
  }) => {
    type State =
      | { status: 'loading' }
      | { status: 'done'; files: QuickUsageFile[] }
      | { status: 'failed'; error: unknown }
    const [state, setState] = createSignal<State>({ status: 'loading' })
    props.load().then(
      (files) => setState({ status: 'done', files }),
      (error) => setState({ status: 'failed', error })
    )
    const pageUrl = (file: QuickUsageFile) =>
      this.ctx.wikiTitle.newTitle(file.title).getURL().toString()
    const openPage = (file: QuickUsageFile) => window.open(pageUrl(file), '_blank', 'noopener')
    /**
     * A small window per file, without backdrop: drag it aside, put the caret in the editor, then
     * insert. Showing a file again raises its window; new windows cascade from the last one.
     */
    const viewers = new Map<string, CustomIPEModal>()
    const show = (file: QuickUsageFile) => {
      const open = viewers.get(file.title)
      if (open) return void open.bringToFront()
      const last = [...viewers.values()].at(-1)?.get$modal().getBoundingClientRect()
      const content = document.createElement('section')
      content.className = 'ipe-quick-usage__viewer'
      const dispose = render(() => <Viewer file={file} />, content)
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
      // A child of the quick-edit window: clicking the editor (which raises that window) must not
      // bury it. Listeners run in order, so this raise comes after the editor's own.
      const keepAbove = new AbortController()
      props.editor?.modal
        .get$window()
        .addEventListener('pointerdown', () => modal.bringToFront(), { signal: keepAbove.signal })
      modal.on(modal.Event.Destroy, () => {
        keepAbove.abort()
        viewers.delete(file.title)
        dispose()
      })
    }
    // The list goes with its quick-edit window or tab: so do its viewers
    onCleanup(() => [...viewers.values()].forEach((modal) => modal.close()))

    /** Pictures open full size in a lightbox; other files in quick preview or a new tab */
    const enlarge = (file: QuickUsageFile) => {
      if (!file.fileUrl) return
      if (file.mime?.startsWith('image/'))
        return void showLightbox(this.ctx, file.fileUrl, file.title)
      const quickPreviewUI = this.ctx.get('quickPreviewUI')
      if (quickPreviewUI) void quickPreviewUI.previewFile(file.fileUrl, file.title)
      else window.open(file.fileUrl, '_blank', 'noopener')
    }

    const Viewer = (p: { file: QuickUsageFile }) => (
      <>
        <button
          type="button"
          class="ipe-quick-usage__stage"
          title={this.$('enlarge')}
          aria-label={this.$('enlarge')}
          onClick={() => enlarge(p.file)}
        >
          <FileThumb name={p.file.filename} src={p.file.thumbUrl} alt={p.file.title} />
        </button>
        <FileDetails file={p.file} />
      </>
    )

    const insert = (text: string) => {
      const editor = props.editor!
      if (editor.modal.isDestroyed) return
      editor.insertText(text)
      this.ctx.modal.notify('success', {
        title: this.$('inserted'),
        content: text,
        closeAfter: 3000,
      })
    }
    /** Side panel of the preview: name, facts, insert and copy, then the lesser actions */
    const FileDetails = (p: { file: QuickUsageFile }) => (
      <>
        <strong class="ipe-quick-usage__name">{p.file.filename}</strong>
        <dl class="ipe-quick-usage__facts">
          <Show when={p.file.size !== undefined}>
            <dt>{this.$('info.size')}</dt>
            <dd>{formatFileSize(p.file.size)}</dd>
          </Show>
          <Show when={p.file.width && p.file.height}>
            <dt>{this.$('info.dimensions')}</dt>
            <dd>
              {p.file.width} × {p.file.height}
            </dd>
          </Show>
          <Show when={p.file.mime}>
            <dt>{this.$('info.type')}</dt>
            <dd>{p.file.mime}</dd>
          </Show>
        </dl>
        <FileLinks
          filename={p.file.filename}
          title={p.file.title}
          labels={{
            insert: this.$('insert'),
            copy: this.$('copyLabel'),
            filename: this.$('filename'),
          }}
          onCopy={(text) => void copy(text)}
          onInsert={props.editor ? insert : undefined}
        />
        <div class="ipe-quick-usage__more">
          <a href={pageUrl(p.file)} target="_blank" rel="noopener noreferrer">
            <IconExternalLink />
            {this.$('openFilePage')}
          </a>
          <Show when={this.ctx.get('quickUploadUI')}>
            <button type="button" onClick={() => upload(p.file)}>
              <IconUpload />
              {this.$('overwrite')}
            </button>
          </Show>
        </div>
      </>
    )
    const upload = (file: QuickUsageFile) =>
      void this.ctx.get('quickUploadUI')?.open({
        filename: file.filename,
        overwrite: !file.missing,
        editor: props.editor,
      })
    const copy = async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        this.ctx.modal.notify('success', {
          title: this.$('copied'),
          content: text,
          closeAfter: 3000,
        })
      } catch (error) {
        this.ctx.modal.notify('error', { title: this.$('copyFailed'), content: String(error) })
      }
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
                      onClick={() =>
                        file.missing
                          ? this.ctx.get('quickUploadUI')
                            ? upload(file)
                            : openPage(file)
                          : show(file)
                      }
                      actions={
                        <>
                          <FileCardAction
                            label={this.$('openFilePage')}
                            onClick={() => openPage(file)}
                          >
                            <IconExternalLink />
                          </FileCardAction>
                          <FileCardAction
                            label={this.$('copyLink')}
                            onClick={() => void copy(`[[${file.title}]]`)}
                          >
                            <IconCopy />
                          </FileCardAction>
                          <Show when={this.ctx.get('quickUploadUI')}>
                            <FileCardAction
                              label={file.missing ? this.$('upload') : this.$('overwrite')}
                              onClick={() => upload(file)}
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
}

export default QuickUsageUIService
