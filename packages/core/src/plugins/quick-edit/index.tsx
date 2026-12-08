import {
  QuickEditAbortError,
  QuickEditConflictError,
  Service,
  WatchlistAction,
  z,
  type InPageEdit,
  type QuickEditLoadOptions,
  type QuickEditSession,
} from '@inpageedit/engine'
import { createSignal, flush, For, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import { MBox } from '../../ui/MBox'
import { ProgressBar } from '../../ui/ProgressBar'
import { CheckBox, Field, RadioBox } from '../../ui/form'
import { IconEdit, IconQuickEdit } from '../../ui/icons'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

export type QuickEditOpenOptions = QuickEditLoadOptions & {
  /** Reload the page after saving. Default: true */
  reloadAfterSave?: boolean
}

/** Stable, always-empty containers for other plugins to fill. Never re-rendered. */
export interface QuickEditSlots {
  /** Above the editor: notices, warnings */
  notices: HTMLElement
  /** Directly above the textarea: editor toolbars */
  toolbar: HTMLElement
  /** Below the textarea: usage links, counters */
  afterEditor: HTMLElement
  /** Next to the save options */
  options: HTMLElement
  /** End of the form */
  footer: HTMLElement
  /** In the button bar, right after Submit: buttons acting on the edit (preview, diff) */
  actions: HTMLElement
}

/** One open quick-edit window. */
export interface QuickEditView {
  session: QuickEditSession
  modal: CustomIPEModal
  /** The form element. Its inner structure is not a stable API: use `slots`. */
  root: HTMLFormElement
  slots: QuickEditSlots
  /** The wikitext textarea (`#wpTextbox1`); editors may replace or hide it */
  textarea: HTMLTextAreaElement
  getText(): string
  setText(text: string): void
  /** Summary, or the heading when creating a new section */
  getSummary(): string
  setSummary(text: string): void
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    quickEditUI: QuickEditUIService
  }
  interface Events {
    /** The modal is shown and the page is loading */
    'quick-edit-ui/loading'(payload: { options: QuickEditOpenOptions; modal: CustomIPEModal }): void
    /** The form is rendered and ready */
    'quick-edit-ui/opened'(view: QuickEditView): void
    /** Saving hit a conflict; the session already holds the latest version */
    'quick-edit-ui/conflict'(view: QuickEditView, payload: { text: string }): void
    'quick-edit-ui/closed'(view: QuickEditView): void
  }
}

const EDIT_FONTS = ['preferences', 'monospace', 'sans-serif', 'serif']

const Preferences = z.object({
  outSideClose: z.boolean().default(true),
  editFont: z.string().default('preferences'),
  keyshortcutSave: z.string().default('ctrl-s'),
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class QuickEditUIService extends Service {
  static inject = ['quickEdit', 'modal', 'currentPage', 'wiki', 'dom', 'preferences', 'i18n']

  readonly prefs

  constructor(public ctx: InPageEdit) {
    super(ctx, 'quickEditUI', true)
    ctx.i18n.define(
      'quickEditUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('quickEditUI', {
      schema: Preferences,
      form: {
        category: 'editor',
        index: 1,
        title: '.prefs.title',
        fields: [
          { key: 'outSideClose', type: 'boolean', label: '.prefs.outSideClose' },
          {
            key: 'editFont',
            type: 'text',
            label: '.prefs.editFont',
            help: '.prefs.editFontHelp',
            suggestions: {
              preferences: '.prefs.editFontOptions.preferences',
              monospace: '.prefs.editFontOptions.monospace',
              'sans-serif': '.prefs.editFontOptions.sans-serif',
              serif: '.prefs.editFontOptions.serif',
            },
          },
          { key: 'keyshortcutSave', type: 'keyshortcut', label: '.prefs.keyshortcutSave' },
        ],
      },
    })
    ctx.inject(['toolbox'], (ctx) => this.addToolboxButton(ctx))
  }

  private addToolboxButton(ctx: InPageEdit) {
    const add = () =>
      ctx.toolbox.addButton({
        id: 'quick-edit',
        group: 'group1',
        index: 0,
        icon: () => <IconEdit />,
        tooltip: () =>
          this.ctx.currentPage.isEditable
            ? ctx.$('quickEditUI.quickEdit')
            : ctx.$('quickEditUI.notEditable'),
        disabled: () => !this.ctx.currentPage.isEditable,
        onClick: () =>
          this.open({
            title: this.ctx.currentPage.wikiTitle?.getPrefixedText(),
            revision: this.ctx.currentPage.oldRevisionId,
          }),
      })
    add()
    ctx.on('current-page/changed', add)
  }

  /** CSS for the textarea font, from the preference (`preferences` follows the wiki user option). */
  editFont(): { class: string; fontFamily?: string } {
    const pref = this.prefs.get('editFont')
    if (!EDIT_FONTS.includes(pref)) return { class: 'mw-editfont-custom', fontFamily: pref }
    const font =
      pref === 'preferences' ? (this.ctx.wiki.userOptions?.editfont as string) || 'monospace' : pref
    return { class: `mw-editfont-${font}` }
  }

  /**
   * Open the quick-edit window. It appears at once and fills in when the page has loaded.
   * Without a target it edits the page currently shown.
   */
  async open(options: QuickEditOpenOptions = {}): Promise<QuickEditView | undefined> {
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`quickEditUI.${key}`, params)
    if (!options.title && !options.pageId && !options.revision) {
      options = {
        ...options,
        title: this.ctx.currentPage.wikiTitle?.getPrefixedText(),
        revision: this.ctx.currentPage.oldRevisionId,
      }
    }

    const modal = this.ctx.modal
      .createObject({
        className: 'ipe-quickEdit',
        sizeClass: 'large',
        center: false,
        outSideClose: this.prefs.get('outSideClose'),
      })
      .init()
    modal.setTitle(this.titleNode(() => [$('loading'), ': ', <u>{options.title ?? ''}</u>]))
    modal.setContent(
      this.node(() => (
        <section
          class="ipe-quickEdit-loading"
          style={{
            height: '70vh',
            display: 'flex',
            'flex-direction': 'column',
            'justify-content': 'center',
            'align-items': 'center',
          }}
        >
          <ProgressBar />
        </section>
      ))
    )
    modal.addButton({
      side: 'right',
      type: 'button',
      className: 'is-danger is-ghost',
      label: this.ctx.$('std.cancel'),
      method: () => modal.close(),
    })
    modal.show()
    this.ctx.emit('quick-edit-ui/loading', { options, modal })

    let session: QuickEditSession
    try {
      session = await this.ctx.quickEdit.load(options)
    } catch (error) {
      modal.off(modal.Event.Close)
      modal.close()
      if (!(error instanceof QuickEditAbortError && error.reason === undefined)) {
        this.ctx.modal.notify('error', {
          content: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }
    return this.renderForm(modal, session, options)
  }

  /** Render a Solid tree into a detached element, disposed with the modal. */
  private node(code: () => JSX.Element, modal?: CustomIPEModal): HTMLElement {
    const el = document.createElement('div')
    el.style.display = 'contents'
    const dispose = render(code, el)
    modal?.on(modal.Event.Destroy, () => void dispose())
    return el
  }

  private titleNode(code: () => JSX.Element) {
    const el = document.createElement('span')
    render(code, el)
    return el
  }

  private renderForm(
    modal: CustomIPEModal,
    session: QuickEditSession,
    options: QuickEditOpenOptions
  ) {
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`quickEditUI.${key}`, params)
    const isNewSection = session.target.section === 'new'
    /** Bumped when the session is refreshed after a conflict */
    const [version, setVersion] = createSignal(0)
    const [summary, setSummary] = createSignal(isNewSection ? '' : session.defaults.summary)
    const [minor, setMinor] = createSignal(session.defaults.minor)
    const [watchlist, setWatchlist] = createSignal(session.defaults.watchlist)
    const [reloadAfterSave, setReloadAfterSave] = createSignal(options.reloadAfterSave ?? true)
    const font = this.editFont()

    const slots = Object.fromEntries(
      (['notices', 'toolbar', 'afterEditor', 'options', 'footer', 'actions'] as const).map(
        (name) => {
          const el = document.createElement('div')
          el.className = `ipe-quickEdit__slot ipe-quickEdit__slot--${name}`
          el.dataset.ipeSlot = name
          return [name, el]
        }
      )
    ) as unknown as QuickEditSlots

    let form!: HTMLFormElement
    let textarea!: HTMLTextAreaElement
    const content = this.node(
      () => (
        <form
          class="ipe-quickEdit__form"
          ref={(el) => (form = el)}
          onSubmit={(e) => e.preventDefault()}
        >
          <div class="ipe-quickEdit__notices">
            <Show when={(version(), session.page.isNew)}>
              <MBox title={this.ctx.$('std.attention')} type="important">
                <p>{$('notice.notExist')}</p>
              </MBox>
            </Show>
            <Show when={(version(), session.revision?.isOld)}>
              <MBox title={this.ctx.$('std.attention')} type="warning">
                <p innerHTML={$('notice.oldRevision')} />
              </MBox>
            </Show>
            {slots.notices}
          </div>
          <div
            class="ipe-quickEdit__content"
            style={{ display: 'flex', 'flex-direction': 'column', gap: '1rem' }}
          >
            <Show when={isNewSection}>
              <Field label={$('sectionTitle')} for="ipe-quickEdit-summary">
                <input
                  id="ipe-quickEdit-summary"
                  name="summary"
                  value={summary()}
                  placeholder={$('sectionTitlePlaceholder')}
                  style={{ width: '100%' }}
                  onInput={(e) => setSummary(e.currentTarget.value)}
                />
              </Field>
            </Show>
            {slots.toolbar}
            <textarea
              ref={(el) => (textarea = el)}
              class={['ipe-quickEdit__textarea', font.class]}
              style={{ 'font-family': font.fontFamily }}
              name="text"
              id="wpTextbox1"
              value={session.originalText}
            />
            {slots.afterEditor}
          </div>
          <div
            class="ipe-quickEdit__options"
            style={{
              display: 'flex',
              'flex-direction': 'column',
              gap: '1rem',
              'margin-top': '1rem',
            }}
          >
            <Show when={!isNewSection}>
              <Field label={this.ctx.$('std.summary')} for="ipe-quickEdit-summary">
                <input
                  id="ipe-quickEdit-summary"
                  name="summary"
                  value={summary()}
                  style={{ width: '100%' }}
                  onInput={(e) => setSummary(e.currentTarget.value)}
                />
              </Field>
            </Show>
            <Field label={this.ctx.$('std.watchlist')}>
              <div
                style={{
                  display: 'flex',
                  gap: '1rem',
                  'white-space': 'nowrap',
                  'overflow-x': 'auto',
                }}
              >
                <For
                  each={[
                    WatchlistAction.preferences,
                    WatchlistAction.nochange,
                    WatchlistAction.watch,
                    WatchlistAction.unwatch,
                  ]}
                >
                  {(action) => (
                    <RadioBox
                      name="watchlist"
                      value={action}
                      checked={watchlist() === action}
                      onChange={() => setWatchlist(action)}
                    >
                      {this.ctx.$(`std.watchlistAction.${action}`)}
                    </RadioBox>
                  )}
                </For>
              </div>
            </Field>
            <div style={{ display: 'flex', gap: '1rem', 'flex-wrap': 'wrap' }}>
              <CheckBox name="minor" checked={minor()} onChange={setMinor}>
                {this.ctx.$('std.minorEdit')}
              </CheckBox>
              <CheckBox
                name="reloadAfterSave"
                checked={reloadAfterSave()}
                onChange={setReloadAfterSave}
              >
                {$('reloadAfterSave')}
              </CheckBox>
              {slots.options}
            </div>
          </div>
          {slots.footer}
        </form>
      ),
      modal
    )

    const view: QuickEditView = {
      session,
      modal,
      root: form,
      slots,
      textarea,
      getText: () => textarea.value,
      setText: (text) => {
        textarea.value = text
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
      },
      getSummary: () => summary(),
      setSummary: (text) => {
        setSummary(text)
        flush()
      },
    }

    modal.setTitle(
      this.titleNode(() => {
        version()
        const heading = isNewSection
          ? $('title.newSection')
          : session.page.isNew
            ? $('title.create')
            : $('title.edit')
        return [
          heading,
          ': ',
          <u>{session.page.title}</u>,
          session.revision?.isOld ? ` (${$('revision', { id: session.revision.id })})` : '',
        ]
      })
    )
    modal.setContent(content)

    const submit = async () => {
      modal.setLoadingState(true)
      try {
        await this.ctx.quickEdit.submit(session, {
          text: view.getText(),
          summary: summary(),
          minor: minor(),
          watchlist: watchlist(),
        })
      } catch (error) {
        modal.setLoadingState(false)
        if (error instanceof QuickEditConflictError) {
          setVersion((v) => v + 1)
          this.ctx.modal.notify('warning', {
            title: $('conflict.title'),
            content: this.node(() => (
              <div>
                <p>
                  <strong>{error.message}</strong>
                </p>
                <p>{$('conflict.content')}</p>
              </div>
            )),
            closeAfter: 15 * 1000,
          })
          this.ctx.emit('quick-edit-ui/conflict', view, { text: view.getText() })
          return
        }
        if (error instanceof QuickEditAbortError) {
          this.ctx.modal.notify('warning', { content: error.message })
          return
        }
        this.ctx.modal.notify('error', {
          title: $('error.title'),
          content: error instanceof Error ? error.message : String(error),
        })
        return
      }
      modal.setOptions({ beforeClose: () => true })
      modal.close()
      this.ctx.modal.notify('success', { title: $('saved.title'), content: $('saved.content') })
      if (reloadAfterSave()) {
        await sleep(500)
        location.reload()
      }
    }

    modal.addButton(
      {
        side: 'left',
        className: 'is-primary submit-btn',
        label: this.ctx.$('std.submit'),
        keyPress: this.prefs.get('keyshortcutSave') || undefined,
        method: submit,
      },
      0
    )
    // `display: contents` lets the slot's buttons join the bar's own layout
    slots.actions.style.display = 'contents'
    modal.get$buttons('leftButtons').append(slots.actions)

    const isDirty = () => view.getText() !== session.originalText
    modal.setOptions({
      beforeClose: () => {
        if (!isDirty()) return true
        this.ctx.modal.confirm(
          {
            className: 'is-primary',
            title: $('confirmClose.title'),
            content: $('confirmClose.content'),
            center: true,
            okBtn: { label: $('confirmClose.giveUp'), className: 'is-danger is-ghost' },
            cancelBtn: { label: $('confirmClose.continue'), className: 'is-primary is-ghost' },
          },
          (confirmed: boolean) => {
            if (confirmed) {
              modal.setOptions({ beforeClose: () => true })
              modal.close()
            }
            return true
          }
        )
        return false
      },
    })

    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty()) return
      e.preventDefault()
      return $('leaveWarning')
    }
    window.addEventListener('beforeunload', beforeUnload)
    modal.on(modal.Event.Close, () => {
      window.removeEventListener('beforeunload', beforeUnload)
      this.ctx.emit('quick-edit-ui/closed', view)
    })

    this.ctx.emit('quick-edit-ui/opened', view)
    return view
  }

  /** A link that opens quick edit, for page content (e.g. next to section edit links). */
  createLink(target: QuickEditOpenOptions, options: { label?: string; icon?: boolean } = {}) {
    const a = document.createElement('a')
    a.href = '#ipe://quick-edit/'
    a.className = 'ipe-quick-edit'
    a.style.userSelect = 'none'
    a.style.marginLeft = '0.2em'
    for (const [k, v] of Object.entries(target)) if (v !== undefined) a.dataset[k] = String(v)
    a.addEventListener('click', (e) => {
      e.preventDefault()
      void this.open(target)
    })
    const label = options.label ?? this.ctx.$('quickEditUI.quickEdit')
    render(() => [options.icon === false ? null : <IconQuickEdit class="ipe-icon" />, label], a)
    return a
  }
}

export default QuickEditUIService
