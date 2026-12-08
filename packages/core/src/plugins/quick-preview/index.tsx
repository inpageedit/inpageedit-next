import { fireWikipageContent } from '../../bootstrap/mw-hook'
import {
  Service,
  z,
  type InPageEdit,
  type MwApiParams,
  type PageParseData,
} from '@inpageedit/engine'
import type { IPEModalOptions } from '@inpageedit/modal'
import { For, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { MBox } from '../../ui/MBox'
import { ProgressBar } from '../../ui/ProgressBar'
import { onKeyCombo } from '../../utils/key-combo'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import './style.scss'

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

const Preferences = z.object({
  keyshortcut: z.string().default('ctrl-i'),
})

const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff', 'ico', 'webp', 'svg', 'avif']
const VIDEO_EXTS = ['mp4', 'webm', 'ogv', 'flv', 'avi', 'mov', 'wmv', 'mkv']
const AUDIO_EXTS = ['mp3', 'wav', 'ogg', 'oga', 'flac', 'aac', 'm4a', 'wma', 'opus']

/** Render a Solid tree into a detached element, disposed with the modal. */
function node(code: () => JSX.Element, modal: CustomIPEModal): HTMLElement {
  const el = document.createElement('div')
  el.style.display = 'contents'
  const dispose = render(code, el)
  modal.on(modal.Event.Destroy, () => void dispose())
  return el
}

export class QuickPreviewUIService extends Service {
  static inject = ['quickPreview', 'modal', 'wiki', 'preferences', 'i18n']

  readonly prefs
  private readonly contentTypes = new Map<string, Promise<string>>()
  private readonly objectUrls = new WeakMap<File, string>()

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
        fields: [{ key: 'keyshortcut', type: 'keyshortcut', label: '.prefs.keyshortcut' }],
      },
    })
    ctx.inject(['quickEditUI'], (ctx) => {
      ctx.on('quick-edit-ui/opened', (view) => this.attachToQuickEdit(ctx, view))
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
          className: 'in-page-edit ipe-quickPreview',
          sizeClass: 'large',
          center: false,
          ...options.modalOptions,
        })
        .init()
    }
    const target = modal
    target.show()
    target.setTitle(this.$('title.loading'))
    target.setContent(node(() => <ProgressBar />, target))
    target.bringToFront()
    this.ctx.emit('quick-preview-ui/show', { modal: target, text, title: options.title })

    this.ctx.quickPreview
      .parseWikitext(text, { title: options.title, params: options.params })
      .then((parse) => {
        if (target.isDestroyed) return
        let output!: HTMLDivElement
        target.setTitle(this.$('title.loaded', { title: parse.title }))
        target.setContent(
          node(
            () => (
              <section>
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
        if (target.isDestroyed) return
        target.setTitle(this.$('title.failed'))
        target.setContent(
          node(
            () => (
              <MBox type="error" title={this.$('failed')} closeable={false}>
                <pre>{error instanceof Error ? error.message : String(error)}</pre>
              </MBox>
            ),
            target
          )
        )
      })

    return target
  }

  /** Preview button and shortcut in the quick-edit window */
  private attachToQuickEdit(ctx: InPageEdit, view: QuickEditView) {
    const dispose = ctx.effect(() => {
      let previewModal: CustomIPEModal | undefined
      const preview = () => {
        let text = view.getText()
        if (view.session.target.section === 'new') {
          const heading = view.getSummary()
          if (heading) text = `==${heading}==\n${text}`
        }
        previewModal = this.previewWikitext(text, {
          title: view.session.page.title,
          modal: previewModal,
          modalOptions: { backdrop: false, draggable: true },
        })
      }
      const holder = document.createElement('span')
      holder.style.display = 'contents'
      holder.className = 'ipe-quickPreview__quickEditButton'
      holder.dataset.ipeQuickPreview = ''
      const unrender = render(
        () => (
          <button type="button" class="ipe-modal-btn" onClick={preview}>
            {this.$('preview')}
          </button>
        ),
        holder
      )
      view.slots.actions.prepend(holder)
      const offKey = onKeyCombo(view.modal.get$window(), this.prefs.get('keyshortcut'), preview)
      return () => {
        offKey()
        unrender()
        holder.remove()
        previewModal?.destroy()
      }
    })
    view.modal.on(view.modal.Event.Close, () => void dispose())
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

  private objectUrl(file: File) {
    let url = this.objectUrls.get(file)
    if (!url) {
      url = URL.createObjectURL(file)
      this.objectUrls.set(file, url)
    }
    return url
  }

  /** An `<img>`, `<video>`, `<audio>` or `<embed>` showing the file, or null if it cannot be shown. */
  async getPreviewElement(fileOrUrl: File | string, alt?: string): Promise<HTMLElement | null> {
    const type = await this.getPreviewType(fileOrUrl)
    const url = fileOrUrl instanceof File ? this.objectUrl(fileOrUrl) : fileOrUrl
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
    el.src = url
    return el
  }

  /** Show a file (or URL) in a window. Resolves to undefined when it cannot be previewed. */
  async previewFile(fileOrUrl: File | string, alt?: string): Promise<CustomIPEModal | undefined> {
    const preview = await this.getPreviewElement(fileOrUrl, alt)
    if (!preview) return
    const content = document.createElement('section')
    content.className = 'ipe-quickPreview__content'
    content.append(preview)
    return this.ctx.modal.dialog({
      className: 'in-page-edit ipe-quickPreview',
      sizeClass: 'mediumToLarge',
      center: true,
      title: alt ?? (fileOrUrl instanceof File ? fileOrUrl.name : fileOrUrl),
      content,
    })
  }
}

function PreviewCategories(props: {
  ctx: InPageEdit
  categories?: { category: string; hidden?: boolean }[]
}) {
  const visible = () => (props.categories ?? []).filter((c) => !c.hidden)
  return (
    <Show when={visible().length}>
      <div class="catlinks ipe-quickPreview__categories">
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
