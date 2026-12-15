import {
  classifyUploadError,
  fileTitleKey,
  isExtensionAllowed,
  QuickUploadAbortError,
  renameByPattern,
  sanitizeFilename,
  Service,
  type InPageEdit,
  type LicenseOption,
  type QuickUploadRecentFile,
  type QuickUploadRequest,
  type QuickUploadTarget,
} from '@inpageedit/engine'
import { createMemo, createSignal, createUniqueId, flush, For, Show, type Accessor } from 'solid-js'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { Alert } from '../../ui/Alert'
import { ProgressBar } from '../../ui/ProgressBar'
import { Field } from '../../ui/form'
import { Tabs } from '../../ui/Tabs'
import {
  FileCard,
  FileCardAction,
  FileCardAdd,
  FileGrid,
  FileThumb,
  FileTypeIcon,
  formatFileSize,
  type FileCardTone,
} from '../../ui/FileCard'
import { FileLinks } from '../../ui/FileLinks'
import { IconUpload, IconUploadFilled } from '../../ui/icons'
import { createSlots, modalNode } from '../../ui/modal-content'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import { parseUploadUrl } from './url'
import './style.scss'

export type QuickUploadItemStatus =
  | 'queued'
  | 'uploading'
  | 'success'
  | 'warning'
  | 'error'
  | 'paused'
  /** Accepted by the wiki but not published yet (a `quick-upload/upload-result` listener said so) */
  | 'pending'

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
  /** Stashed upload from a warning; uploading again sends it instead of the file */
  filekey?: string
  /** The name the warning was about; a different name may upload without it */
  warnedFilename?: string
  /** Opened to replace this file (sanitized name): its lone "exists" warning is skipped, for this name only */
  overwrite?: string
}

interface QueueItemState {
  readonly id: string
  state: Accessor<ItemState>
  /** Applied at once: callers may read the state back right after updating */
  update(patch: Partial<ItemState>): void
}

/** One local file in the upload queue. */
export interface QuickUploadItem extends QueueItemState {
  readonly file: File
}

/** One URL in the upload queue; the target wiki fetches it on submission. */
export interface QuickUploadUrlItem extends QueueItemState {
  readonly url: string
  readonly sourceName: string
}

export type QuickUploadQueueItem = QuickUploadItem | QuickUploadUrlItem

const sourceName = (item: QuickUploadQueueItem) =>
  'file' in item ? item.file.name : item.sourceName

/** Stable, always-empty containers for other plugins to fill. Never re-rendered. */
export interface QuickUploadSlots {
  /** Top of the window */
  notices: HTMLElement
  /** Below the fields of the editor */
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
  /** Local files, as in the original upload view API. */
  items: Accessor<QuickUploadItem[]>
  /** The complete queue, including entries added by URL. */
  queueItems: Accessor<QuickUploadQueueItem[]>
  /** The selected local files and URL entries whose fields may be edited, in queue order. */
  editableSelection: Accessor<readonly QuickUploadQueueItem[]>
  addFiles(files: File[]): void
}

export interface QuickUploadOpenOptions {
  /** Files to queue right away */
  files?: File[]
  /** The quick-edit window this upload is for; uploaded files can be inserted into it */
  editor?: QuickEditView
  /** Name for the next file added; the window opens the file picker for it */
  filename?: string
  /** Skip an "exists" warning only for the original target filename */
  overwrite?: boolean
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

function formatTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export class QuickUploadUIService extends Service {
  static inject = ['quickUpload', 'modal', 'i18n', 'wiki']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickUploadUI', true)
    // Optimistic update of "My recent uploads". Pending files stay out: allimages lists only
    // published files, so a refresh would drop them again.
    ctx.on('quick-upload/uploaded', (request, result) => {
      if (!this.recentCache || result.result !== 'Success') return
      const mime = result.imageinfo?.mime || request.file?.type || ''
      const file: QuickUploadRecentFile = {
        filename: result.filename,
        fileUrl: result.fileUrl,
        thumbUrl: mime.startsWith('image/') && !mime.includes('pdf') ? result.fileUrl : undefined,
        pageUrl: result.pageUrl,
        timestamp: new Date().toISOString(),
        size: result.imageinfo?.size ?? request.file?.size ?? 0,
        mime,
      }
      const key = fileTitleKey(file.filename)
      const rest = this.recentCache.files.filter((f) => fileTitleKey(f.filename) !== key)
      this.recentCache = { ...this.recentCache, files: [file, ...rest] }
    })
    ctx.on('clear-cache', () => {
      this.recentCache = undefined
      this.urlUploadPermissions = new WeakMap()
    })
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
            onClick={() => void this.open({ editor: view })}
          >
            <IconUpload />
          </button>
        ))
        // Files dropped or pasted into the window open the uploader; text keeps its default
        const dispose = ctx.effect(() => {
          const openWith = (list: FileList | undefined, e: Event) => {
            const files = Array.from(list ?? [])
            if (!files.length) return
            e.preventDefault()
            void this.open({ files, editor: view })
          }
          const onDragOver = (e: DragEvent) => {
            if (!e.dataTransfer?.types.includes('Files')) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
          }
          const onDrop = (e: DragEvent) => openWith(e.dataTransfer?.files, e)
          const onPaste = (e: ClipboardEvent) => openWith(e.clipboardData?.files, e)
          view.root.addEventListener('dragover', onDragOver)
          view.root.addEventListener('drop', onDrop)
          view.root.addEventListener('paste', onPaste)
          return () => {
            view.root.removeEventListener('dragover', onDragOver)
            view.root.removeEventListener('drop', onDrop)
            view.root.removeEventListener('paste', onPaste)
          }
        })
        view.modal.on(view.modal.Event.Destroy, () => {
          unmount()
          dispose()
        })
      })
    })
  }

  /** Loaded pages of "My recent uploads", shared by every window until the page reloads */
  private recentCache?: { files: QuickUploadRecentFile[]; next?: Record<string, string> }

  /** Share foreign-repo permission lookups across windows, until the cache is cleared. */
  private urlUploadPermissions = new WeakMap<QuickUploadTarget['client'], Promise<boolean>>()

  private canUploadByUrl(target: QuickUploadTarget): boolean | Promise<boolean> {
    if (target.isPrimary) {
      return this.ctx.wiki.hasRight('upload') && this.ctx.wiki.hasRight('upload_by_url')
    }
    const { client } = target
    const cache = this.urlUploadPermissions
    const cached = cache.get(client)
    if (cached) return cached
    const pending = client
      .get({ action: 'query', meta: 'userinfo', uiprop: 'rights' })
      .then(({ data }) => {
        const rights = data?.query?.userinfo?.rights
        if (!Array.isArray(rights)) throw new Error('Invalid userinfo of the file repository')
        return rights.includes('upload') && rights.includes('upload_by_url')
      })
      .catch(() => {
        // A transient lookup failure must not affect local uploads or be cached.
        cache.delete(client)
        return false
      })
    cache.set(client, pending)
    return pending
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
      className: 'ipe-quick-upload',
      sizeClass: 'large',
      center: false,
      narrowFullscreen: true,
      outSideClose: false,
      title: $('quickUpload'),
    })
    modal.setContent(
      modalNode(
        () => (
          <section class="ipe-quick-upload__loading">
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
      // The toast shows only the message; the console keeps the stack for bug reports
      this.ctx.logger('QUICK_UPLOAD_UI').error('Failed to open quick upload', error)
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

    const [items, setItems] = createSignal<QuickUploadQueueItem[]>([])
    const [selection, setSelection] = createSignal<ReadonlySet<string>>(new Set())
    let anchorId: string | null = null
    const [summary, setSummary] = createSignal(defaultSummary())
    const [uploading, setUploading] = createSignal(false)
    const [pauseRequested, setPauseRequested] = createSignal(false)
    const [progress, setProgress] = createSignal({ done: 0, total: 0 })
    const [licenses, setLicenses] = createSignal<LicenseOption[]>([])
    // The description is wikitext: it uses quick edit's font setting, monospace without quick edit
    const editFont = this.ctx.get('quickEditUI')?.editFont() ?? { class: 'mw-editfont-monospace' }
    const [dragover, setDragover] = createSignal(false)
    const [canAddUrl, setCanAddUrl] = createSignal(false)
    const [urlText, setUrlText] = createSignal('')
    const [urlFilename, setUrlFilename] = createSignal('')
    const [urlError, setUrlError] = createSignal('')
    const parsedUrl = createMemo(() => parseUploadUrl(urlText()))

    // ----- Object URLs for previews, released with their file -----
    const objectUrls = new Map<string, string>()
    const objectUrl = (item: QuickUploadQueueItem) => {
      if (!('file' in item)) return undefined
      let url = objectUrls.get(item.id)
      if (!url) objectUrls.set(item.id, (url = URL.createObjectURL(item.file)))
      return url
    }
    const revoke = (id: string) => {
      const url = objectUrls.get(id)
      if (url) URL.revokeObjectURL(url)
      objectUrls.delete(id)
    }

    // ----- Derived state: everything below follows `items` -----
    const selectedItems = createMemo(() => items().filter((it) => selection().has(it.id)))
    /** Items whose target name another item in the batch also uses */
    const clashing = createMemo(() => {
      const byKey = new Map<string, string[]>()
      for (const it of items()) {
        const key = fileTitleKey(it.state().filename)
        byKey.set(key, [...(byKey.get(key) ?? []), it.id])
      }
      return new Set([...byKey.values()].filter((ids) => ids.length > 1).flat())
    })
    const isUploadable = (it: QuickUploadQueueItem) => {
      const { status, retryable } = it.state()
      if (clashing().has(it.id)) return false
      return status === 'queued' || status === 'paused' || (status === 'error' && retryable)
    }
    const uploadableCount = createMemo(() => items().filter(isUploadable).length)
    /** Uploaded and pending files are done: their fields are read-only */
    const isLocked = (it: QuickUploadQueueItem) =>
      ['success', 'pending', 'uploading'].includes(it.state().status)
    /** The preferred license, if the repo offers it; '' until its licenses have loaded */
    const defaultLicense = () => {
      const value = this.ctx.quickUpload.prefs.get('defaultLicense')
      return licenses().some((o) => !o.disabled && o.value === value) ? value : ''
    }

    const createItem = (
      source: { file: File } | { url: string; sourceName: string }
    ): QuickUploadQueueItem => {
      const tooLarge =
        'file' in source &&
        target.maxUploadSize !== undefined &&
        source.file.size > target.maxUploadSize
      const [state, setState] = createSignal<ItemState>({
        filename: 'file' in source ? source.file.name : source.sourceName,
        description: this.ctx.quickUpload.prefs.get('defaultDescription'),
        license: defaultLicense(),
        status: tooLarge ? 'error' : 'queued',
        retryable: !tooLarge,
        message: tooLarge
          ? $('error.tooLarge', { limit: formatFileSize(target.maxUploadSize) })
          : undefined,
      })
      return {
        id: `qu_${nextItemId++}`,
        ...source,
        state,
        update: (patch) => {
          setState((s) => ({ ...s, ...patch }))
          flush()
        },
      }
    }

    /** `open({ filename })`: the name (and overwrite flag) for the next file added */
    const [presetName, setPresetName] = createSignal(options.filename)

    // ----- Files -----
    const addFiles = (files: File[]) => {
      const accepted = files.filter((f) => isExtensionAllowed(f.name, target.extensions))
      const rejected = files.length - accepted.length
      if (rejected > 0) {
        const content = document.createElement('span')
        content.style.wordWrap = 'break-word'
        content.textContent = $('rejected.content', { count: rejected, accept })
        this.notify('warning', $('rejected.title'), content)
      }
      appendItems(accepted.map((file) => createItem({ file })))
    }

    const appendItems = (added: QuickUploadQueueItem[]) => {
      if (!added.length) return
      const preset = presetName()
      if (preset) {
        added[0].update({
          filename: preset,
          overwrite: options.overwrite ? sanitizeFilename(preset) : undefined,
        })
        setPresetName(undefined)
        setSelection(new Set([added[0].id]))
        anchorId = added[0].id
      }
      setItems((list) => [...list, ...added])
      if (!selection().size) {
        setSelection(new Set([added[0].id]))
        anchorId = added[0].id
      }
    }

    const addUrl = () => {
      if (!canAddUrl() || uploading()) return
      const parsed = parsedUrl()
      if (!parsed) return void setUrlError($('remote.invalid'))
      const name = sanitizeFilename(presetName() ?? (urlFilename().trim() || parsed.suggestedName))
      if (!isExtensionAllowed(name, target.extensions)) {
        return void setUrlError($('remote.invalidName'))
      }
      appendItems([createItem({ url: parsed.url, sourceName: name })])
      setUrlText('')
      setUrlFilename('')
      setUrlError('')
    }

    const removeItem = (id: string) => {
      setItems((list) => list.filter((x) => x.id !== id))
      setSelection((s) => new Set([...s].filter((x) => x !== id)))
      revoke(id)
    }

    const clearAll = () => {
      for (const id of [...objectUrls.keys()]) revoke(id)
      setItems([])
      setSelection(new Set<string>())
      anchorId = null
      setSummary(defaultSummary())
      setProgress({ done: 0, total: 0 })
    }

    // ----- Selection: click selects one, Ctrl/⌘ toggles, Shift selects a range -----
    const toggle = (id: string) => {
      setSelection((s) => {
        const next = new Set(s)
        if (!next.delete(id)) next.add(id)
        return next
      })
      anchorId = id
    }
    const onCardClick = (e: MouseEvent, item: QuickUploadQueueItem) => {
      if (e.shiftKey && anchorId) {
        const ids = items().map((x) => x.id)
        const [a, b] = [ids.indexOf(anchorId), ids.indexOf(item.id)].sort((x, y) => x - y)
        if (a >= 0) return void setSelection(new Set(ids.slice(a, b + 1)))
      }
      if (e.ctrlKey || e.metaKey) return toggle(item.id)
      setSelection(new Set([item.id]))
      anchorId = item.id
    }
    const allSelected = () => items().length > 0 && selection().size === items().length
    const toggleAll = () => setSelection(new Set(allSelected() ? [] : items().map((x) => x.id)))

    // ----- Batch editing: the editor writes to every selected, unlocked file -----
    const editable = createMemo(() => selectedItems().filter((it) => !isLocked(it)))
    /** The shared value of a field, or `null` when the selected files differ */
    const shared = (key: 'license' | 'description') => {
      const values = new Set(selectedItems().map((it) => it.state()[key]))
      return values.size === 1 ? [...values][0] : null
    }
    const setField = (key: 'license' | 'description', value: string) => {
      for (const it of editable()) it.update({ [key]: value })
    }

    const [pattern, setPattern] = createSignal('{name}.{ext}')
    const patternPreview = createMemo(() => renameByPattern(pattern(), editable().map(sourceName)))
    const applyPattern = () => {
      const names = patternPreview()
      editable().forEach((it, i) => it.update({ filename: names[i] }))
    }

    // ----- Uploading -----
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
      if (info.kind === 'tooLarge') {
        const limit = target.maxUploadSize ? formatFileSize(target.maxUploadSize) : '?'
        lines.unshift($('error.tooLarge', { limit }))
      }
      if (info.kind === 'network') lines.unshift($('error.network'))
      return { message: lines.join('\n'), retryable: info.retryable }
    }

    const uploadOne = async (item: QuickUploadQueueItem, ignoreWarnings = false) => {
      item.update({ status: 'uploading', message: undefined })
      const state = item.state()
      const base: QuickUploadRequest = {
        filename: state.filename || sourceName(item),
        description: state.description,
        license: state.license,
        summary: summary().trim(),
      }
      const send = (useStash: boolean, skipWarnings = ignoreWarnings) =>
        this.ctx.quickUpload.upload({
          ...base,
          ignoreWarnings: skipWarnings,
          ...(useStash
            ? { filekey: state.filekey }
            : 'file' in item
              ? { file: item.file }
              : { url: item.url }),
        })
      try {
        let result
        try {
          result = await send(!!state.filekey)
        } catch (error) {
          // A newly fetched URL may serve different bytes: ask the server for fresh warnings.
          if (!state.filekey || error instanceof QuickUploadAbortError) throw error
          item.update({ filekey: undefined })
          result = await send(false, 'file' in item && ignoreWarnings)
        }
        if (result.result === 'Success') {
          item.update({
            status: 'success',
            filename: result.filename,
            fileUrl: result.fileUrl,
            pageUrl: result.pageUrl,
            filekey: undefined,
          })
        } else if (result.result === 'Pending') {
          item.update({ status: 'pending', message: result.message, filekey: undefined })
        } else if (
          // Only the file the user chose to replace: a renamed target asks again
          state.overwrite === sanitizeFilename(base.filename) &&
          state.overwrite === sanitizeFilename(result.filename) &&
          !ignoreWarnings &&
          result.filekey &&
          Object.keys(result.warnings).join() === 'exists'
        ) {
          // Replacing the file was the point: send the stash again past the warning
          item.update({ filekey: result.filekey })
          return uploadOne(item, true)
        } else {
          item.update({
            status: 'warning',
            message: describeWarnings(result.warnings),
            filekey: result.filekey,
            warnedFilename: base.filename,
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

    const run = async (confirmed = false) => {
      if (uploading()) return
      const candidates = items().filter(isUploadable)
      if (!candidates.length) {
        return this.notify('warning', $('nothingToUpload.title'), $('nothingToUpload.content'))
      }
      if (!confirmed && candidates.length > BULK_CONFIRM_THRESHOLD) {
        this.ctx.modal.confirm(
          {
            title: $('confirmBulk.title'),
            content: $('confirmBulk.content', { count: candidates.length }),
            center: true,
            okBtn: { label: $('button.upload'), className: 'ipe-is-primary ipe-is-ghost' },
            cancelBtn: { label: this.ctx.$('std.cancel'), className: 'ipe-is-danger ipe-is-ghost' },
          },
          (ok: boolean) => {
            if (ok) void run(true)
            return true
          }
        )
        return
      }

      setUploading(true)
      setPauseRequested(false)
      setProgress({ done: 0, total: candidates.length })
      try {
        let done = 0
        for (const item of candidates) {
          if (pauseRequested()) {
            for (const rest of candidates.slice(done)) {
              if (isUploadable(rest)) {
                rest.update({ status: 'paused', message: $('pausedByUser'), retryable: true })
              }
            }
            break
          }
          // Removed from the list while waiting its turn
          if (items().includes(item)) await uploadOne(item)
          setProgress({ done: ++done, total: candidates.length })
        }
      } finally {
        setUploading(false)
        setPauseRequested(false)
      }
      report()
    }

    const resolveWarning = async (item: QuickUploadQueueItem, ignoreWarnings: boolean) => {
      if (uploading()) return
      setUploading(true)
      try {
        await uploadOne(item, ignoreWarnings)
      } finally {
        setUploading(false)
      }
    }

    const report = () => {
      const count = (status: QuickUploadItemStatus) =>
        items().filter((it) => it.state().status === status).length
      const [ok, pending, warn, err, paused] = (
        ['success', 'pending', 'warning', 'error', 'paused'] as const
      ).map(count)
      const lines = (rows: (string | false)[]) => {
        const el = document.createElement('div')
        el.style.whiteSpace = 'pre-line'
        el.textContent = rows.filter(Boolean).join('\n')
        return el
      }
      const rows = [
        $('report.uploaded', { count: ok }),
        !!pending && $('report.pending', { count: pending }),
        !!warn && $('report.warnings', { count: warn }),
        !!err && $('report.errors', { count: err }),
        !!paused && $('report.pausedCount', { count: paused }),
      ]
      if (paused) this.notify('warning', $('report.paused'), lines(rows))
      else if (!warn && !err) this.notify('success', $('report.completed'), lines(rows))
      else this.notify('warning', $('report.completedWithIssues'), lines(rows))
    }

    // ----- View -----
    const slots: QuickUploadSlots = createSlots('ipe-quick-upload', [
      'notices',
      'fileFields',
      'footer',
    ])
    const idPrefix = `ipe-quick-upload-${createUniqueId()}`
    let fileInput: HTMLInputElement | undefined
    let root!: HTMLElement

    const statusLabel = (it: QuickUploadQueueItem) => $(`status.${it.state().status}`)

    const STATUS_TONES: Partial<Record<QuickUploadItemStatus, FileCardTone>> = {
      uploading: 'primary',
      success: 'success',
      warning: 'warning',
      error: 'danger',
    }

    const Thumb = (props: { item: QuickUploadQueueItem }) => (
      <FileThumb
        name={sourceName(props.item)}
        src={
          'file' in props.item && previewKind(props.item.file) === 'image'
            ? objectUrl(props.item)
            : undefined
        }
      />
    )

    const Card = (props: { item: QuickUploadQueueItem }) => {
      const item = props.item
      const s = item.state
      const clash = () => clashing().has(item.id) && s().status === 'queued'
      return (
        <FileCard
          name={s().filename}
          thumb={'file' in item && previewKind(item.file) === 'image' ? objectUrl(item) : undefined}
          selected={selection().has(item.id)}
          tone={clashing().has(item.id) ? 'warning' : undefined}
          dimmed={s().status === 'success' || s().status === 'pending'}
          badge={
            clash()
              ? { label: $('status.warning'), tone: 'warning' }
              : { label: statusLabel(item), tone: STATUS_TONES[s().status] }
          }
          onClick={(e) => onCardClick(e, item)}
          corner={
            <input
              type="checkbox"
              checked={selection().has(item.id)}
              aria-label={s().filename}
              onClick={(e) => {
                e.stopPropagation()
                toggle(item.id)
              }}
            />
          }
          actions={
            <FileCardAction
              label={$('remove')}
              danger
              disabled={s().status === 'uploading'}
              onClick={() => removeItem(item.id)}
            >
              ×
            </FileCardAction>
          }
        />
      )
    }

    const Preview = (props: { item: QuickUploadQueueItem }) => {
      const item = props.item
      const kind = 'file' in item ? previewKind(item.file) : 'none'
      return (
        <div class="ipe-quick-upload__preview">
          {kind === 'image' ? (
            <Thumb item={item} />
          ) : kind === 'video' ? (
            <video src={objectUrl(item)} controls aria-label={sourceName(item)} />
          ) : kind === 'audio' ? (
            <audio src={objectUrl(item)} controls aria-label={sourceName(item)} />
          ) : kind === 'pdf' ? (
            <embed type="application/pdf" src={objectUrl(item)} aria-label={sourceName(item)} />
          ) : (
            <FileTypeIcon name={sourceName(item)} />
          )}
        </div>
      )
    }

    // ----- Copying and inserting file links -----
    const copy = async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        this.notify('success', $('links.copied'), text)
      } catch (error) {
        this.notify('error', $('links.copyFailed'), String(error))
      }
    }
    const insert = (text: string) => {
      const editor = options.editor!
      if (editor.modal.isDestroyed) {
        return this.notify(
          'warning',
          $('links.editorClosed.title'),
          $('links.editorClosed.content')
        )
      }
      editor.insertText(text)
      this.notify('success', $('links.inserted'), text)
    }

    const Links = (props: { filename: string }) => (
      <FileLinks
        filename={props.filename}
        labels={{ insert: $('links.insert'), copy: $('links.copy'), filename: $('links.filename') }}
        onCopy={(text) => void copy(text)}
        onInsert={options.editor ? insert : undefined}
      />
    )

    /** Status, links and warning actions of a single selected file */
    const SingleInfo = (props: { item: QuickUploadQueueItem }) => {
      const item = props.item
      const s = item.state
      return (
        <>
          <Preview item={item} />
          <div class="ipe-quick-upload__meta">
            {'file' in item ? (
              <>
                <span>{formatFileSize(item.file.size)}</span>
                <span>{item.file.type || $('unknownType')}</span>
              </>
            ) : (
              <span>{$('remote.source', { host: new URL(item.url).hostname })}</span>
            )}
            <Show when={s().fileUrl}>
              <a href={s().fileUrl} target="_blank" rel="noopener noreferrer">
                {$('openFileUrl')}
              </a>
              <a href={s().pageUrl} target="_blank" rel="noopener noreferrer">
                {$('openFilePage')}
              </a>
            </Show>
          </div>
          <Show when={s().status === 'success' || s().status === 'pending'}>
            <Links filename={s().filename} />
          </Show>
          <Show when={clashing().has(item.id)}>
            <Alert type="warning">{$('duplicateName')}</Alert>
          </Show>
          <Show when={s().status === 'warning'}>
            <Alert type="warning" title={$('warning.title')}>
              <p class="ipe-quick-upload__message">{s().message}</p>
              <div class="ipe-quick-upload__warning-actions">
                <button
                  type="button"
                  class="ipe-modal-btn ipe-is-danger"
                  disabled={uploading()}
                  onClick={() => void resolveWarning(item, true)}
                >
                  {$('warning.uploadAnyway')}
                </button>
                <button
                  type="button"
                  class="ipe-modal-btn ipe-is-primary"
                  disabled={
                    uploading() ||
                    clashing().has(item.id) ||
                    fileTitleKey(s().filename) === fileTitleKey(s().warnedFilename ?? '')
                  }
                  onClick={() => void resolveWarning(item, false)}
                >
                  {$('warning.uploadRenamed')}
                </button>
              </div>
            </Alert>
          </Show>
          <Show when={s().status !== 'warning' && s().message}>
            <Alert type={s().status === 'error' ? 'error' : 'info'} title={statusLabel(item)}>
              <p class="ipe-quick-upload__message">{s().message}</p>
            </Alert>
          </Show>
        </>
      )
    }

    const Editor = () => {
      const locked = () => editable().length === 0
      const disabled = () => uploading() || locked()
      return (
        <Show
          when={selectedItems().length > 0}
          fallback={<p class="ipe-quick-upload__hint">{$('noSelection')}</p>}
        >
          <Show
            when={selectedItems().length === 1 ? selectedItems()[0] : undefined}
            keyed
            fallback={
              <h4 class="ipe-quick-upload__editing">
                {$('editing', { count: selectedItems().length })}
              </h4>
            }
          >
            {(item: QuickUploadQueueItem) => (
              <>
                <SingleInfo item={item} />
                <Field label={$('targetFilename')} for={`${idPrefix}-filename`}>
                  <input
                    id={`${idPrefix}-filename`}
                    type="text"
                    value={item.state().filename}
                    disabled={uploading() || isLocked(item)}
                    onInput={(e) => item.update({ filename: e.currentTarget.value })}
                  />
                </Field>
              </>
            )}
          </Show>
          <Show when={selectedItems().length > 1}>
            <Field
              label={$('renamePattern')}
              for={`${idPrefix}-pattern`}
              help={$('renamePatternHelp')}
            >
              <div class="ipe-quick-upload__pattern">
                <input
                  id={`${idPrefix}-pattern`}
                  type="text"
                  value={pattern()}
                  disabled={disabled()}
                  onInput={(e) => setPattern(e.currentTarget.value)}
                />
                <button
                  type="button"
                  class="ipe-modal-btn"
                  disabled={disabled()}
                  onClick={applyPattern}
                >
                  {$('apply')}
                </button>
              </div>
              <ol class="ipe-quick-upload__pattern-preview">
                <For each={patternPreview().slice(0, 5)}>{(name) => <li>{name}</li>}</For>
                <Show when={patternPreview().length > 5}>
                  <li class="ipe-quick-upload__more">…</li>
                </Show>
              </ol>
            </Field>
          </Show>
          <Show when={licenses().length > 0}>
            <Field label={$('licensing')} for={`${idPrefix}-license`}>
              <select
                id={`${idPrefix}-license`}
                disabled={disabled()}
                onChange={(e) => setField('license', e.currentTarget.value)}
              >
                <Show when={shared('license') === null}>
                  <option value="" disabled hidden selected>
                    {$('multipleValues')}
                  </option>
                </Show>
                <option value="" selected={shared('license') === ''}>
                  {$('noLicense')}
                </option>
                <For each={licenses()}>
                  {(opt) => (
                    <option
                      value={opt.value}
                      disabled={opt.disabled}
                      selected={!opt.disabled && shared('license') === opt.value}
                    >
                      {' '.repeat(opt.depth * 2)}
                      {opt.label}
                    </option>
                  )}
                </For>
              </select>
            </Field>
          </Show>
          <Field label={$('description')} for={`${idPrefix}-description`}>
            <textarea
              id={`${idPrefix}-description`}
              class={editFont.class}
              style={{ 'font-family': editFont.fontFamily }}
              placeholder={
                shared('description') === null ? $('multipleValues') : $('descriptionPlaceholder')
              }
              disabled={disabled()}
              value={shared('description') ?? ''}
              onInput={(e) => setField('description', e.currentTarget.value)}
            />
          </Field>
        </Show>
      )
    }

    // ----- My recent uploads -----
    const [mode, setMode] = createSignal<'upload' | 'recent'>('upload')
    const [recent, setRecent] = createSignal<{
      files: QuickUploadRecentFile[]
      next?: Record<string, string>
      loading: boolean
      error?: string
    }>({ files: [], loading: false })
    const [recentSelected, setRecentSelected] = createSignal<string>()
    let recentRequest = 0
    /** First page (a refresh keeps the old list on screen until it lands), or the next one */
    const loadRecent = async (more = false) => {
      const id = ++recentRequest
      const before = recent()
      setRecent({ ...before, loading: true, error: undefined })
      try {
        const page = await this.ctx.quickUpload.getRecentUploads({
          continue: more ? before.next : undefined,
        })
        if (id !== recentRequest) return
        const files = more ? [...before.files, ...page.files] : page.files
        this.recentCache = { files, next: page.continue }
        setRecent({ ...this.recentCache, loading: false })
      } catch (error) {
        if (id !== recentRequest) return
        const message = error instanceof Error ? error.message : String(error)
        setRecent({ ...before, loading: false, error: message })
      }
    }
    const showMode = (next: 'upload' | 'recent') => {
      setMode(next)
      if (next !== 'recent') return
      // The cache already has this page's uploads (optimistic update): no request
      if (this.recentCache) setRecent({ ...this.recentCache, loading: false })
      else void loadRecent()
    }

    const RecentCard = (props: { file: QuickUploadRecentFile }) => (
      <FileCard
        name={props.file.filename}
        thumb={props.file.thumbUrl}
        meta={formatTime(props.file.timestamp)}
        selected={recentSelected() === props.file.filename}
        onClick={() => setRecentSelected(props.file.filename)}
      />
    )

    const RecentDetail = () => (
      <Show
        when={recent().files.find((f) => f.filename === recentSelected())}
        keyed
        fallback={<p class="ipe-quick-upload__hint">{$('recent.hint')}</p>}
      >
        {(file: QuickUploadRecentFile) => (
          <>
            <div class="ipe-quick-upload__preview">
              <FileThumb name={file.filename} src={file.thumbUrl} alt={file.filename} />
            </div>
            <strong class="ipe-quick-upload__filename">{file.filename}</strong>
            <div class="ipe-quick-upload__meta">
              <span>{formatFileSize(file.size)}</span>
              <span>{formatTime(file.timestamp)}</span>
              <a href={file.fileUrl} target="_blank" rel="noopener noreferrer">
                {$('openFileUrl')}
              </a>
              <a href={file.pageUrl} target="_blank" rel="noopener noreferrer">
                {$('openFilePage')}
              </a>
            </div>
            <Links filename={file.filename} />
          </>
        )}
      </Show>
    )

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
            if (!files.length) return
            setMode('upload')
            addFiles(files)
          }}
          data-mode={mode()}
        >
          {slots.notices}
          <Tabs
            class="ipe-quick-upload__modes"
            value={mode()}
            onChange={showMode}
            items={[
              { value: 'upload', label: $('view.upload') },
              { value: 'recent', label: $('view.recent') },
            ]}
          />
          <input
            type="file"
            multiple
            hidden
            accept={accept}
            ref={(el) => (fileInput = el)}
            onChange={(e) => {
              addFiles(Array.from(e.currentTarget.files || []))
              e.currentTarget.value = ''
            }}
          />
          <div class="ipe-quick-upload__pane" hidden={mode() !== 'upload'}>
            <div class="ipe-quick-upload__layout">
              <section class="ipe-quick-upload__files">
                <Show when={items().length > 0}>
                  <div class="ipe-quick-upload__toolbar">
                    <button type="button" class="ipe-modal-btn ipe-is-text" onClick={toggleAll}>
                      {allSelected() ? $('selectNone') : $('selectAll')}
                    </button>
                    <span class="ipe-quick-upload__muted">
                      {$('selection', { selected: selection().size, count: items().length })}
                    </span>
                  </div>
                </Show>
                <FileGrid>
                  <For each={items()}>{(item) => <Card item={item} />}</For>
                  <FileCardAdd
                    icon={<IconUpload />}
                    disabled={uploading()}
                    onClick={() => fileInput?.click()}
                    label={
                      presetName()
                        ? $('presetHint', { filename: presetName() })
                        : items().length
                          ? $('addFiles')
                          : $('dropHint')
                    }
                  />
                </FileGrid>
                <Show when={canAddUrl()}>
                  <details class="ipe-quick-upload__remote">
                    <summary>{$('remote.add')}</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        addUrl()
                      }}
                    >
                      <Field label={$('remote.address')} for={`${idPrefix}-url`}>
                        <input
                          id={`${idPrefix}-url`}
                          type="url"
                          required
                          disabled={uploading()}
                          value={urlText()}
                          onInput={(e) => {
                            setUrlText(e.currentTarget.value)
                            setUrlError('')
                          }}
                        />
                      </Field>
                      <Show when={!presetName()}>
                        <Field label={$('targetFilename')} for={`${idPrefix}-url-filename`}>
                          <input
                            id={`${idPrefix}-url-filename`}
                            type="text"
                            disabled={uploading()}
                            placeholder={parsedUrl()?.suggestedName}
                            value={urlFilename()}
                            onInput={(e) => {
                              setUrlFilename(e.currentTarget.value)
                              setUrlError('')
                            }}
                          />
                        </Field>
                      </Show>
                      <button class="ipe-modal-btn" type="submit" disabled={uploading()}>
                        {$('remote.queue')}
                      </button>
                      <Show when={urlError()}>
                        <Alert type="warning">{urlError()}</Alert>
                      </Show>
                    </form>
                  </details>
                </Show>
              </section>
              <section class="ipe-quick-upload__editor">
                <Editor />
                {slots.fileFields}
              </section>
            </div>
            <div class="ipe-quick-upload__footer">
              <Field label={$('summary')} for={`${idPrefix}-summary`}>
                <input
                  id={`${idPrefix}-summary`}
                  type="text"
                  disabled={uploading()}
                  value={summary()}
                  onInput={(e) => setSummary(e.currentTarget.value)}
                />
              </Field>
              <Show when={progress().total > 0}>
                <div class="ipe-quick-upload__progress">
                  <ProgressBar progress={(progress().done / progress().total) * 100} />
                  <span class="ipe-quick-upload__muted">
                    {progress().done}/{progress().total}
                  </span>
                </div>
              </Show>
              {slots.footer}
            </div>
          </div>
          <div class="ipe-quick-upload__pane" hidden={mode() !== 'recent'}>
            <div class="ipe-quick-upload__layout">
              <section class="ipe-quick-upload__files">
                <Show when={recent().error}>
                  <Alert type="error" title={$('recent.failed')}>
                    {recent().error}
                  </Alert>
                </Show>
                <Show when={!recent().loading && !recent().error && !recent().files.length}>
                  <p class="ipe-quick-upload__hint">{$('recent.empty')}</p>
                </Show>
                <FileGrid>
                  <For each={recent().files}>{(file) => <RecentCard file={file} />}</For>
                </FileGrid>
                <Show when={recent().loading}>
                  <ProgressBar />
                </Show>
                <Show when={!recent().loading && recent().next}>
                  <button
                    type="button"
                    class="ipe-modal-btn ipe-quick-upload__more"
                    onClick={() => void loadRecent(true)}
                  >
                    {$('recent.loadMore')}
                  </button>
                </Show>
              </section>
              <section class="ipe-quick-upload__editor">
                <RecentDetail />
              </section>
            </div>
          </div>
        </section>
      ),
      modal
    )

    const mainLabel = modalNode(
      () => (
        <>
          {uploading()
            ? pauseRequested()
              ? $('button.pausing')
              : $('button.pause')
            : uploadableCount()
              ? $('button.upload', { count: uploadableCount() })
              : $('button.upload')}
        </>
      ),
      modal
    )

    modal.setContent(content)
    // Like Quick Edit: the actions on the left, cancel on the right; each mode shows only its own
    modal.setButtons([
      {
        label: mainLabel,
        className: 'ipe-is-primary ipe-quick-upload__action',
        side: 'left',
        method: () => {
          if (uploading()) setPauseRequested(true)
          else void run()
        },
      },
      {
        label: $('button.clear'),
        className: 'ipe-quick-upload__action',
        side: 'left',
        method: () => {
          if (!uploading()) clearAll()
        },
      },
      {
        label: $('recent.refresh'),
        className: 'ipe-quick-upload__recent-action',
        side: 'left',
        method: () => {
          if (!recent().loading) void loadRecent()
        },
      },
      {
        label: this.ctx.$('std.cancel'),
        className: 'ipe-is-danger ipe-is-text',
        side: 'right',
        method: () => modal.close(),
      },
    ])
    modal.setOptions({
      beforeClose: () => {
        if (!uploading()) return true
        this.notify('warning', $('inProgress.title'), $('inProgress.content'))
        return false
      },
    })

    const localItems = createMemo(() =>
      items().filter((item): item is QuickUploadItem => 'file' in item)
    )
    const view: QuickUploadView = {
      modal,
      target,
      root,
      slots,
      items: localItems,
      queueItems: items,
      editableSelection: editable,
      addFiles,
    }
    // Destroy, not Close: disposing the plugin destroys the window without closing it
    modal.on(modal.Event.Destroy, () => {
      for (const id of [...objectUrls.keys()]) revoke(id)
      this.ctx.emit('quick-upload-ui/closed', view)
    })

    this.ctx.quickUpload
      .getLicenses()
      .then((data) => {
        setLicenses(data.options)
        // Files added before the list arrived start without a license
        const license = defaultLicense()
        if (!license) return
        for (const it of items()) {
          if (!isLocked(it) && !it.state().license) it.update({ license })
        }
      })
      .catch((e) => this.ctx.logger('QUICK_UPLOAD_UI').warn('Failed to fetch upload licenses', e))

    if (this.ctx.quickUpload.prefs.get('allowUrlUploads')) {
      const allowed = this.canUploadByUrl(target)
      if (typeof allowed === 'boolean') setCanAddUrl(allowed)
      else {
        void allowed.then((value) => {
          if (!modal.isDestroyed) setCanAddUrl(value)
        })
      }
    }

    if (options.files?.length) addFiles(options.files)
    // A preset name waits for its file: open the picker (browsers may block it without a click)
    else if (options.filename) fileInput?.click()
    this.ctx.emit('quick-upload-ui/opened', view)
    return view
  }
}

export default QuickUploadUIService
