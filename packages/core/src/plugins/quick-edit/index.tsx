import {
  QuickEditAbortError,
  QuickEditConflictError,
  Service,
  WatchlistAction,
  Schema,
  type InPageEdit,
  type QuickEditLoadOptions,
  type QuickEditSession,
} from '@inpageedit/engine'
import { createSignal, createUniqueId, flush, Show } from 'solid-js'
import { render } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import { Alert } from '../../ui/Alert'
import { createSlots, modalNode } from '../../ui/modal-content'
import { ProgressBar } from '../../ui/ProgressBar'
import { CheckBox, Field } from '../../ui/form'
import { Segmented } from '../../ui/Segmented'
import './style.scss'
import { IconEdit, IconQuickEdit } from '../../ui/icons'
import { onKeyCombo } from '../../utils/key-combo'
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
}

/** One open quick-edit window. */
export interface QuickEditView {
  session: QuickEditSession
  modal: CustomIPEModal
  /** The form element. Its inner structure is not a stable API: use `slots`. */
  root: HTMLFormElement
  slots: QuickEditSlots
  /**
   * The wikitext textarea; editors may replace or hide it. It has the id `wpTextbox1` only
   * when no other element on the page has it (see `renderForm`).
   */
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

const Preferences = Schema.object({
  outSideClose: Schema.boolean().default(true),
  editFont: Schema.string().default('preferences'),
  keyshortcutSave: Schema.string().default('ctrl-s'),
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
    // Re-added when the page changes, since `isEditable` is not reactive
    let remove = () => {}
    const add = () => {
      remove()
      remove = ctx.toolbox.addButton({
        id: 'quick-edit',
        group: 'group1',
        index: 0,
        icon: () => <IconEdit />,
        tooltip: () =>
          this.ctx.currentPage.isEditable
            ? ctx.$('quickEditUI.quickEdit')
            : ctx.$('quickEditUI.notEditable'),
        disabled: () => !this.ctx.currentPage.isEditable,
        onClick: () => void this.open(),
      })
    }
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
        className: 'ipe-quick-edit',
        sizeClass: 'large',
        center: false,
        narrowFullscreen: true,
        outSideClose: this.prefs.get('outSideClose'),
      })
      .init()
    modal.setTitle(
      modalNode(
        () => [$('loading'), ': ', <span class="ipe-title-page">{options.title ?? ''}</span>],
        modal
      )
    )
    modal.setContent(
      modalNode(
        () => (
          <section
            class="ipe-quick-edit-loading"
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
        ),
        modal
      )
    )
    modal.addButton({
      side: 'right',
      type: 'button',
      className: 'ipe-is-danger ipe-is-ghost',
      label: this.ctx.$('std.cancel'),
      method: () => modal.close(),
    })
    modal.show()
    this.ctx.emit('quick-edit-ui/loading', { options, modal })
    // Close fires when the user cancels; a disposed plugin destroys the window without it
    let cancelled = false
    modal.on(modal.Event.Close, () => void (cancelled = true))

    const { reloadAfterSave = true, ...target } = options
    let session: QuickEditSession
    try {
      session = await this.ctx.quickEdit.load(target)
    } catch (error) {
      if (cancelled || modal.isDestroyed) return
      modal.close()
      this.ctx.modal.notify('error', {
        content: error instanceof Error ? error.message : String(error),
      })
      return
    }
    if (cancelled || modal.isDestroyed) return
    return this.renderForm(modal, session, reloadAfterSave)
  }

  private renderForm(
    modal: CustomIPEModal,
    session: QuickEditSession,
    reloadAfterSaveDefault: boolean
  ) {
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`quickEditUI.${key}`, params)
    const isNewSection = session.target.section === 'new'
    /** Bumped when the session is refreshed after a conflict */
    const [version, setVersion] = createSignal(0)
    const [summary, setSummary] = createSignal(isNewSection ? '' : session.defaults.summary)
    const [minor, setMinor] = createSignal(session.defaults.minor)
    const [watchlist, setWatchlist] = createSignal(session.defaults.watchlist)
    const [reloadAfterSave, setReloadAfterSave] = createSignal(reloadAfterSaveDefault)
    const font = this.editFont()
    const summaryId = `ipe-quick-edit-summary-${createUniqueId()}`
    // Editor gadgets look the textarea up as `#wpTextbox1`, as on MediaWiki's edit form. Ids
    // must stay unique: on the edit page itself or with a second quick-edit window open, this
    // textarea gets none rather than a duplicate.
    const textareaId = document.getElementById('wpTextbox1') ? undefined : 'wpTextbox1'

    const slots: QuickEditSlots = createSlots('ipe-quick-edit', [
      'notices',
      'toolbar',
      'afterEditor',
      'options',
      'footer',
    ])

    let form!: HTMLFormElement
    let textarea!: HTMLTextAreaElement
    const content = modalNode(
      () => (
        <form
          class="ipe-quick-edit__form"
          ref={(el) => (form = el)}
          onSubmit={(e) => e.preventDefault()}
        >
          <div class="ipe-quick-edit__notices">
            <Show when={(version(), session.page.isNew)}>
              <Alert title={this.ctx.$('std.attention')} type="info">
                <p>{$('notice.notExist')}</p>
              </Alert>
            </Show>
            <Show when={(version(), !session.wikiPage.userCan('edit'))}>
              <Alert title={this.ctx.$('std.attention')} type="error">
                <p>{$('notice.noRight')}</p>
              </Alert>
            </Show>
            <Show when={(version(), session.revision?.isOld)}>
              <Alert title={this.ctx.$('std.attention')} type="warning">
                <p innerHTML={$('notice.oldRevision')} />
              </Alert>
            </Show>
            {slots.notices}
          </div>
          <div class="ipe-quick-edit__content">
            <Show when={isNewSection}>
              <Field label={$('sectionTitle')} for={summaryId}>
                <input
                  id={summaryId}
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
              class={['ipe-quick-edit__textarea', font.class]}
              style={{ 'font-family': font.fontFamily }}
              name="text"
              id={textareaId}
              value={session.originalText}
            />
            {slots.afterEditor}
          </div>
          <div class="ipe-quick-edit__options">
            <Show when={!isNewSection}>
              <Field label={this.ctx.$('std.summary')} for={summaryId}>
                <input
                  id={summaryId}
                  name="summary"
                  value={summary()}
                  style={{ width: '100%' }}
                  onInput={(e) => setSummary(e.currentTarget.value)}
                />
              </Field>
            </Show>
            <div class="ipe-quick-edit__toggles">
              <div class="ipe-quick-edit__checks">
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
              <div class="ipe-quick-edit__watchlist">
                <span>{this.ctx.$('std.watchlist')}</span>
                <Segmented
                  name="watchlist"
                  label={this.ctx.$('std.watchlist')}
                  value={watchlist()}
                  onChange={setWatchlist}
                  options={[
                    WatchlistAction.preferences,
                    WatchlistAction.nochange,
                    WatchlistAction.watch,
                    WatchlistAction.unwatch,
                  ].map((action) => ({
                    value: action,
                    label: this.ctx.$(`std.watchlistActionShort.${action}`),
                    title: this.ctx.$(`std.watchlistAction.${action}`),
                  }))}
                />
              </div>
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
      modalNode(() => {
        version()
        const heading = isNewSection
          ? $('title.newSection')
          : session.page.isNew
            ? $('title.create')
            : $('title.edit')
        return [
          heading,
          ': ',
          <span class="ipe-title-page">{session.page.title}</span>,
          session.revision?.isOld ? ` (${$('revision', { id: session.revision.id })})` : '',
        ]
      }, modal)
    )
    modal.setContent(content)

    let saving = false
    const submit = async () => {
      // The shortcut still works while the form is disabled for saving
      if (saving) return
      saving = true
      modal.setLoadingState(true)
      try {
        await this.ctx.quickEdit.submit(session, {
          text: view.getText(),
          summary: summary(),
          minor: minor(),
          watchlist: watchlist(),
        })
      } catch (error) {
        saving = false
        modal.setLoadingState(false)
        if (error instanceof QuickEditConflictError) {
          setVersion((v) => v + 1)
          const toast = this.ctx.modal.notify('warning', {
            title: $('conflict.title'),
            content: '',
            closeAfter: 15 * 1000,
          })
          toast.setContent(
            modalNode(
              () => (
                <div>
                  <p>
                    <strong>{error.message}</strong>
                  </p>
                  <p>{$('conflict.content')}</p>
                </div>
              ),
              toast
            )
          )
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
        // Red when the wiki says the user cannot edit: saving will most likely be refused
        className: `${session.wikiPage.userCan('edit') ? 'ipe-is-primary' : 'ipe-is-danger'} ipe-quick-edit__submit`,
        label: this.ctx.$('std.submit'),
        method: submit,
      },
      0
    )
    // Not the button's `keyPress`: that fires only while this window is the top one, and the
    // preview or diff windows opened from it stay on top.
    const offSaveKey = onKeyCombo(
      modal.get$window(),
      this.prefs.get('keyshortcutSave'),
      () => void submit()
    )

    const isDirty = () => view.getText() !== session.originalText
    modal.setOptions({
      beforeClose: () => {
        if (!isDirty()) return true
        this.ctx.modal.confirm(
          {
            className: 'ipe-is-primary',
            title: $('confirmClose.title'),
            content: $('confirmClose.content'),
            center: true,
            okBtn: { label: $('confirmClose.giveUp'), className: 'ipe-is-danger ipe-is-ghost' },
            cancelBtn: {
              label: $('confirmClose.continue'),
              className: 'ipe-is-primary ipe-is-ghost',
            },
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
    // Destroy, not Close: disposing the plugin destroys the window without closing it
    modal.on(modal.Event.Destroy, () => {
      offSaveKey()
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
    a.className = 'ipe-page-link ipe-quick-edit-link'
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
