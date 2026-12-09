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
import { createSignal, createUniqueId, flush, For, Show } from 'solid-js'
import { render } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import { Alert } from '../../ui/Alert'
import { createSlots, modalNode } from '../../ui/modal-content'
import { ProgressBar } from '../../ui/ProgressBar'
import { CheckBox, Field } from '../../ui/form'
import { Segmented } from '../../ui/Segmented'
import './style.scss'
import { IconEditFilled, IconLayoutSidebarRight, IconQuickEdit, IconX } from '../../ui/icons'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import { onKeyCombo } from '../../utils/key-combo'

export type QuickEditOpenOptions = QuickEditLoadOptions & {
  /**
   * Reload the page after saving. Default: on when the page on screen is the one being edited
   * and it is being read (not a diff, history or other action); off otherwise.
   */
  reloadAfterSave?: boolean
}

/** Stable, always-empty containers for other plugins to fill. Never re-rendered. */
export interface QuickEditSlots {
  /** Above the editor: notices, warnings */
  notices: HTMLElement
  /**
   * Right end of the tab bar: icon buttons for actions on this window (class
   * `ipe-quick-edit__tab-action`). The tab bar shows while it holds anything.
   */
  tabActions: HTMLElement
  /** Directly above the textarea: editor toolbars */
  toolbar: HTMLElement
  /** Below the textarea: usage links, counters */
  afterEditor: HTMLElement
  /** Next to the save options */
  options: HTMLElement
  /** End of the form */
  footer: HTMLElement
}

/** A tab next to "Edit" in a quick-edit window, added with `view.addTab`. */
export interface QuickEditTab {
  /** Unique within the window; "edit" is the built-in editor */
  name: string
  /** Text, or a function read again when the language changes */
  label: string | (() => string)
  /** Position among the tabs; "edit" is 0. Default 50. */
  index?: number
  /** Fill the tab when it is first shown; may return a cleanup function */
  render(container: HTMLElement): void | (() => void)
  /** Called every time the tab is shown, the first time included */
  onActivate?(): void
}

/**
 * A panel of the sidebar next to the editor, added with `view.addSidebarPanel`. The sidebar
 * keeps the editor in view: panels that insert into the text belong here rather than in a tab.
 */
export interface QuickEditSidebarPanel {
  /** Unique within the window */
  name: string
  /** Text, or a function read again when the language changes */
  label: string | (() => string)
  /** Position among the panels. Default 50. */
  index?: number
  /** Fill the panel when it is first shown; may return a cleanup function */
  render(container: HTMLElement): void | (() => void)
  /** Called every time the panel is shown, the first time included */
  onActivate?(): void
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
  /**
   * Replace the selection with `text` and put the caret after it. Called from inside the window
   * (the sidebar), it also focuses the editor, closing the sidebar first where it covers the
   * editor. Editors that replace the textarea override this method on the view.
   */
  insertText(text: string): void
  /** Summary, or the heading when creating a new section */
  getSummary(): string
  setSummary(text: string): void
  /**
   * Add a tab; returns a function that removes it. Call it inside `ctx.effect` from a
   * `quick-edit-ui/opened` listener, so the tab goes with the plugin that added it.
   */
  addTab(tab: QuickEditTab): () => void
  /** Show a tab; showing the active one again calls its `onActivate` again. */
  activateTab(name: string): void
  /** Name of the tab shown */
  activeTab(): string
  /**
   * Add a sidebar panel; returns a function that removes it. Call it inside `ctx.effect` from a
   * `quick-edit-ui/opened` listener, like `addTab`.
   */
  addSidebarPanel(panel: QuickEditSidebarPanel): () => void
  /**
   * Show the sidebar with a panel: `name`, or else the panel last shown on this page, or the
   * first one. Does nothing without panels.
   */
  openSidebar(name?: string): void
  closeSidebar(): void
  /** Name of the panel shown, or `undefined` while the sidebar is closed */
  sidebarPanel(): string | undefined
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
  floatingWindow: Schema.boolean().default(true),
  outSideClose: Schema.boolean().default(true),
  editFont: Schema.string().default('preferences'),
  keyshortcutSave: Schema.string().default('mod-s'),
  keyshortcutSaveMinor: Schema.string().default(''),
})

/** Narrow screens: the window is full screen and the sidebar covers the editor */
const isNarrow = () => window.matchMedia('(max-width: 600px)').matches
const SIDEBAR_MIN_WIDTH = 240
/** Room the editor keeps when the sidebar is widened */
const EDITOR_MIN_WIDTH = 360

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const normalizeTitle = (title: string) => {
  const t = title.replace(/_/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/**
 * Key of the text a window edits: page, section and revision. New sections never collide.
 * `loadingKey` is known before loading only for a title with the latest revision; other
 * targets are compared once loaded, with `sameText`.
 */
const textKey = (title: string, section: number | undefined, revision: number | 'latest') =>
  `${normalizeTitle(title)}\n${section ?? ''}\n${revision}`

function loadingKey(options: QuickEditOpenOptions) {
  if (!options.title || options.pageId || options.revision || options.section === 'new') return
  return textKey(options.title, options.section, 'latest')
}

function viewKey(session: QuickEditSession) {
  if (session.target.section === 'new') return
  const revision = session.revision && session.revision.isOld ? session.revision.id : 'latest'
  return textKey(session.page.title, session.target.section, revision)
}

function sameText(a: QuickEditSession, b: QuickEditSession) {
  const key = viewKey(a)
  if (!key || key !== viewKey(b)) return false
  return a.revision?.id === b.revision?.id
}

export class QuickEditUIService extends Service {
  static inject = ['quickEdit', 'modal', 'currentPage', 'wiki', 'dom', 'preferences', 'i18n']

  readonly prefs
  /** Open windows, for finding a second one of the same text */
  private readonly views = new Set<QuickEditView>()
  /** Windows still loading, by `loadingKey` */
  private readonly loading = new Map<string, CustomIPEModal>()
  /** Sidebar of the last window, for the next one; kept until the page reloads */
  private readonly sidebar = { open: false, panel: '', width: 320 }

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
          {
            key: 'floatingWindow',
            type: 'boolean',
            label: '.prefs.floatingWindow',
            help: { true: '.prefs.floatingWindowOn', false: '.prefs.floatingWindowOff' },
          },
          {
            key: 'outSideClose',
            type: 'boolean',
            label: '.prefs.outSideClose',
            disabledWhen: { floatingWindow: true },
          },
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
          {
            key: 'keyshortcutSaveMinor',
            type: 'keyshortcut',
            label: '.prefs.keyshortcutSaveMinor',
          },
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
        icon: () => <IconEditFilled />,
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
      const page = this.ctx.currentPage
      const url = page.url
      try {
        const revision = await page.resolveEditRevision()
        if (page.url !== url) return
        options = { ...options, title: page.wikiTitle?.getPrefixedText(), revision }
      } catch (error) {
        if (page.url === url) {
          this.ctx.modal.notify('error', {
            content: error instanceof Error ? error.message : String(error),
          })
        }
        return
      }
    }

    // The same text open twice would be saved twice, one save overwriting the other
    const key = loadingKey(options)
    const open = key && (this.findView(key) ?? this.loading.get(key))
    if (open) {
      const modal = 'modal' in open ? open.modal : open
      modal.bringToFront().flash()
      return 'modal' in open ? open : undefined
    }

    // Floating windows can be open side by side; the preference turns them off for people who
    // edit one page at a time behind a backdrop. Phones always get a full-screen window with a
    // backdrop: dragging makes no sense there.
    const floating =
      this.prefs.get('floatingWindow') && !window.matchMedia('(max-width: 600px)').matches
    const modal = this.ctx.modal
      .createObject({
        className: 'ipe-quick-edit',
        sizeClass: 'large',
        center: false,
        narrowFullscreen: true,
        backdrop: !floating,
        draggable: floating,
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
    const others = this.views.size + this.loading.size
    modal.show()
    if (floating && others) {
      // Cascade, so a new window does not hide the one below it exactly
      const $modal = modal.get$modal()
      const shift = 32 * Math.min(others, 8)
      $modal.style.top = `${parseFloat($modal.style.top) + shift}px`
      $modal.style.left = `${parseFloat($modal.style.left) + shift}px`
    }
    if (key) {
      this.loading.set(key, modal)
      modal.on(modal.Event.Destroy, () => {
        if (this.loading.get(key) === modal) this.loading.delete(key)
      })
    }
    this.ctx.emit('quick-edit-ui/loading', { options, modal })
    // Close fires when the user cancels; a disposed plugin destroys the window without it
    let cancelled = false
    modal.on(modal.Event.Close, () => void (cancelled = true))

    const { reloadAfterSave, ...target } = options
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
    if (key) this.loading.delete(key)
    // Opened by page id or by the current revision's id: the same text may be open already
    const twin = [...this.views].find((view) => sameText(view.session, session))
    if (twin) {
      modal.setOptions({ beforeClose: () => true })
      modal.close()
      twin.modal.bringToFront().flash()
      return twin
    }
    return this.renderForm(modal, session, reloadAfterSave ?? this.reloadsByDefault(session))
  }

  private findView(key: string) {
    for (const view of this.views) if (viewKey(view.session) === key) return view
  }

  /**
   * Reloading shows the saved text only on the page that was edited, and only while reading it:
   * a diff, the history, another page or a special page would come back unchanged.
   */
  private reloadsByDefault(session: QuickEditSession) {
    const page = this.ctx.currentPage
    const title = page.wikiTitle?.getPrefixedText()
    return (
      page.action === 'view' &&
      !page.params.has('diff') &&
      !!title &&
      normalizeTitle(title) === normalizeTitle(session.page.title)
    )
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

    const EDIT_TAB: QuickEditTab = {
      name: 'edit',
      label: () => $('tab.edit'),
      index: 0,
      render() {},
    }
    const [tabs, setTabs] = createSignal<QuickEditTab[]>([EDIT_TAB])
    const [activeTab, setActiveTab] = createSignal('edit')
    /** Containers of the tabs shown at least once, with their cleanup */
    const panels = new Map<string, { el: HTMLElement; cleanup?: () => void }>()
    let editRegion!: HTMLDivElement
    let panelHost!: HTMLDivElement
    const labelOf = (tab: { label: QuickEditTab['label'] }) =>
      typeof tab.label === 'function' ? tab.label() : tab.label

    const activateTab = (name: string) => {
      const tab = tabs().find((t) => t.name === name)
      if (!tab) return
      if (activeTab() === 'edit' && name !== 'edit') {
        // Panels take the editor's height, so switching does not make the window jump
        panelHost.style.minHeight = `${editRegion.offsetHeight}px`
      }
      setActiveTab(name)
      flush()
      editRegion.hidden = name !== 'edit'
      panelHost.hidden = name === 'edit'
      for (const [n, panel] of panels) panel.el.hidden = n !== name
      if (name === 'edit') {
        textarea.focus()
        return
      }
      let panel = panels.get(name)
      if (!panel) {
        const el = document.createElement('div')
        el.className = `ipe-quick-edit__panel ipe-quick-edit__panel--${name}`
        el.setAttribute('role', 'tabpanel')
        panelHost.append(el)
        panel = { el }
        panels.set(name, panel)
        const cleanup = tab.render(el)
        if (cleanup) panel.cleanup = cleanup
      }
      tab.onActivate?.()
    }

    const addTab = (tab: QuickEditTab) => {
      if (tabs().some((t) => t.name === tab.name)) {
        throw new Error(`[InPageEdit] Quick edit already has a tab "${tab.name}"`)
      }
      setTabs((list) => [...list, tab].sort((a, b) => (a.index ?? 50) - (b.index ?? 50)))
      flush()
      return () => {
        if (!tabs().includes(tab)) return
        if (activeTab() === tab.name) activateTab('edit')
        const panel = panels.get(tab.name)
        panel?.cleanup?.()
        panel?.el.remove()
        panels.delete(tab.name)
        setTabs((list) => list.filter((t) => t !== tab))
        flush()
      }
    }

    // ----- Sidebar -----
    const [sidePanels, setSidePanels] = createSignal<QuickEditSidebarPanel[]>([])
    const [sidebarPanel, setSidebarPanel] = createSignal<string>()
    const [sidebarWidth, setSidebarWidth] = createSignal(this.sidebar.width)
    /** Containers of the panels shown at least once, with their cleanup */
    const sidePanelEls = new Map<string, { el: HTMLElement; cleanup?: () => void }>()
    let sidebarHost!: HTMLDivElement
    let body!: HTMLDivElement
    /** Panels removed while the window is destroyed must not reset what the next window opens */
    let destroyed = false

    const openSidebar = (name?: string) => {
      const list = sidePanels()
      const panel = name
        ? list.find((p) => p.name === name)
        : (list.find((p) => p.name === this.sidebar.panel) ?? list[0])
      if (!panel) return
      setSidebarPanel(panel.name)
      flush()
      Object.assign(this.sidebar, { open: true, panel: panel.name })
      let entry = sidePanelEls.get(panel.name)
      if (!entry) {
        const el = document.createElement('div')
        el.className = `ipe-quick-edit__side-panel ipe-quick-edit__side-panel--${panel.name}`
        sidebarHost.append(el)
        entry = { el }
        sidePanelEls.set(panel.name, entry)
        const cleanup = panel.render(el)
        if (cleanup) entry.cleanup = cleanup
      }
      for (const [n, p] of sidePanelEls) p.el.hidden = n !== panel.name
      panel.onActivate?.()
    }
    const closeSidebar = () => {
      setSidebarPanel(undefined)
      flush()
      if (!destroyed) this.sidebar.open = false
    }

    const addSidebarPanel = (panel: QuickEditSidebarPanel) => {
      if (sidePanels().some((p) => p.name === panel.name)) {
        throw new Error(`[InPageEdit] Quick edit already has a sidebar panel "${panel.name}"`)
      }
      setSidePanels((list) => [...list, panel].sort((a, b) => (a.index ?? 50) - (b.index ?? 50)))
      flush()
      return () => {
        if (!sidePanels().includes(panel)) return
        const entry = sidePanelEls.get(panel.name)
        entry?.cleanup?.()
        entry?.el.remove()
        sidePanelEls.delete(panel.name)
        setSidePanels((list) => list.filter((p) => p !== panel))
        flush()
        if (destroyed || sidebarPanel() !== panel.name) return
        const next = sidePanels()[0]
        if (next) openSidebar(next.name)
        else closeSidebar()
      }
    }

    /** Drag the sidebar's left edge; the width carries over to the next window */
    const startResize = (e: PointerEvent) => {
      e.preventDefault()
      const startX = e.clientX
      const startWidth = sidebarWidth()
      const max = Math.max(SIDEBAR_MIN_WIDTH, body.clientWidth - EDITOR_MIN_WIDTH)
      // Kept here: the signal reads back its old value until Solid flushes
      let width = startWidth
      const move = (ev: PointerEvent) => {
        width = Math.round(
          Math.min(max, Math.max(SIDEBAR_MIN_WIDTH, startWidth + startX - ev.clientX))
        )
        setSidebarWidth(width)
      }
      const up = () => {
        document.removeEventListener('pointermove', move)
        this.sidebar.width = width
      }
      document.addEventListener('pointermove', move)
      document.addEventListener('pointerup', up, { once: true })
    }

    const slots: QuickEditSlots = createSlots('ipe-quick-edit', [
      'notices',
      'tabActions',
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
          <div
            class="ipe-quick-edit__body"
            ref={(el) => (body = el)}
            style={{ '--ipe-quick-edit-sidebar-width': `${sidebarWidth()}px` }}
          >
            <div class="ipe-quick-edit__main">
              {/* Hidden by CSS while it has one tab and no actions */}
              <div class="ipe-quick-edit__tabbar">
                <div class="ipe-quick-edit__tabs" role="tablist">
                  <For each={tabs()}>
                    {(tab) => (
                      <button
                        type="button"
                        role="tab"
                        class={{
                          'ipe-quick-edit__tab': true,
                          'ipe-is-active': activeTab() === tab.name,
                        }}
                        aria-selected={activeTab() === tab.name ? 'true' : 'false'}
                        data-tab={tab.name}
                        onClick={() => activateTab(tab.name)}
                      >
                        {labelOf(tab)}
                      </button>
                    )}
                  </For>
                </div>
                {slots.tabActions}
                <Show when={sidePanels().length}>
                  <button
                    type="button"
                    class={{
                      'ipe-quick-edit__tab-action': true,
                      'ipe-quick-edit__sidebar-toggle': true,
                      'ipe-is-active': !!sidebarPanel(),
                    }}
                    title={$('sidebar.toggle')}
                    aria-label={$('sidebar.toggle')}
                    aria-pressed={sidebarPanel() ? 'true' : 'false'}
                    onClick={() => (sidebarPanel() ? closeSidebar() : openSidebar())}
                  >
                    <IconLayoutSidebarRight />
                  </button>
                </Show>
              </div>
              <div class="ipe-quick-edit__panels" ref={(el) => (panelHost = el)} hidden />
              <div class="ipe-quick-edit__content" ref={(el) => (editRegion = el)}>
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
                  // The text is set once, never as a `value` prop: Solid writes a `value` back
                  // whenever another attribute of this template changes, wiping the user's edits
                  ref={(el) => {
                    textarea = el
                    el.value = session.originalText
                  }}
                  class={['ipe-quick-edit__textarea', font.class]}
                  style={{ 'font-family': font.fontFamily }}
                  name="text"
                  id={textareaId}
                />
                {slots.afterEditor}
              </div>
            </div>
            <aside
              class="ipe-quick-edit__sidebar"
              hidden={!sidebarPanel()}
              aria-label={$('sidebar.label')}
            >
              <div
                class="ipe-quick-edit__sidebar-resizer"
                title={$('sidebar.resize')}
                onPointerDown={startResize}
              />
              <div class="ipe-quick-edit__sidebar-inner">
                <header class="ipe-quick-edit__sidebar-head">
                  <Show
                    when={sidePanels().length > 1}
                    fallback={
                      <strong class="ipe-quick-edit__sidebar-title">
                        {sidePanels()[0] && labelOf(sidePanels()[0]!)}
                      </strong>
                    }
                  >
                    <Segmented
                      name={`ipe-quick-edit-sidebar-${summaryId}`}
                      label={$('sidebar.label')}
                      value={sidebarPanel() ?? ''}
                      options={sidePanels().map((p) => ({ value: p.name, label: labelOf(p) }))}
                      onChange={(name) => openSidebar(name)}
                    />
                  </Show>
                  <button
                    type="button"
                    class="ipe-quick-edit__tab-action"
                    title={this.ctx.$('std.close')}
                    aria-label={this.ctx.$('std.close')}
                    onClick={closeSidebar}
                  >
                    <IconX />
                  </button>
                </header>
                <div class="ipe-quick-edit__sidebar-panels" ref={(el) => (sidebarHost = el)} />
              </div>
            </aside>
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
      insertText: (text) => {
        textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end')
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
        // From another window (the uploader), the focus stays there
        if (!modal.get$window().contains(document.activeElement)) return
        if (isNarrow()) closeSidebar()
        textarea.focus()
      },
      getSummary: () => summary(),
      setSummary: (text) => {
        setSummary(text)
        flush()
      },
      addTab,
      activateTab,
      activeTab,
      addSidebarPanel,
      openSidebar,
      closeSidebar,
      sidebarPanel,
    }
    this.views.add(view)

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
    const submit = async (asMinor = false) => {
      // The shortcut still works while the form is disabled for saving
      if (saving) return
      if (asMinor) setMinor(true)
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
      // Reloading would throw away the other windows, edits and all
      const othersOpen = [...this.views].some((v) => v !== view) || this.loading.size > 0
      modal.setOptions({ beforeClose: () => true })
      modal.setLoadingState(false)
      modal.close()
      this.ctx.modal.notify('success', {
        title: $('saved.title'),
        content: reloadAfterSave() && othersOpen ? $('saved.notReloaded') : $('saved.content'),
      })
      if (reloadAfterSave() && !othersOpen) {
        await sleep(500)
        // An old revision (?oldid=) would reload as itself: open the latest instead
        if (this.ctx.currentPage.oldRevisionId) location.assign(this.ctx.getUrl(session.page.title))
        else location.reload()
      }
    }

    modal.addButton(
      {
        side: 'left',
        // Red when the wiki says the user cannot edit: saving will most likely be refused
        className: `${session.wikiPage.userCan('edit') ? 'ipe-is-primary' : 'ipe-is-danger'} ipe-quick-edit__submit`,
        label: this.ctx.$('std.submit'),
        method: () => void submit(),
      },
      0
    )
    // Not the button's `keyPress`: that fires only for the top window, and several quick-edit
    // windows can be open, the one being typed in not always on top.
    const offSaveKeys = [
      onKeyCombo(modal.get$window(), this.prefs.get('keyshortcutSave'), () => void submit()),
      onKeyCombo(
        modal.get$window(),
        this.prefs.get('keyshortcutSaveMinor'),
        () => void submit(true)
      ),
    ]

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
      destroyed = true
      offSaveKeys.forEach((off) => off())
      this.views.delete(view)
      for (const panel of panels.values()) panel.cleanup?.()
      for (const panel of sidePanelEls.values()) panel.cleanup?.()
      window.removeEventListener('beforeunload', beforeUnload)
      this.ctx.emit('quick-edit-ui/closed', view)
    })

    this.ctx.emit('quick-edit-ui/opened', view)
    // Panels are added by the listeners above
    if (this.sidebar.open) openSidebar()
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
