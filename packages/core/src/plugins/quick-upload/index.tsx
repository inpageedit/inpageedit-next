import {
  classifyUploadError,
  isExtensionAllowed,
  QuickUploadAbortError,
  Service,
  type InPageEdit,
  type LicenseOption,
  type QuickUploadRequest,
  type QuickUploadTarget,
} from '@inpageedit/engine'
import {
  createSignal,
  createUniqueId,
  flush,
  For,
  Show,
  type Accessor,
  type Setter,
} from 'solid-js'
import type { CustomIPEModal } from '../../services/modal'
import { ProgressBar } from '../../ui/ProgressBar'
import { CheckBox } from '../../ui/form'
import { IconUpload, IconUploadFilled } from '../../ui/icons'
import { createSlots, modalNode } from '../../ui/modal-content'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import './style.scss'

export type QuickUploadItemStatus =
  | 'queued'
  | 'uploading'
  | 'success'
  | 'warning'
  | 'error'
  | 'paused'

interface ItemState {
  filename: string
  description: string
  license: string
  status: QuickUploadItemStatus
  message?: string
  /** `false` for failures that will fail again (e.g. file too large) */
  retryable: boolean
  fileUrl?: string
  pageUrl?: string
  /** Stashed upload from a warning; retrying sends it instead of the file */
  filekey?: string
}

/** One file in the upload queue. */
export interface QuickUploadItem {
  readonly id: string
  readonly file: File
  state: Accessor<ItemState>
  update(patch: Partial<ItemState>): void
}

/** Stable, always-empty containers for other plugins to fill. Never re-rendered. */
export interface QuickUploadSlots {
  /** Top of the window */
  notices: HTMLElement
  /** Below the fields of the selected file */
  fileFields: HTMLElement
  /** End of the shared options */
  footer: HTMLElement
}

/** One open quick-upload window. */
export interface QuickUploadView {
  modal: CustomIPEModal
  target: QuickUploadTarget
  /** The window content. Its inner structure is not a stable API: use `slots`. */
  root: HTMLElement
  slots: QuickUploadSlots
  items: Accessor<QuickUploadItem[]>
  addFiles(files: File[]): void
}

export interface QuickUploadOpenOptions {
  /** Files to queue right away */
  files?: File[]
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickUploadUI: QuickUploadUIService
  }
  interface Events {
    'quick-upload-ui/opened'(view: QuickUploadView): void
    'quick-upload-ui/closed'(view: QuickUploadView): void
  }
}

/** Above this many files the user confirms before uploading. */
const BULK_CONFIRM_THRESHOLD = 20

let nextItemId = 1

function formatFileSize(size = 0) {
  size = Number(size)
  if (!Number.isFinite(size) || size < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index++
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(size)} ${units[index]}`
}

type PreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'none'

function previewKind(file: File): PreviewKind {
  const type = file.type
  const ext = file.name.split('.').pop()?.toLowerCase() || ''
  // Windows reports PDFs as image/pdf
  if (type.startsWith('image/') && !type.includes('pdf')) return 'image'
  if (type.startsWith('video/')) return 'video'
  if (type.startsWith('audio/')) return 'audio'
  if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff', 'ico', 'webp', 'svg'].includes(ext))
    return 'image'
  if (['mp4', 'webm', 'ogv', 'mov', 'mkv'].includes(ext)) return 'video'
  if (['mp3', 'wav', 'ogg', 'oga', 'flac', 'aac', 'm4a'].includes(ext)) return 'audio'
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  return 'none'
}

const IconFileUnknown = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="currentColor"
    class="ipe-icon"
  >
    <path stroke="none" d="M0 0h24v24H0z" fill="none" />
    <path d="M12 2l.117 .007a1 1 0 0 1 .876 .876l.007 .117v4l.005 .15a2 2 0 0 0 1.838 1.844l.157 .006h4l.117 .007a1 1 0 0 1 .876 .876l.007 .117v9a3 3 0 0 1 -2.824 2.995l-.176 .005h-10a3 3 0 0 1 -2.995 -2.824l-.005 -.176v-14a3 3 0 0 1 2.824 -2.995l.176 -.005zm0 15a1 1 0 0 0 -.993 .883l-.007 .127a1 1 0 0 0 1.993 .117l.007 -.127a1 1 0 0 0 -1 -1m1.136 -5.727a2.5 2.5 0 0 0 -3.037 .604a1 1 0 0 0 1.434 1.389l.088 -.09a.5 .5 0 1 1 .379 .824a1 1 0 0 0 -.002 2a2.5 2.5 0 0 0 1.137 -4.727" />
    <path d="M19 7h-4l-.001 -4.001z" />
  </svg>
)

export class QuickUploadUIService extends Service {
  static inject = ['quickUpload', 'modal', 'i18n']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickUploadUI', true)
    ctx.i18n.define(
      'quickUploadUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    ctx.inject(['toolbox'], (ctx) => {
      ctx.toolbox.addButton({
        id: 'quick-upload',
        group: 'group2',
        index: 2,
        icon: () => <IconUploadFilled />,
        tooltip: () => ctx.$('quickUploadUI.quickUpload'),
        onClick: () => void this.open(),
      })
    })
    ctx.inject(['quickEditUI'], (ctx) => {
      ctx.on('quick-edit-ui/opened', (view) => {
        const unmount = ctx.mount(view.slots.tabActions, () => (
          <button
            type="button"
            class="ipe-quick-edit__tab-action"
            title={this.$('quickUpload')}
            aria-label={this.$('quickUpload')}
            onClick={() => void this.open()}
          >
            <IconUpload />
          </button>
        ))
        view.modal.on(view.modal.Event.Destroy, () => unmount())
      })
    })
  }

  private $(key: string, params?: Record<string, unknown>) {
    return this.ctx.$(`quickUploadUI.${key}`, params)
  }

  private notify(type: 'success' | 'warning' | 'error', title: string, content: string | Node) {
    this.ctx.modal.notify(type, { title, content, closeAfter: type === 'success' ? 3000 : 8000 })
  }

  /** Open the upload window. Resolves once the target repository is known. */
  async open(options: QuickUploadOpenOptions = {}): Promise<QuickUploadView | undefined> {
    const $ = this.$.bind(this)
    const modal = this.ctx.modal.show({
      className: 'ipe-quick-upload ipe-modal-compact-buttons',
      sizeClass: 'mediumToLarge',
      center: false,
      narrowFullscreen: true,
      outSideClose: false,
      title: $('quickUpload'),
    })
    modal.setContent(
      modalNode(
        () => (
          <section style={{ padding: '2rem 0' }}>
            <ProgressBar />
          </section>
        ),
        modal
      )
    )
    // Close fires when the user cancels; a disposed plugin destroys the window without it
    let cancelled = false
    modal.on(modal.Event.Close, () => void (cancelled = true))

    let target: QuickUploadTarget
    try {
      target = await this.ctx.quickUpload.getTarget()
    } catch (error) {
      if (cancelled || modal.isDestroyed) return
      modal.close()
      this.notify('error', $('loadFailed'), error instanceof Error ? error.message : String(error))
      return
    }
    if (cancelled || modal.isDestroyed) return
    return this.renderWindow(modal, target, options)
  }

  private renderWindow(
    modal: CustomIPEModal,
    target: QuickUploadTarget,
    options: QuickUploadOpenOptions
  ): QuickUploadView {
    const $ = this.$.bind(this)
    const accept = target.extensions.map((e) => `.${e}`).join(',')
    const defaultSummary = () => this.ctx.quickUpload.prefs.get('summary')

    const [items, setItems] = createSignal<QuickUploadItem[]>([])
    const [selectedId, setSelectedId] = createSignal<string | null>(null)
    const [summary, setSummary] = createSignal(defaultSummary())
    const [ignoreWarnings, setIgnoreWarnings] = createSignal(false)
    const [uploading, setUploading] = createSignal(false)
    const [pauseRequested, setPauseRequested] = createSignal(false)
    const [progress, setProgress] = createSignal({ done: 0, total: 0 })
    const [licenses, setLicenses] = createSignal<LicenseOption[]>([])
    const [dragover, setDragover] = createSignal(false)

    const objectUrls = new Map<string, string>()
    const objectUrl = (item: QuickUploadItem) => {
      let url = objectUrls.get(item.id)
      if (!url) objectUrls.set(item.id, (url = URL.createObjectURL(item.file)))
      return url
    }
    const revoke = (id: string) => {
      const url = objectUrls.get(id)
      if (url) URL.revokeObjectURL(url)
      objectUrls.delete(id)
    }

    const selected = () => items().find((x) => x.id === selectedId()) ?? null
    const idleProgress = () => {
      if (!uploading()) setProgress({ done: 0, total: items().length })
    }

    const createItem = (file: File): QuickUploadItem => {
      const [state, setState] = createSignal<ItemState>({
        filename: file.name,
        description: this.ctx.quickUpload.prefs.get('defaultDescription'),
        license: '',
        status: 'queued',
        retryable: true,
      }) as [Accessor<ItemState>, Setter<ItemState>]
      return {
        id: `qu_${nextItemId++}`,
        file,
        state,
        // Flushed at once: callers read the state back right after updating
        update: (patch) => {
          setState((s) => ({ ...s, ...patch }))
          flush()
        },
      }
    }

    const addFiles = (files: File[]) => {
      const accepted = files.filter((f) => isExtensionAllowed(f.name, target.extensions))
      const rejected = files.length - accepted.length
      if (rejected > 0) {
        const content = document.createElement('span')
        content.style.wordWrap = 'break-word'
        content.textContent = $('rejected.content', { count: rejected, accept })
        this.notify('warning', $('rejected.title'), content)
      }
      if (!accepted.length) return
      setItems((list) => [...list, ...accepted.map(createItem)])
      flush()
      if (!selectedId()) setSelectedId(items()[0]?.id ?? null)
      idleProgress()
      flush()
      updateButtons()
    }

    const removeItem = (id: string) => {
      setItems((list) => list.filter((x) => x.id !== id))
      flush()
      revoke(id)
      if (selectedId() === id) setSelectedId(items()[0]?.id ?? null)
      idleProgress()
      flush()
      updateButtons()
    }

    const resetAll = () => {
      for (const id of objectUrls.keys()) revoke(id)
      setItems([])
      setSelectedId(null)
      setSummary(defaultSummary())
      setIgnoreWarnings(false)
      setProgress({ done: 0, total: 0 })
      flush()
      updateButtons()
    }

    const countByStatus = () => {
      const out = { ok: 0, warn: 0, err: 0, paused: 0 }
      for (const it of items()) {
        const { status } = it.state()
        if (status === 'success') out.ok++
        else if (status === 'warning') out.warn++
        else if (status === 'error') out.err++
        else if (status === 'paused') out.paused++
      }
      return out
    }

    const describeWarnings = (warnings: Record<string, unknown>) => {
      const lines: string[] = []
      for (const [code, value] of Object.entries(warnings)) {
        if (code === 'duplicate' && Array.isArray(value) && value.length) {
          lines.push($('warning.duplicate', { files: value.join(', ') }))
        } else if (code === 'exists') {
          lines.push($('warning.exists'))
        } else {
          const text = typeof value === 'string' ? value : JSON.stringify(value)
          lines.push($('warning.other', { code, value: text }))
        }
      }
      return lines.join('\n')
    }

    const describeError = (error: unknown) => {
      const info = classifyUploadError(error)
      const lines = info.reasons.length ? [...info.reasons] : [$('error.unknown')]
      if (info.kind === 'tooLarge') lines.unshift($('error.tooLarge'))
      if (info.kind === 'network') lines.unshift($('error.network'))
      return { message: lines.join('\n'), retryable: info.retryable }
    }

    const uploadOne = async (item: QuickUploadItem) => {
      item.update({ status: 'uploading', message: undefined })
      const state = item.state()
      const base: QuickUploadRequest = {
        filename: state.filename || item.file.name,
        description: state.description,
        license: state.license,
        summary: summary().trim(),
        ignoreWarnings: ignoreWarnings(),
      }
      const send = (useStash: boolean) =>
        this.ctx.quickUpload.upload(
          useStash ? { ...base, filekey: state.filekey } : { ...base, file: item.file }
        )
      try {
        let result
        try {
          result = await send(!!state.filekey)
        } catch (error) {
          // The stash may have expired: send the file itself
          if (!state.filekey || error instanceof QuickUploadAbortError) throw error
          item.update({ filekey: undefined })
          result = await send(false)
        }
        if (result.result === 'Success') {
          item.update({
            status: 'success',
            fileUrl: result.fileUrl,
            pageUrl: result.pageUrl,
            filekey: undefined,
            retryable: true,
          })
        } else {
          item.update({
            status: 'warning',
            message: describeWarnings(result.warnings),
            filekey: result.filekey,
            retryable: true,
          })
        }
      } catch (error) {
        if (error instanceof QuickUploadAbortError) {
          item.update({ status: 'error', message: error.message, retryable: true })
          return
        }
        item.update({ status: 'error', ...describeError(error) })
      }
    }

    type UploadMode = 'all' | 'confirmed' | 'resume' | 'retry'

    const candidatesFor = (mode: UploadMode) =>
      items().filter((it) => {
        const { status, retryable } = it.state()
        if (mode === 'retry') return status === 'warning' || (status === 'error' && retryable)
        if (mode === 'resume') return (status === 'queued' || status === 'paused') && retryable
        return status === 'queued' || status === 'paused'
      })

    const uploadAll = async (mode: UploadMode = 'all') => {
      if (uploading()) return
      const candidates = candidatesFor(mode)

      if (mode === 'retry' && !candidates.length) {
        return this.notify('warning', $('nothingToRetry.title'), $('nothingToRetry.content'))
      }
      if (mode === 'resume' && !candidates.length) {
        return this.notify('warning', $('nothingToResume.title'), $('nothingToResume.content'))
      }
      if (mode === 'all' || mode === 'confirmed') {
        // Items that already succeeded are not sent again
        if (!candidates.length) {
          return this.notify('warning', $('nothingSelected.title'), $('nothingSelected.content'))
        }
        if (mode === 'all' && candidates.length > BULK_CONFIRM_THRESHOLD) {
          this.ctx.modal.confirm(
            {
              title: $('confirmBulk.title'),
              content: $('confirmBulk.content', { count: candidates.length }),
              center: true,
              okBtn: { label: $('button.upload'), className: 'ipe-is-primary ipe-is-ghost' },
              cancelBtn: {
                label: this.ctx.$('std.cancel'),
                className: 'ipe-is-danger ipe-is-ghost',
              },
            },
            (confirmed: boolean) => {
              if (confirmed) void uploadAll('confirmed')
              return true
            }
          )
          return
        }
      }
      if (mode === 'retry') {
        for (const it of candidates) it.update({ status: 'queued', message: undefined })
      }

      setUploading(true)
      setPauseRequested(false)
      flush()
      updateButtons()

      try {
        const total = candidates.length
        let done = 0
        setProgress({ done, total })
        for (const item of candidates) {
          if (pauseRequested()) {
            for (const rest of candidates.slice(done)) {
              if (rest.state().status === 'queued') {
                rest.update({ status: 'paused', message: $('pausedByUser'), retryable: true })
              }
            }
            break
          }
          if (items().includes(item)) await uploadOne(item)
          done++
          setProgress({ done, total })
          flush()
        }
      } finally {
        setUploading(false)
        setPauseRequested(false)
        flush()
        updateButtons()
      }
      report()
    }

    const report = () => {
      const { ok, warn, err, paused } = countByStatus()
      const lines = (rows: (string | false)[]) => {
        const el = document.createElement('div')
        for (const row of rows) {
          if (!row) continue
          const div = document.createElement('div')
          div.textContent = row
          el.append(div)
        }
        return el
      }
      if (paused > 0) {
        this.notify(
          'warning',
          $('report.paused'),
          lines([
            $('report.uploaded', { count: ok }),
            $('report.warnings', { count: warn }),
            $('report.errors', { count: err }),
            $('report.pausedCount', { count: paused }),
          ])
        )
      } else if (err === 0 && warn === 0) {
        this.notify(
          'success',
          $('report.completed'),
          lines([$('report.allSucceeded'), $('report.uploaded', { count: ok })])
        )
      } else {
        this.notify(
          'warning',
          $('report.completedWithIssues'),
          lines([
            $('report.uploaded', { count: ok }),
            !!warn && $('report.warnings', { count: warn }),
            !!err && $('report.errors', { count: err }),
          ])
        )
      }
    }

    const updateButtons = () => {
      const { warn, err, paused } = countByStatus()
      let label = $('button.upload')
      let action = () => void uploadAll('all')
      if (uploading()) {
        label = pauseRequested() ? $('button.pausing') : $('button.pause')
        action = () => {
          setPauseRequested(true)
          flush()
          updateButtons()
        }
      } else if (paused > 0) {
        label = $('button.resume')
        action = () => void uploadAll('resume')
      } else if (err > 0 || warn > 0) {
        label = $('button.retry')
        action = () => void uploadAll('retry')
      }
      modal.setButtons([
        {
          label: this.ctx.$('std.cancel'),
          className: 'ipe-is-danger ipe-is-text',
          method: () => modal.close(),
        },
        {
          label: $('button.reset'),
          className: 'ipe-is-text',
          method: () => {
            if (!uploading()) resetAll()
          },
        },
        { label, className: 'ipe-is-primary ipe-is-text', method: action },
      ])
    }

    const slots: QuickUploadSlots = createSlots('ipe-quick-upload', [
      'notices',
      'fileFields',
      'footer',
    ])
    const idPrefix = `ipe-quick-upload-${createUniqueId()}`

    let fileInput: HTMLInputElement | undefined
    let root!: HTMLElement

    const Preview = (props: { item: QuickUploadItem }) => {
      const item = props.item
      const s = item.state
      const locked = () => s().status === 'success'
      const fieldClass = () => ['ipe-input-box', { 'ipe-is-locked': locked() }]
      const kind = previewKind(item.file)
      return (
        <>
          <section class="ipe-quick-upload__preview-header">
            <div class="ipe-quick-upload__preview-title">
              <strong>{item.file.name}</strong>
              <span class="ipe-quick-upload__muted">{formatFileSize(item.file.size)}</span>
            </div>
            <div class="ipe-quick-upload__preview-meta">
              <span class="ipe-quick-upload__muted">{item.file.type || $('unknownType')}</span>
              <Show when={s().fileUrl}>
                <a href={s().fileUrl} target="_blank" rel="noopener noreferrer">
                  {$('openFileUrl')}
                </a>
                <a href={s().pageUrl} target="_blank" rel="noopener noreferrer">
                  {$('openFilePage')}
                </a>
              </Show>
            </div>
          </section>
          <div class="ipe-quick-upload__preview-content">
            {kind === 'image' ? (
              <img src={objectUrl(item)} alt={item.file.name} />
            ) : kind === 'video' ? (
              <video src={objectUrl(item)} controls aria-label={item.file.name} />
            ) : kind === 'audio' ? (
              <audio src={objectUrl(item)} controls aria-label={item.file.name} />
            ) : kind === 'pdf' ? (
              <embed type="application/pdf" src={objectUrl(item)} aria-label={item.file.name} />
            ) : (
              <div class="ipe-quick-upload__preview-placeholder ipe-is-na">
                <span>
                  <IconFileUnknown />
                  <p>{$('noPreview')}</p>
                </span>
              </div>
            )}
          </div>
          <div class={fieldClass()}>
            <label for={`${idPrefix}-filename`}>{$('targetFilename')}</label>
            <input
              id={`${idPrefix}-filename`}
              name="filename"
              type="text"
              value={s().filename}
              disabled={uploading() || locked()}
              onInput={(e) => item.update({ filename: e.currentTarget.value })}
            />
          </div>
          <Show when={licenses().length > 0}>
            <div class={fieldClass()}>
              <label for={`${idPrefix}-license`}>{$('licensing')}</label>
              <select
                id={`${idPrefix}-license`}
                disabled={uploading() || locked()}
                onChange={(e) => item.update({ license: e.currentTarget.value })}
              >
                <option value="" selected={!s().license}>
                  {$('noLicense')}
                </option>
                <For each={licenses()}>
                  {(opt) => (
                    <option
                      value={opt.value}
                      disabled={opt.disabled}
                      selected={!opt.disabled && s().license === opt.value}
                    >
                      {' '.repeat(opt.depth * 2)}
                      {opt.label}
                    </option>
                  )}
                </For>
              </select>
            </div>
          </Show>
          <div class={fieldClass()}>
            <label for={`${idPrefix}-description`}>{$('description')}</label>
            <textarea
              id={`${idPrefix}-description`}
              name="text"
              placeholder={$('descriptionPlaceholder')}
              disabled={uploading() || locked()}
              value={s().description}
              onInput={(e) => item.update({ description: e.currentTarget.value })}
            />
          </div>
        </>
      )
    }

    const pct = () => {
      const { done, total } = progress()
      return total > 0 ? Math.floor((done / total) * 100) : 0
    }

    const isInside = (e: DragEvent) =>
      e.relatedTarget instanceof Node && (e.currentTarget as HTMLElement).contains(e.relatedTarget)

    const content = modalNode(
      () => (
        <section
          class={['ipe-quick-upload__container', { 'ipe-is-dragover': dragover() }]}
          ref={(el) => (root = el)}
          onDragOver={(e) => {
            e.preventDefault()
            if (e.dataTransfer) e.dataTransfer.dropEffect = uploading() ? 'none' : 'copy'
            setDragover(!uploading())
          }}
          onDragLeave={(e) => {
            if (!isInside(e)) setDragover(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            setDragover(false)
            if (uploading()) return
            const files = Array.from(e.dataTransfer?.files || [])
            if (files.length) addFiles(files)
          }}
        >
          {slots.notices}
          <div class="ipe-quick-upload__progress">
            <div class="ipe-quick-upload__progress-track">
              <div class="ipe-quick-upload__progress-fill" style={{ width: `${pct()}%` }} />
            </div>
            <div class="ipe-quick-upload__progress-meta">
              <div class="ipe-quick-upload__muted">
                {progress().done}/{progress().total} ({pct()}%)
              </div>
            </div>
          </div>
          <div class="ipe-quick-upload__layout">
            <section class="ipe-quick-upload__panel">
              <div class="ipe-input-box">
                <label for={`${idPrefix}-files`}>
                  {$('files')}{' '}
                  <Show when={items().length > 0}>
                    <span class="ipe-quick-upload__count">
                      {$('selectedCount', { count: items().length })}
                    </span>
                  </Show>
                </label>
                <input
                  id={`${idPrefix}-files`}
                  type="file"
                  multiple
                  accept={accept}
                  disabled={uploading()}
                  ref={(el) => (fileInput = el)}
                  onChange={(e) => {
                    addFiles(Array.from(e.currentTarget.files || []))
                    e.currentTarget.value = ''
                  }}
                />
              </div>
              <div>
                <Show
                  when={items().length > 0}
                  fallback={
                    <div class="ipe-quick-upload__list-empty">
                      <p>{$('noFiles')}</p>
                    </div>
                  }
                >
                  <ul class="ipe-quick-upload__list">
                    <For each={items()}>
                      {(item) => (
                        <li
                          class={[
                            'ipe-quick-upload__item',
                            { 'ipe-is-active': item.id === selectedId() },
                          ]}
                          data-status={item.state().status}
                          onClick={() => setSelectedId(item.id)}
                        >
                          <div class="ipe-quick-upload__item-row">
                            <div class="ipe-quick-upload__item-main">
                              <div class="ipe-quick-upload__item-name">
                                <strong>{item.state().filename}</strong>
                              </div>
                              <div class="ipe-quick-upload__item-status">
                                {$(`status.${item.state().status}`)}
                              </div>
                            </div>
                            <div class="ipe-quick-upload__item-actions">
                              <button
                                type="button"
                                class="ipe-modal-btn ipe-is-text"
                                title={this.ctx.$('std.remove')}
                                disabled={uploading() && item.state().status === 'uploading'}
                                onClick={(e) => {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  removeItem(item.id)
                                }}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <Show when={item.state().message}>
                            <div class="ipe-quick-upload__item-message ipe-quick-upload__muted">
                              {item.state().message}
                            </div>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </div>
            </section>
            <section class="ipe-quick-upload__panel">
              <div
                class="ipe-quick-upload__preview"
                onClick={(e) => {
                  const el = e.target as HTMLElement
                  if (
                    el?.closest?.('img, .ipe-quick-upload__preview-placeholder:not(.ipe-is-na)')
                  ) {
                    e.preventDefault()
                    if (!uploading()) fileInput?.click()
                  }
                }}
              >
                <Show
                  when={selected()}
                  keyed
                  fallback={
                    <div class="ipe-quick-upload__preview-placeholder">
                      <span>
                        <IconUpload />
                        <p>{$('dropHint')}</p>
                      </span>
                    </div>
                  }
                >
                  {(item: QuickUploadItem) => <Preview item={item} />}
                </Show>
                {slots.fileFields}
              </div>
            </section>
          </div>
          <div class="ipe-quick-upload__footer">
            <div class="ipe-input-box">
              <label for={`${idPrefix}-summary`}>{$('summary')}</label>
              <textarea
                id={`${idPrefix}-summary`}
                disabled={uploading()}
                value={summary()}
                onInput={(e) => setSummary(e.currentTarget.value)}
              />
            </div>
            <CheckBox
              name="ignorewarnings"
              checked={ignoreWarnings()}
              disabled={uploading()}
              onChange={setIgnoreWarnings}
            >
              {$('ignoreWarnings')}
            </CheckBox>
            {slots.footer}
          </div>
        </section>
      ),
      modal
    )

    modal.setContent(content)
    modal.setOptions({
      beforeClose: () => {
        if (!uploading()) return true
        this.notify('warning', $('inProgress.title'), $('inProgress.content'))
        return false
      },
    })
    updateButtons()

    const view: QuickUploadView = { modal, target, root, slots, items, addFiles }
    // Destroy, not Close: disposing the plugin destroys the window without closing it
    modal.on(modal.Event.Destroy, () => {
      for (const id of [...objectUrls.keys()]) revoke(id)
      this.ctx.emit('quick-upload-ui/closed', view)
    })

    this.ctx.quickUpload
      .getLicenses()
      .then((data) => setLicenses(data.options))
      .catch((e) => this.ctx.logger('QUICK_UPLOAD_UI').warn('Failed to fetch upload licenses', e))

    if (options.files?.length) addFiles(options.files)
    this.ctx.emit('quick-upload-ui/opened', view)
    return view
  }
}

export default QuickUploadUIService
