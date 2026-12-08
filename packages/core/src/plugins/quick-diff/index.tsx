import {
  Service,
  z,
  type CompareOptions,
  type CompareResult,
  type InPageEdit,
} from '@inpageedit/engine'
import type { IPEModalOptions } from '@inpageedit/modal'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { Notice } from '../../ui/Notice'
import { ProgressBar } from '../../ui/ProgressBar'
import { IconQuickDiff } from '../../ui/icons'
import { onKeyCombo } from '../../utils/key-combo'
import { withLocales } from '../../utils/locales'
import { DiffTable } from './components/DiffTable'
import en from './locales/en.json'

/** Unique ids for the buttons added to quick-edit windows */
let buttonSerial = 0

export interface QuickDiffOpenOptions {
  /** Show the result in this window (e.g. the previous diff) instead of a new one */
  modal?: CustomIPEModal
  /** Options for a newly created window */
  modalOptions?: Partial<IPEModalOptions>
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickDiffUI: QuickDiffUIService
  }
  interface Events {
    /** The diff window shows the comparison */
    'quick-diff-ui/loaded'(payload: {
      modal: CustomIPEModal
      options: Partial<CompareOptions>
      compare: CompareResult
    }): void
  }
}

const Preferences = z.object({
  keyshortcut: z.string().default('ctrl-d'),
})

/** Render a Solid tree into a detached element, disposed with the modal. */
function node(code: () => JSX.Element, modal: CustomIPEModal): HTMLElement {
  const el = document.createElement('div')
  el.style.display = 'contents'
  const dispose = render(code, el)
  modal.on(modal.Event.Destroy, () => void dispose())
  return el
}

export class QuickDiffUIService extends Service {
  static inject = [
    'quickDiff',
    'modal',
    'wiki',
    'currentPage',
    'resourceLoader',
    'dom',
    'preferences',
    'i18n',
  ]

  readonly prefs
  private diffStyles?: Promise<unknown>
  /** Opens quick edit for a revision while the quick-edit UI is available */
  private openQuickEdit?: (revid: number) => void
  /** The quick-edit font preference, which the diff follows like MediaWiki's own diff */
  private editFont?: () => { class: string; fontFamily?: string }

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickDiffUI', true)
    ctx.i18n.define(
      'quickDiffUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('quickDiffUI', {
      schema: Preferences,
      form: {
        category: 'editor',
        index: 3,
        title: '.prefs.title',
        fields: [{ key: 'keyshortcut', type: 'keyshortcut', label: '.prefs.keyshortcut' }],
      },
    })
    ctx.inject(['quickEditUI'], (ctx) => {
      ctx.effect(() => {
        this.openQuickEdit = (revid) => void ctx.quickEditUI.open({ revision: revid })
        this.editFont = () => ctx.quickEditUI.editFont()
        return () => {
          this.openQuickEdit = undefined
          this.editFont = undefined
        }
      })
      ctx.on('quick-edit-ui/opened', (view) => this.attachToQuickEdit(ctx, view))
      ctx.on('quick-edit-ui/conflict', (view, { text }) => this.showConflict(view, text))
    })
    if (this.ctx.currentPage.action === 'history') this.attachToHistoryPage()
  }

  private $(key: string, params?: Record<string, unknown>) {
    return this.ctx.$(`quickDiffUI.${key}`, params)
  }

  /** MediaWiki's diff table styles, from load.php of this wiki */
  private loadDiffStyles() {
    if (this.diffStyles) return this.diffStyles
    const params = new URLSearchParams({ modules: 'mediawiki.diff.styles', only: 'styles' })
    const skin = this.ctx.currentPage.pageContext.skin
    if (typeof skin === 'string') params.set('skin', skin)
    this.diffStyles = this.ctx.resourceLoader
      .loadStyle(`${this.ctx.wiki.getScriptUrl('load')}?${params}`)
      .catch(() => {
        this.diffStyles = undefined
      })
    return this.diffStyles
  }

  /**
   * Compare revisions or texts (any `action=compare` parameters) and show the result in a
   * window. Returns the window at once; it fills in when the comparison is loaded.
   *
   * @example ctx.quickDiffUI.open({ fromrev: 123, torev: 456 })
   * @example ctx.quickDiffUI.open({ fromrev: 123, torelative: 'prev' })
   */
  open(compare: Partial<CompareOptions>, options: QuickDiffOpenOptions = {}): CustomIPEModal {
    let modal = options.modal
    if (!modal || modal.isDestroyed) {
      modal = this.ctx.modal
        .createObject({
          title: this.$('loading'),
          content: '',
          className: 'quick-diff',
          center: false,
          ...options.modalOptions,
        })
        .init()
    } else {
      modal.removeButton('*')
      modal.setTitle(this.$('loading'))
    }
    const target = modal
    target.setContent(
      node(
        () => (
          <section
            style={{
              height: '70vh',
              display: 'flex',
              'justify-content': 'center',
              'align-items': 'center',
            }}
          >
            <ProgressBar />
          </section>
        ),
        target
      )
    )
    target.show()
    target.bringToFront()
    void this.loadDiffStyles()

    this.ctx.quickDiff
      .compare(compare)
      .then((data) => {
        if (target.isDestroyed) return
        this.renderResult(target, compare, data, options)
      })
      .catch((error) => {
        if (target.isDestroyed) return
        target.setTitle(this.$('differences'))
        target.setContent(
          node(
            () => (
              <Notice title={this.$('failed')} type="error">
                <pre>{error instanceof Error ? error.message : String(error)}</pre>
              </Notice>
            ),
            target
          )
        )
      })

    return target
  }

  private renderResult(
    modal: CustomIPEModal,
    compare: Partial<CompareOptions>,
    data: CompareResult,
    options: QuickDiffOpenOptions
  ) {
    const fromIsText = compare.fromtext !== undefined
    const toIsText = compare.totext !== undefined
    const side = (title?: string, revid?: number, isText?: boolean) =>
      `${title}${revid && !isText ? ` (${revid})` : ''}`
    modal.setTitle(
      data.fromtitle && data.totitle
        ? `${side(data.fromtitle, data.fromrevid, fromIsText)} ⇔ ${side(data.totitle, data.torevid, toIsText)}`
        : this.$('differences')
    )
    modal.setContent(
      node(
        () => (
          <section style={{ 'min-height': '70vh' }}>
            <DiffTable
              ctx={this.ctx}
              data={data}
              fromIsText={fromIsText}
              toIsText={toIsText}
              font={this.editFont?.()}
              onNavigate={(fromrev, torev) => this.open({ fromrev, torev }, { ...options, modal })}
              onEdit={this.openQuickEdit && ((revid) => this.openQuickEdit?.(revid))}
            />
          </section>
        ),
        modal
      )
    )
    if (data.fromrevid && data.torevid && !fromIsText && !toIsText) {
      modal.addButton({
        label: this.$('originalComparePage'),
        side: 'right',
        method: () => {
          location.href = this.ctx.wiki.getUrl('', { oldid: data.fromrevid, diff: data.torevid })
        },
      })
    }
    this.ctx.emit('quick-diff-ui/loaded', { modal, options: compare, compare: data })
  }

  /** Diff button and shortcut in the quick-edit window: saved text ⇔ text being edited */
  private attachToQuickEdit(ctx: InPageEdit, view: QuickEditView) {
    const { session } = view
    // Nothing to compare against when creating a page or appending a section
    if (session.page.isNew || session.target.section === 'new') return
    const dispose = ctx.effect(() => {
      let diffModal: CustomIPEModal | undefined
      const diff = () => {
        const fromtext = view.session.originalText
        const totext = view.getText()
        if (fromtext === totext) {
          this.ctx.modal.notify('info', {
            title: this.$('quickDiff'),
            content: this.$('noChanges'),
          })
          return
        }
        const title = view.session.page.title
        diffModal = this.open(
          { fromtitle: title, fromtext, totitle: title, totext, topst: true },
          { modal: diffModal, modalOptions: { backdrop: false, draggable: true } }
        )
      }
      const buttonId = `ipe-quick-diff__quick-edit-button-${++buttonSerial}`
      view.modal.addButton({
        id: buttonId,
        side: 'left',
        className: 'ipe-quick-diff__quick-edit-button',
        label: this.$('diff'),
        method: diff,
      })
      const offKey = onKeyCombo(view.modal.get$window(), this.prefs.get('keyshortcut'), diff)
      return () => {
        offKey()
        view.modal.removeButton(buttonId)
        diffModal?.destroy()
      }
    })
    view.modal.on(view.modal.Event.Close, () => void dispose())
  }

  /**
   * After an edit conflict the session holds the latest version: show what saving the
   * user's text would change in it, including edits by others it would remove.
   */
  private showConflict(view: QuickEditView, text: string) {
    const { session } = view
    // Deleted meanwhile, or appending a new section
    if (session.page.isNew || session.target.section === 'new') return
    if (session.originalText === text) return
    const title = session.page.title
    const modal = this.open(
      {
        fromtitle: title,
        fromtext: session.originalText,
        totitle: title,
        totext: text,
        topst: true,
      },
      { modalOptions: { backdrop: false, draggable: true } }
    )
    view.modal.on(view.modal.Event.Close, () => void modal.destroy())
  }

  /** "Quick Diff" next to MediaWiki's "Compare selected revisions" buttons */
  private attachToHistoryPage() {
    const attach = () => {
      const form = document.querySelector<HTMLFormElement>('#mw-history-compare')
      if (!form) return
      form.querySelectorAll('.mw-history-compareselectedversions-button').forEach((el) => {
        this.ctx.mount(
          el,
          () => (
            <button
              type="button"
              class="cdx-button ipe-quick-diff-history"
              onClick={(e) => {
                e.preventDefault()
                const data = new FormData(form)
                const fromrev = Number(data.get('oldid')) || 0
                const torev = Number(data.get('diff')) || 0
                if (!fromrev || !torev) {
                  this.ctx.modal.notify('warning', { content: this.$('historyMissing') })
                  return
                }
                this.open({ fromrev, torev })
              }}
            >
              {this.$('quickDiff')}
            </button>
          ),
          'after'
        )
      })
    }
    if (document.readyState !== 'loading') return attach()
    this.ctx.effect(() => {
      document.addEventListener('DOMContentLoaded', attach, { once: true })
      return () => document.removeEventListener('DOMContentLoaded', attach)
    })
  }

  /**
   * A link that opens the diff, for page content (e.g. next to diff links).
   * The compare parameters are also kept in its `data-*` attributes.
   */
  createLink(compare: Partial<CompareOptions>, options: { label?: string; icon?: boolean } = {}) {
    const a = document.createElement('a')
    a.href = '#ipe://quick-diff/'
    a.className = 'ipe-quick-diff'
    a.style.userSelect = 'none'
    a.style.marginLeft = '0.2em'
    for (const [k, v] of Object.entries(compare)) if (v !== undefined) a.dataset[k] = String(v)
    a.addEventListener('click', (e) => {
      e.preventDefault()
      this.open(compare)
    })
    const label = options.label ?? this.$('quickDiff')
    render(() => [options.icon === false ? null : <IconQuickDiff class="ipe-icon" />, label], a)
    return a
  }
}

export default QuickDiffUIService
