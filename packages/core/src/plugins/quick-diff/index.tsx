import {
  Service,
  Schema,
  type CompareOptions,
  type CompareResult,
  type InPageEdit,
} from '@inpageedit/engine'
import type { IPEModalOptions } from '@inpageedit/modal'
import { render } from '@solidjs/web'
import { createSignal, Show } from 'solid-js'
import type { CustomIPEModal } from '../../services/modal'
import type { QuickEditView } from '../quick-edit'
import { Alert } from '../../ui/Alert'
import { modalNode } from '../../ui/modal-content'
import { ProgressBar } from '../../ui/ProgressBar'
import { IconQuickDiff } from '../../ui/icons'
import { onKeyCombo } from '../../utils/key-combo'
import { withLocales } from '../../utils/locales'
import { DiffTable } from './components/DiffTable'
import { compareDiffLayout, type DiffComparison, type DiffLayout } from './layout'
import en from './locales/en.json'

/** Unique ids for the buttons added to quick-edit windows */
let buttonSerial = 0

export interface QuickDiffOpenOptions {
  /** Show the result in this window (e.g. the previous diff) instead of a new one */
  modal?: CustomIPEModal
  /** Options for a newly created window */
  modalOptions?: Partial<IPEModalOptions>
}

export interface QuickDiffBeforeRenderPayload {
  requestedLayout: DiffLayout
  result: Omit<DiffComparison, 'inlineOptionRejected'>
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickDiffUI: QuickDiffUIService
  }
  interface Events {
    /** Replace the result that will be rendered, without changing the API response. */
    'quick-diff-ui/before-render'(payload: QuickDiffBeforeRenderPayload): void | Promise<void>
    /** The diff window shows the comparison */
    'quick-diff-ui/loaded'(payload: {
      modal: CustomIPEModal
      options: Partial<CompareOptions>
      compare: CompareResult
    }): void
  }
}

const Preferences = Schema.object({
  keyshortcut: Schema.string().default('mod-d'),
  layout: Schema.union(['preferences', 'table', 'inline']).default('preferences'),
})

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
  /** MediaWiki's diff table styles, from load.php of this wiki */
  private readonly loadDiffStyles: () => Promise<unknown>
  /** The latest request of each window; a reused window shows only its latest response */
  private readonly requests = new WeakMap<CustomIPEModal, object>()
  private nativeInline = true

  /** Bumped when the messages change, so labels rendered outside a modal re-translate */
  private languageVersion: () => number
  private setLanguageVersion: (update: (v: number) => number) => void

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickDiffUI', true)
    ;[this.languageVersion, this.setLanguageVersion] = createSignal(0)
    ctx.on('i18n/changed', () => this.setLanguageVersion((v) => v + 1))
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
        fields: [
          { key: 'keyshortcut', type: 'keyshortcut', label: '.prefs.keyshortcut' },
          {
            key: 'layout',
            type: 'select',
            label: '.layout.label',
            optionLabels: {
              preferences: '.layout.preferences',
              table: '.layout.table',
              inline: '.layout.inline',
            },
          },
        ],
      },
    })
    // Loaded through this service's own ctx: `this.ctx` in a method is the caller's ctx, and the
    // resource loader removes the stylesheet when that ctx is disposed, while the cache would
    // still say it is loaded.
    let diffStyles: Promise<unknown> | undefined
    this.loadDiffStyles = () => {
      if (diffStyles) return diffStyles
      const params = new URLSearchParams({ modules: 'mediawiki.diff.styles', only: 'styles' })
      const skin = ctx.currentPage.pageContext.skin
      if (typeof skin === 'string') params.set('skin', skin)
      diffStyles = ctx.resourceLoader
        .loadStyle(`${ctx.wiki.getScriptUrl('load')}?${params}`)
        .catch(() => {
          diffStyles = undefined
        })
      return diffStyles
    }
    ctx.inject(['quickEditUI'], (ctx) => {
      ctx.on('quick-edit-ui/opened', (view) => this.attachToQuickEdit(ctx, view))
      ctx.on('quick-edit-ui/conflict', (view, { text }) => this.showConflict(view, text))
    })
    if (this.ctx.currentPage.action === 'history') this.attachToHistoryPage()
  }

  private $(key: string, params?: Record<string, unknown>) {
    return this.ctx.$(`quickDiffUI.${key}`, params)
  }

  private preferredLayout(): DiffLayout {
    const layout = this.prefs.get('layout')
    if (layout !== 'preferences') return layout
    return this.ctx.wiki.userOptions?.['diff-type'] === 'inline' ? 'inline' : 'table'
  }

  private async loadComparison(compare: Partial<CompareOptions>) {
    const preference = this.preferredLayout()
    const requestedLayout: DiffLayout =
      (compare.difftype ?? preference) === 'inline' ? 'inline' : 'table'
    const { inlineOptionRejected, ...result } = await compareDiffLayout(
      (options) => this.ctx.quickDiff.compare(options),
      compare,
      preference,
      this.nativeInline
    )
    if (inlineOptionRejected) this.nativeInline = false

    const payload: QuickDiffBeforeRenderPayload = {
      requestedLayout,
      result: { ...result, data: { ...result.data }, options: { ...result.options } },
    }
    try {
      await this.ctx.serial('quick-diff-ui/before-render', payload)
      return payload.result
    } catch (error) {
      this.ctx.logger('QUICK_DIFF').warn('Before-render hook failed', error)
      return result
    }
  }

  private rememberLayout(layout: DiffLayout) {
    void this.prefs.set('layout', layout).catch(() => {})
  }

  private layoutPicker(result: DiffComparison, change: (layout: DiffLayout) => void) {
    return (
      <div class="ipe-diff-layout">
        <label>
          <input
            class="ipe-diff-layout__switch"
            type="checkbox"
            role="switch"
            checked={result.layout === 'inline'}
            onChange={(event) => change(event.currentTarget.checked ? 'inline' : 'table')}
          />
          {this.$('layout.inline')}
        </label>
        <Show when={result.inlineUnavailable}>
          <span role="status">{this.$('layout.unavailable')}</span>
        </Show>
      </div>
    )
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
          className: 'ipe-quick-diff',
          center: false,
          narrowFullscreen: true,
          ...options.modalOptions,
        })
        .init()
    } else {
      modal.removeButton('*')
      modal.setTitle(this.$('loading'))
    }
    const target = modal
    const request = {}
    this.requests.set(target, request)
    const isStale = () => target.isDestroyed || this.requests.get(target) !== request
    target.setContent(
      modalNode(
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

    this.loadComparison(compare)
      .then((result) => {
        if (isStale()) return
        this.renderResult(target, compare, result, options)
      })
      .catch((error) => {
        if (isStale()) return
        target.setTitle(this.$('differences'))
        target.setContent(
          modalNode(
            () => (
              <Alert title={this.$('failed')} type="error">
                <pre>{error instanceof Error ? error.message : String(error)}</pre>
              </Alert>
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
    result: DiffComparison,
    options: QuickDiffOpenOptions
  ) {
    const { data, layout } = result
    const fromIsText = compare.fromtext !== undefined
    const toIsText = compare.totext !== undefined
    // Revisions and both titles are in the table header; the window title only names the page
    modal.setTitle(
      data.fromtitle && data.fromtitle === data.totitle
        ? modalNode(
            () => [
              this.$('differences'),
              ': ',
              <span class="ipe-title-page">{data.totitle}</span>,
            ],
            modal
          )
        : this.$('differences')
    )
    const quickEditUI = this.ctx.get('quickEditUI')
    modal.setContent(
      modalNode(
        () => (
          <section style={{ 'min-height': '70vh' }}>
            {this.layoutPicker(result, (difftype) => {
              this.rememberLayout(difftype)
              this.open({ ...compare, difftype }, { ...options, modal })
            })}
            <DiffTable
              layout={layout}
              ctx={this.ctx}
              data={data}
              fromIsText={fromIsText}
              toIsText={toIsText}
              font={quickEditUI?.editFont()}
              onNavigate={(fromrev, torev) =>
                this.open({ fromrev, torev, difftype: layout }, { ...options, modal })
              }
              onEdit={quickEditUI && ((revid) => void quickEditUI.open({ revision: revid }))}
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
    this.ctx.emit('quick-diff-ui/loaded', { modal, options: result.options, compare: data })
  }

  /** Diff button and shortcut in the quick-edit window: saved text ⇔ text being edited */
  /** "Diff" tab of a quick-edit window (saved text ⇔ text being edited), button and shortcut */
  private attachToQuickEdit(ctx: InPageEdit, view: QuickEditView) {
    const { session } = view
    // Nothing to compare against when creating a page or appending a section
    if (session.page.isNew || session.target.section === 'new') return
    const dispose = ctx.effect(() => {
      type State =
        | { status: 'loading' | 'same' }
        | { status: 'done'; result: DiffComparison }
        | { status: 'failed'; error: unknown }
      let setState!: (state: State) => void
      /** Texts of the diff shown or loading; the same pair is not compared again */
      let shown: string | undefined
      let request = {}
      const quickEditUI = this.ctx.get('quickEditUI')

      const activate = (layout = this.preferredLayout(), force = false) => {
        const fromtext = view.session.originalText
        const totext = view.getText()
        const pair = `${layout}\u0000${fromtext}\u0000${totext}`
        if (!force && pair === shown) return
        shown = pair
        const current = (request = {})
        if (fromtext === totext) return setState({ status: 'same' })
        setState({ status: 'loading' })
        void this.loadDiffStyles()
        const title = view.session.page.title
        this.loadComparison({
          fromtitle: title,
          fromtext,
          totitle: title,
          totext,
          topst: true,
          difftype: layout,
        })
          .then((result) => {
            if (current !== request || view.modal.isDestroyed) return
            setState({ status: 'done', result })
            this.ctx.emit('quick-diff-ui/loaded', {
              modal: view.modal,
              options: result.options,
              compare: result.data,
            })
          })
          .catch((error) => {
            if (current !== request || view.modal.isDestroyed) return
            shown = undefined
            setState({ status: 'failed', error })
          })
      }

      const removeTab = view.addTab({
        name: 'diff',
        label: () => this.$('diff'),
        index: 20,
        render: (container) =>
          render(() => {
            const [state, set] = createSignal<State>({ status: 'loading' })
            setState = set
            return (
              <section class="ipe-quick-diff__tab">
                <Show when={state().status === 'loading'}>
                  <ProgressBar />
                </Show>
                <Show when={state().status === 'same'}>
                  <p class="ipe-quick-diff__same">{this.$('noChanges')}</p>
                </Show>
                <Show when={state().status === 'done' && (state() as { result: DiffComparison })}>
                  {(done) => (
                    <>
                      {this.layoutPicker(done().result, (layout) => {
                        this.rememberLayout(layout)
                        activate(layout, true)
                      })}
                      <DiffTable
                        ctx={this.ctx}
                        data={done().result.data}
                        layout={done().result.layout}
                        fromIsText
                        toIsText
                        font={quickEditUI?.editFont()}
                        onNavigate={(fromrev, torev) => this.open({ fromrev, torev })}
                        onEdit={
                          quickEditUI && ((revid) => void quickEditUI.open({ revision: revid }))
                        }
                      />
                    </>
                  )}
                </Show>
                <Show when={state().status === 'failed' && (state() as { error: unknown })}>
                  {(failed) => (
                    <Alert title={this.$('failed')} type="error">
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
        onActivate: () => activate(),
      })
      const diff = () => view.activateTab('diff')
      const buttonId = `ipe-quick-diff__quick-edit-button-${++buttonSerial}`
      view.modal.addButton({
        id: buttonId,
        side: 'left',
        className: 'ipe-quick-diff__quick-edit-button',
        label: this.$('diff'),
        method: diff,
      })
      // The shortcut toggles: pressed on its own tab it returns to the editor
      const offKey = onKeyCombo(view.modal.get$window(), this.prefs.get('keyshortcut'), () =>
        view.activeTab() === 'diff' ? view.activateTab('edit') : diff()
      )
      return () => {
        request = {}
        offKey()
        view.modal.removeButton(buttonId)
        removeTab()
      }
    })
    view.modal.on(view.modal.Event.Destroy, () => void dispose())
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
    view.modal.on(view.modal.Event.Destroy, () => void modal.destroy())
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
            <span class="ipe-ui ipe-quick-diff-history">
              <button
                type="button"
                class="ipe-modal-btn"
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
                {(this.languageVersion(), this.$('quickDiff'))}
              </button>
            </span>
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
    a.className = 'ipe-page-link ipe-quick-diff-link'
    for (const [k, v] of Object.entries(compare)) if (v !== undefined) a.dataset[k] = String(v)
    a.addEventListener('click', (e) => {
      e.preventDefault()
      this.open(compare)
    })
    // A function child, re-run when a locale loaded later fires i18n/changed: the render function
    // itself runs once
    render(
      () => [
        options.icon === false ? null : <IconQuickDiff class="ipe-icon" />,
        () => (this.languageVersion(), options.label ?? this.$('quickDiff')),
      ],
      a
    )
    return a
  }
}

export default QuickDiffUIService
