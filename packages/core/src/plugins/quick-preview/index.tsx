import { fireWikipageContent } from '../../bootstrap/mw-hook'
import {
  Service,
  Schema,
  type InPageEdit,
  type MwApiParams,
  type PageParseData,
} from '@inpageedit/engine'
import type { IPEModalOptions } from '@inpageedit/modal'
import { createSignal, flush, For, Show } from 'solid-js'
import { render } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { Alert } from '../../ui/Alert'
import { modalNode } from '../../ui/modal-content'
import { ProgressBar } from '../../ui/ProgressBar'
import { onKeyCombo } from '../../utils/key-combo'
import { withLocales } from '../../utils/locales'
import { handlePreviewLinkClick } from './links'
import en from './locales/en.json'
import './style.scss'

/** Unique ids for the buttons added to quick-edit windows */
let buttonSerial = 0

export interface QuickPreviewOpenOptions {
  /** Page the text is parsed as. Default "API". */
  title?: string
  /** Extra `action=parse` parameters */
  params?: MwApiParams
  /** Show the result in this window (e.g. the previous preview) instead of a new one */
  modal?: CustomIPEModal
  /** Options for a newly created window */
  modalOptions?: Partial<IPEModalOptions>
}

export type FilePreviewType =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'html'
  | 'markdown'
  | 'text'
  | 'unknown'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickPreviewUI: QuickPreviewUIService
  }
  interface Events {
    /** The preview window is shown and the text is being parsed */
    'quick-preview-ui/show'(payload: { modal: CustomIPEModal; text: string; title?: string }): void
    /** The parsed HTML is in the window; `output` is its `.mw-parser-output` element */
    'quick-preview-ui/loaded'(payload: {
      modal: CustomIPEModal
      text: string
      title?: string
      parse: PageParseData
      output: HTMLElement
    }): void
  }
}

const Preferences = Schema.object({
  keyshortcut: Schema.string().default('mod-i'),
  linkBehavior: Schema.union(['block', 'new-tab']).default('block'),
  reparseOnOpen: Schema.boolean().default(false),
})

const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff', 'ico', 'webp', 'svg', 'avif']
const VIDEO_EXTS = ['mp4', 'webm', 'ogv', 'flv', 'avi', 'mov', 'wmv', 'mkv']
const AUDIO_EXTS = ['mp3', 'wav', 'ogg', 'oga', 'flac', 'aac', 'm4a', 'wma', 'opus']

export class QuickPreviewUIService extends Service {
  static inject = ['quickPreview', 'modal', 'wiki', 'preferences', 'i18n']

  readonly prefs
  private readonly contentTypes = new Map<string, Promise<string>>()
  /** The latest request of each window; a reused window shows only its latest response */
  private readonly requests = new WeakMap<CustomIPEModal, object>()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickPreviewUI', true)
    ctx.i18n.define(
      'quickPreviewUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('quickPreviewUI', {
      schema: Preferences,
      form: {
        category: 'editor',
        index: 2,
        title: '.prefs.title',
        fields: [
          { key: 'keyshortcut', type: 'keyshortcut', label: '.prefs.keyshortcut' },
          {
            key: 'reparseOnOpen',
            type: 'boolean',
            label: '.prefs.reparseOnOpen.label',
            help: '.prefs.reparseOnOpen.help',
          },
          {
            key: 'linkBehavior',
            type: 'select',
            label: '.prefs.linkBehavior.label',
            optionLabels: {
              block: '.prefs.linkBehavior.block',
              'new-tab': '.prefs.linkBehavior.newTab',
            },
          },
        ],
      },
    })
    ctx.inject(['quickEditUI'], (ctx) => {
      ctx.on('quick-edit-ui/opened', (view) => this.attachToQuickEdit(ctx, view))
    })
  }

  private readonly bindPreviewLinks = (root: HTMLElement) => {
    root.addEventListener('click', (event) => {
      handlePreviewLinkClick(event, this.prefs.get('linkBehavior'))
    })
  }

  private $(key: string, params?: Record<string, unknown>) {
    return this.ctx.$(`quickPreviewUI.${key}`, params)
  }

  /**
   * Parse `text` and show the result in a window. Returns the window at once; it fills in
   * when parsing is done.
   */
  previewWikitext(text: string, options: QuickPreviewOpenOptions = {}): CustomIPEModal {
    let modal = options.modal
    if (!modal || modal.isDestroyed) {
      modal = this.ctx.modal
        .createObject({
          className: 'ipe-quick-preview',
          sizeClass: 'large',
          center: false,
          narrowFullscreen: true,
          ...options.modalOptions,
        })
        .init()
    }
    const target = modal
    const request = {}
    this.requests.set(target, request)
    const isStale = () => target.isDestroyed || this.requests.get(target) !== request
    target.show()
    target.setTitle(this.$('title.loading'))
    target.setContent(modalNode(() => <ProgressBar />, target))
    target.bringToFront()
    this.ctx.emit('quick-preview-ui/show', { modal: target, text, title: options.title })

    this.ctx.quickPreview
      .parseWikitext(text, { title: options.title, params: options.params })
      .then((parse) => {
        if (isStale()) return
        let output!: HTMLDivElement
        target.setTitle(this.$('title.loaded', { title: parse.title }))
        target.setContent(
          modalNode(
            () => (
              <section ref={this.bindPreviewLinks}>
                <div ref={(el) => (output = el)} class="mw-parser-output" innerHTML={parse.text} />
                <PreviewCategories ctx={this.ctx} categories={parse.categories} />
              </section>
            ),
            target
          )
        )
        fireWikipageContent(output)
        this.ctx.emit('quick-preview-ui/loaded', {
          modal: target,
          text,
          title: options.title,
          parse,
          output,
        })
      })
      .catch((error) => {
        if (isStale()) return
        target.setTitle(this.$('title.failed'))
        target.setContent(
          modalNode(
            () => (
              <Alert type="error" title={this.$('failed')}>
                <pre>{error instanceof Error ? error.message : String(error)}</pre>
              </Alert>
            ),
            target
          )
        )
      })

    return target
  }

  /** Preview button and shortcut in the quick-edit window */
  /** "Preview" tab of a quick-edit window, plus its button and shortcut */
  private attachToQuickEdit(ctx: InPageEdit, view: QuickEditView) {
    const dispose = ctx.effect(() => {
      const textOf = () => {
        let text = view.getText()
        if (view.session.target.section === 'new') {
          const heading = view.getSummary()
          if (heading) text = `==${heading}==\n${text}`
        }
        return text
      }
      const title = view.session.page.title
      type State =
        | { status: 'loading' }
        | { status: 'done'; parse: PageParseData }
        | { status: 'failed'; error: unknown }
      let setState!: (state: State) => void
      let output: HTMLDivElement | undefined
      /** Text of the preview shown or loading, used when preview reuse is enabled */
      let shown: string | undefined
      let request = {}

      const removeTab = view.addTab({
        name: 'preview',
        label: () => this.$('preview'),
        index: 10,
        render: (container) =>
          render(() => {
            const [state, set] = createSignal<State>({ status: 'loading' })
            setState = set
            return (
              <section class="ipe-quick-preview__tab" ref={this.bindPreviewLinks}>
                <Show when={state().status === 'loading'}>
                  <ProgressBar />
                </Show>
                <Show when={state().status === 'done' && (state() as { parse: PageParseData })}>
                  {(done) => (
                    <>
                      <div
                        ref={(el) => (output = el)}
                        class="mw-parser-output"
                        innerHTML={done().parse.text}
                      />
                      <PreviewCategories ctx={this.ctx} categories={done().parse.categories} />
                    </>
                  )}
                </Show>
                <Show when={state().status === 'failed' && (state() as { error: unknown })}>
                  {(failed) => (
                    <Alert type="error" title={this.$('failed')}>
                      <pre>
                        {failed().error instanceof Error
                          ? (failed().error as Error).message
                          : String(failed().error)}
                      </pre>
                    </Alert>
                  )}
                </Show>
              </section>
            )
          }, container),
        onActivate: () => {
          const text = textOf()
          if (text === shown && !this.prefs.get('reparseOnOpen')) return
          shown = text
          const current = (request = {})
          setState({ status: 'loading' })
          this.ctx.emit('quick-preview-ui/show', { modal: view.modal, text, title })
          this.ctx.quickPreview
            .parseWikitext(text, { title })
            .then((parse) => {
              if (current !== request) return
              setState({ status: 'done', parse })
              flush()
              if (!output) return
              fireWikipageContent(output)
              this.ctx.emit('quick-preview-ui/loaded', {
                modal: view.modal,
                text,
                title,
                parse,
                output,
              })
            })
            .catch((error) => {
              if (current !== request) return
              // Failed text may parse next time (network): let the tab try again
              shown = undefined
              setState({ status: 'failed', error })
            })
        },
      })
      const preview = () => {
        // Clicking the footer button on the preview itself explicitly requests a refresh.
        if (view.activeTab() === 'preview') shown = undefined
        view.activateTab('preview')
      }
      const buttonId = `ipe-quick-preview__quick-edit-button-${++buttonSerial}`
      view.modal.addButton(
        {
          id: buttonId,
          side: 'left',
          className: 'ipe-quick-preview__quick-edit-button',
          label: this.$('preview'),
          method: preview,
        },
        1
      )
      // The shortcut toggles: pressed on its own tab it returns to the editor
      const offKey = onKeyCombo(view.modal.get$window(), this.prefs.get('keyshortcut'), () =>
        view.activeTab() === 'preview' ? view.activateTab('edit') : preview()
      )
      return () => {
        offKey()
        view.modal.removeButton(buttonId)
        removeTab()
      }
    })
    view.modal.on(view.modal.Event.Destroy, () => void dispose())
  }

  private fetchContentType(url: string) {
    const cached = this.contentTypes.get(url)
    if (cached) return cached
    const promise = fetch(url, { method: 'HEAD' })
      .then((res) => res.headers.get('content-type') || '')
      .catch(() => {
        this.contentTypes.delete(url)
        return ''
      })
    this.contentTypes.set(url, promise)
    return promise
  }

  /** Guess how a file can be previewed, from its MIME type (a HEAD request for URLs) or extension. */
  async getPreviewType(fileOrUrl: File | string): Promise<FilePreviewType> {
    if (!fileOrUrl) return 'unknown'
    let contentType = ''
    let ext: string
    if (fileOrUrl instanceof File) {
      contentType = fileOrUrl.type
      ext = fileOrUrl.name.split('.').pop()?.toLowerCase() || ''
    } else {
      const url = new URL(fileOrUrl, location.origin)
      if (['data:', 'blob:'].includes(url.protocol) || url.protocol.startsWith('http')) {
        contentType = await this.fetchContentType(url.href)
      }
      ext = url.pathname.split('.').pop()?.toLowerCase() || ''
    }
    // Windows reports PDFs as image/pdf
    if (contentType.startsWith('image/') && !contentType.includes('pdf')) return 'image'
    if (contentType.startsWith('video/')) return 'video'
    if (contentType.startsWith('audio/')) return 'audio'
    if (contentType.startsWith('text/html')) return 'html'
    if (ext === 'md') return 'markdown'
    if (contentType.startsWith('text/')) return 'text'
    if (IMAGE_EXTS.includes(ext)) return 'image'
    if (VIDEO_EXTS.includes(ext)) return 'video'
    if (AUDIO_EXTS.includes(ext)) return 'audio'
    if (['html', 'htm'].includes(ext)) return 'html'
    if (['json', 'yml', 'yaml', 'toml', 'py'].includes(ext)) return 'text'
    if (ext === 'pdf') return 'pdf'
    return 'unknown'
  }

  /**
   * An `<img>`, `<video>`, `<audio>` or `<embed>` showing the file, or null if it cannot be shown.
   * For a `File` its `src` is a new object URL: revoke it when the element is no longer used.
   */
  async getPreviewElement(fileOrUrl: File | string, alt?: string): Promise<HTMLElement | null> {
    const type = await this.getPreviewType(fileOrUrl)
    const label = alt ?? (fileOrUrl instanceof File ? fileOrUrl.name : fileOrUrl)
    let el: HTMLImageElement | HTMLMediaElement | HTMLEmbedElement
    switch (type) {
      case 'image':
        el = Object.assign(document.createElement('img'), { alt: label })
        break
      case 'video':
      case 'audio':
        el = Object.assign(document.createElement(type), { controls: true })
        el.setAttribute('aria-label', label)
        break
      case 'pdf':
        el = Object.assign(document.createElement('embed'), { type: 'application/pdf' })
        el.setAttribute('aria-label', label)
        break
      default:
        return null
    }
    el.src = fileOrUrl instanceof File ? URL.createObjectURL(fileOrUrl) : fileOrUrl
    return el
  }

  /** Show a file (or URL) in a window. Resolves to undefined when it cannot be previewed. */
  async previewFile(fileOrUrl: File | string, alt?: string): Promise<CustomIPEModal | undefined> {
    const preview = await this.getPreviewElement(fileOrUrl, alt)
    if (!preview) return
    const content = document.createElement('section')
    content.className = 'ipe-quick-preview__content'
    content.append(preview)
    const modal = this.ctx.modal.show({
      className: 'ipe-quick-preview',
      sizeClass: 'mediumToLarge',
      center: true,
      title: alt ?? (fileOrUrl instanceof File ? fileOrUrl.name : fileOrUrl),
      content,
    })
    if (fileOrUrl instanceof File) {
      const url = preview.getAttribute('src')!
      modal.on(modal.Event.Destroy, () => URL.revokeObjectURL(url))
    }
    return modal
  }
}

function PreviewCategories(props: {
  ctx: InPageEdit
  categories?: { category: string; hidden?: boolean }[]
}) {
  const visible = () => (props.categories ?? []).filter((c) => !c.hidden)
  return (
    <Show when={visible().length}>
      <div class="catlinks ipe-quick-preview__categories">
        {props.ctx.$('quickPreviewUI.categories')}:{' '}
        <ul>
          <For each={visible()}>
            {(c) => (
              <li>
                <a href={props.ctx.wiki.getUrl(`Category:${c.category}`)} target="_blank">
                  {c.category.replace(/_/g, ' ')}
                </a>
              </li>
            )}
          </For>
        </ul>
      </div>
    </Show>
  )
}

export default QuickPreviewUIService
