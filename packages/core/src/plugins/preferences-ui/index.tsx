import {
  deepEqual,
  scopeChain,
  Service,
  type InPageEdit,
  type PreferenceField,
} from '@inpageedit/engine'
import { createMemo, createSignal, flush, For, onCleanup, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import { Endpoints } from '../../constants/endpoints'
import { IconPuzzle, IconSettingsFilled } from '../../ui/icons'
import { keyComboLabel } from '../../ui/KeyCombo'
import { sharedKeyCombos, withoutKeyCombos } from '../../utils/key-combo'
import { withLocales } from '../../utils/locales'
import { compareVersions, parseVersion } from '../market/peer-deps'
import { PreferenceFieldView, templateProblems, type FieldModel } from './fields'
import en from './locales/en.json'
import './style.scss'

/** A settings tab that renders itself (market, sync, about…) */
export interface PreferencesCategory {
  name: string
  /** i18n key or literal text */
  label: string
  index?: number
  /** Render into `container`; return a cleanup function. Without it the tab shows standard forms only. */
  render?: (container: HTMLElement) => void | (() => void)
}

interface RegisteredCategory extends PreferencesCategory {
  /** Plugin scopes of the caller of `defineCategory`, nearest first */
  scopes: object[]
}

/** The form a custom panel sits under */
export interface CustomPanelForm {
  /** Value of a field of the panel's namespace as the form shows it, unsaved edits included.
   * Reactive inside Solid, so a demo can follow the switches before the user saves. */
  get(key: string): unknown
}

/** Extra UI below a namespace's standard form, for what the form data cannot express */
export type CustomPanelRenderer = (
  container: HTMLElement,
  form: CustomPanelForm
) => void | (() => void)

declare module '@inpageedit/engine' {
  interface InPageEdit {
    preferencesUI: PreferencesUIService
  }
  interface Events {
    'preferences-ui/opened'(payload: { modal: CustomIPEModal; root: HTMLElement }): void
    'preferences-ui/saved'(payload: { changes: Record<string, unknown> }): void
  }
}

/** Changing it asks for confirmation, with a countdown back */
const LANGUAGE_KEY = 'i18n.language'
const LANGUAGE_CONFIRM_SECONDS = 15

const BUILTIN_CATEGORIES: PreferencesCategory[] = [
  { name: 'general', label: 'preferencesUI.category.general', index: 0 },
  { name: 'editor', label: 'preferencesUI.category.editor', index: 10 },
]

/**
 * Container for a framework-free renderer. The renderer runs after the container is created,
 * outside Solid's render phase: renderers may call Solid's `render()` themselves, which Solid
 * refuses inside a ref callback or a component body that is still rendering.
 */
function CustomMount(props: { class: string; render: (el: HTMLElement) => void | (() => void) }) {
  const container = document.createElement('div')
  container.className = props.class
  let cleanup: void | (() => void)
  let disposed = false
  queueMicrotask(() => {
    if (!disposed) cleanup = props.render(container)
  })
  onCleanup(() => {
    disposed = true
    if (typeof cleanup === 'function') cleanup()
    container.replaceChildren()
  })
  return container
}

/**
 * Changelog entries are keyed by the exact published version (`1.0.0-alpha.0`): drop only the
 * `-dev.*` suffix of local builds, never the prerelease part.
 */
const changelogId = (version: string) => version.replace(/-dev\..*$/, '')

/** Confetti colours: the seven dots in the InPageEdit logo */
const ABOUT_DOTS = ['#e91e63', '#ff5722', '#ffc107', '#009688', '#2196f3', '#00bcd4', '#3f51b5']

export class PreferencesUIService extends Service {
  static inject = ['modal', 'preferences', 'i18n']

  private readonly categories = createSignal<PreferencesCategory[]>([...BUILTIN_CATEGORIES])
  private readonly panels = createSignal<{ namespace: string; render: CustomPanelRenderer }[]>([])
  private modal?: CustomIPEModal
  private saveForm?: () => Promise<boolean>

  constructor(public ctx: InPageEdit) {
    super(ctx, 'preferencesUI', true)
    ctx.i18n.define(
      'preferencesUI',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.announceVersionChange()
    this.defineCategory({
      name: 'about',
      label: 'preferencesUI.category.about',
      index: 99,
      render: (el) => this.renderAbout(el),
    })
    ctx.inject(['toolbox'], (ctx) => {
      ctx.toolbox.addButton({
        id: 'preferences',
        group: 'group2',
        index: 99,
        icon: () => <IconSettingsFilled />,
        tooltip: () => ctx.$('preferencesUI.title'),
        onClick: () => this.open(),
      })
    })
  }

  /** Add a settings tab. Removed with the caller. */
  /** Upgrade: a toast with the changelog. Downgrade: a warning only; the older version still runs. */
  private announceVersionChange() {
    const { version, previousVersion } = this.ctx
    if (!previousVersion || previousVersion === version) return
    const current = parseVersion(version)
    const previous = parseVersion(previousVersion)
    if (!current || !previous) return
    const $ = (key: string) =>
      this.ctx.$(`preferencesUI.version.${key}`, { version, previous: previousVersion })
    if (compareVersions(current, previous) > 0) {
      const release = changelogId(version)
      this.ctx.modal.notify('success', {
        title: $('updated.title'),
        content: Object.assign(document.createElement('a'), {
          href: `${Endpoints.UPDATE_LOGS_URL}#${release}`,
          target: '_blank',
          textContent: $('updated.changelog'),
        }),
        closeAfter: 10 * 1000,
      })
    } else {
      this.ctx.modal.notify('warning', {
        title: $('downgraded.title'),
        content: $('downgraded.content'),
        closeAfter: 15 * 1000,
      })
    }
  }

  defineCategory(category: PreferencesCategory) {
    const [, set] = this.categories
    const entry: RegisteredCategory = { ...category, scopes: scopeChain(this.ctx) }
    return this.ctx.effect(() => {
      set((list) => [...list.filter((c) => c.name !== category.name), entry])
      flush()
      return () => {
        set((list) => list.filter((c) => c !== entry))
        flush()
      }
    })
  }

  /** Render extra UI below the standard form of `namespace`. Removed with the caller. */
  customPanel(namespace: string, render: CustomPanelRenderer) {
    const [, set] = this.panels
    const entry = { namespace, render }
    return this.ctx.effect(() => {
      set((list) => [...list, entry])
      flush()
      return () => {
        set((list) => list.filter((p) => p !== entry))
        flush()
      }
    })
  }

  /**
   * Save the text a field of the open panel still holds unsaved, so actions that read stored
   * preferences (export, backup) include it. Resolves false when validation rejects it.
   */
  async saveOpenForm(): Promise<boolean> {
    return this.saveForm ? this.saveForm() : true
  }

  open(category?: string) {
    if (this.modal && !(this.modal as any).isDestroyed) {
      this.modal.bringToFront()
      return this.modal
    }
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`preferencesUI.${key}`, params)
    const { modal, root } = this.window($('title'), {
      initial: category,
    })
    this.modal = modal
    // The modal takes its title as a string: follow language changes by hand
    const offLanguage = this.ctx.on('i18n/changed', () => modal.setTitle($('title')))
    modal.on(modal.Event.Destroy, () => {
      offLanguage()
      this.modal = undefined
      this.saveForm = undefined
    })
    this.ctx.emit('preferences-ui/opened', { modal, root })
    return modal
  }

  /**
   * Switch the language and ask, in both languages, whether to keep it: without an answer
   * within the countdown it switches back, so a language the user cannot read is no trap.
   */
  private async switchLanguage(value: unknown) {
    const prefs = this.ctx.preferences
    const i18n = this.ctx.i18n
    const previous = prefs.get('i18n', 'language')
    const before = i18n.language
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`preferencesUI.languageConfirm.${key}`, params)
    // Taken now: once the language changes, `$` speaks the new one
    const SECONDS = '\u0000'
    const old = { title: $('title'), content: $('content', { seconds: SECONDS }), keep: $('keep') }
    const revert = $('revert')
    // Fires once every namespace of the new language has loaded
    const changed = new Promise<boolean>((resolve) => {
      const off = this.ctx.on('i18n/changed', ({ language }) => {
        if (language !== before) (off(), resolve(true))
      })
      setTimeout(() => (off(), resolve(false)), 5000)
    })
    await prefs.set('i18n', 'language', value)
    if (!(await changed)) return

    const both = (a: string, b: string, sep: string) => (a === b ? a : `${a}${sep}${b}`)
    let seconds = LANGUAGE_CONFIRM_SECONDS
    /** One paragraph per language */
    const content = () => {
      const lines = [$('content', { seconds }), old.content.replace(SECONDS, String(seconds))]
      const box = document.createElement('div')
      for (const line of new Set(lines))
        box.append(Object.assign(document.createElement('p'), { textContent: line }))
      return box
    }
    const dialog = this.ctx.modal.confirm(
      {
        title: both($('title'), old.title, ' '),
        content: content(),
        okBtn: {
          label: both($('keep'), old.keep, ' / '),
          className: 'ipe-is-primary ipe-is-ghost',
        },
        cancelBtn: { label: both($('revert'), revert, ' / '), className: 'ipe-is-ghost' },
      },
      (keep) => {
        clearInterval(timer)
        if (!keep) void prefs.set('i18n', 'language', previous)
      }
    )
    const timer = setInterval(() => {
      seconds--
      if (seconds <= 0) dialog.close()
      else dialog.setContent(content())
    }, 1000)
  }

  /**
   * The settings of one plugin (`namespaces`), in a window of their own: the market's
   * settings button opens it. Category does not matter here; every form is listed.
   */
  openPlugin(name: string, namespaces: string[]) {
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`preferencesUI.${key}`, params)
    return this.window($('pluginSettings', { name }), { namespaces }).modal
  }

  private window(title: string, view: { initial?: string; namespaces?: string[] }) {
    const modal = this.ctx.modal
      .createObject({
        // The main window is wider so its tabs can move to a side nav; see style.scss
        className: view.namespaces ? 'ipe-preference' : 'ipe-preference ipe-preference--main',
        sizeClass: 'small',
        // Every change is already saved, so the window needs no button: the backdrop, Esc or ×
        // close it, and text still being typed is saved on the way out
        outSideClose: true,
        center: true,
        narrowFullscreen: true,
        title,
      })
      .init()

    const root = document.createElement('div')
    root.id = view.namespaces ? '' : 'ipe-preferences-app'
    let save: () => Promise<boolean> = async () => true
    const dispose = render(
      () => (
        <this.App
          initial={view.initial}
          namespaces={view.namespaces}
          bindSave={(fn) => (save = fn)}
        />
      ),
      root
    )
    if (!view.namespaces) this.saveForm = () => save()
    modal.setContent(root)
    // An invalid value still being typed is dropped
    modal.on(modal.Event.Destroy, () => void save().finally(dispose))
    modal.show()
    return { modal, root }
  }

  private App = (props: {
    initial?: string
    /** Only these namespaces, without tabs: one plugin's settings window */
    namespaces?: string[]
    bindSave: (save: () => Promise<boolean>) => void
  }) => {
    const ctx = this.ctx
    const prefs = ctx.preferences
    const [version, setVersion] = createSignal(0)
    const bump = () => setVersion((v) => v + 1)
    /**
     * Bumped when forms or the language change, which rebuilds every field. A stored value does
     * not rebuild them (fields read values reactively): a rebuilt field drops the focus inside it.
     */
    const [structure, setStructure] = createSignal(0)
    const rebuild = () => {
      setStructure((v) => v + 1)
      bump()
    }
    /**
     * Text being typed, "namespace.key" → value, saved on change (blur or Enter); values that
     * failed validation also wait here. `valueOf` prefers them over stored values.
     */
    const [draft, setDraft] = createSignal<Record<string, unknown>>({})
    const [errors, setErrors] = createSignal<Record<string, string>>({})
    /**
     * Resets that can still be undone, oldest first: the field, the default the reset wrote and how
     * to put back the value before it. A reset is set by code, so the browser's own undo never sees
     * it; Ctrl/⌘+Z undoes the last. Only the open tab's resets are kept: an undo always shows.
     */
    const [resets, setResets] = createSignal<
      { key: string; written: unknown; restore: () => void }[]
    >([])
    const forgetReset = (key: string) =>
      setResets((list) =>
        list.some((r) => r.key === key) ? list.filter((r) => r.key !== key) : list
      )
    const offs = [
      // A value stored from elsewhere (restore, sync) replaces the unsaved text of that field;
      // kept, it would hide the new value and be written back over it on the next change
      ctx.on('preferences/changed', ({ namespace, key }) => {
        const storageKey = `${namespace}.${key}`
        setDraft(({ [storageKey]: _, ...rest }) => rest)
        // Another value stored over a reset (another window, sync): undoing would write back a
        // value older than it
        const entry = resets().find((r) => r.key === storageKey)
        if (entry && !deepEqual(prefs.get(namespace, key), entry.written)) forgetReset(storageKey)
        bump()
      }),
      ctx.on('preferences/definitions-changed', rebuild),
      ctx.on('i18n/changed', rebuild),
    ]
    onCleanup(() => offs.forEach((off) => off()))

    /** Fade the ends of the tab strip that have more tabs scrolled out of view */
    const fadeOverflow = (el: HTMLElement) => {
      const update = () => {
        el.classList.toggle('ipe-has-before', el.scrollLeft > 1)
        el.classList.toggle('ipe-has-after', el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
      }
      el.addEventListener('scroll', update, { passive: true })
      tabsObserver = new ResizeObserver(update)
      tabsObserver.observe(el)
    }
    let tabsObserver: ResizeObserver | undefined
    onCleanup(() => tabsObserver?.disconnect())

    const store = ctx.get('market')
    /** Name of the market plugin found in `scopes`, if one defined it */
    const pluginName = (scopes: object[]) => {
      const owner = store?.pluginOf(scopes)
      return owner && (store!.getState(owner.registry, owner.id)?.pkg?.name ?? owner.id)
    }
    /**
     * The tab of a form: its category; without one, "general", except for a market
     * plugin's form, which is only reached from that plugin's settings button (undefined).
     */
    const categoryOf = (d: { form?: { category?: string }; scopes: object[] }) =>
      d.form!.category || (store?.pluginOf(d.scopes) ? undefined : 'general')

    const definitions = createMemo(() =>
      (version(), prefs.getDefinitions()).filter(
        (d) => d.form && (!props.namespaces || props.namespaces.includes(d.namespace))
      )
    )
    const tabs = createMemo(() => {
      const custom = this.categories[0]()
      const used = new Set(definitions().map(categoryOf).filter(Boolean) as string[])
      const list = [...custom]
      for (const name of used) {
        if (!list.some((c) => c.name === name)) list.push({ name, label: name, index: 50 })
      }
      return list
        .filter((c) => c.render || used.has(c.name))
        .sort((a, b) => (a.index ?? 50) - (b.index ?? 50))
    })
    const [active, setActive] = createSignal(props.initial || 'general')
    const activeCategory = () => tabs().find((c) => c.name === active()) ?? tabs()[0]

    const valueOf = (ns: string, key: string) => {
      version()
      const d = draft()
      return `${ns}.${key}` in d ? d[`${ns}.${key}`] : prefs.get(ns, key)
    }
    const holds = (ns: string, values: Record<string, unknown>) =>
      Object.entries(values).every(([k, v]) => deepEqual(valueOf(ns, k), v))
    const visible = (ns: string, field: PreferenceField) => !field.when || holds(ns, field.when)

    /** Validate and store pending values (all, or `only`); false when any is rejected */
    const commit = async (only?: string) => {
      // Solid batches setters: without a flush, the value just set is not in the draft yet
      flush()
      const changes = Object.fromEntries(
        Object.entries(draft()).filter(([k]) => !only || k === only)
      )
      const found: Record<string, string> = {}
      for (const [storageKey, value] of Object.entries(changes)) {
        const dot = storageKey.indexOf('.')
        const ns = storageKey.slice(0, dot)
        const key = storageKey.slice(dot + 1)
        const def = prefs.getDefinition(ns)
        const field = def?.form?.fields.find((f) => f.key === key)
        try {
          def?.schema.dict?.[key]?.(value)
        } catch (error) {
          found[storageKey] = (error as Error).message || 'Invalid value'
        }
        const problem = field && templateProblems(ctx, field, value)
        if (problem) found[storageKey] = problem
      }
      setErrors((e) => ({ ...e, ...found }))
      const valid = Object.entries(changes).filter(([k]) => !(k in found))
      setDraft((d) => {
        const rest = { ...d }
        for (const [k] of valid) delete rest[k]
        return rest
      })
      for (const [storageKey, value] of valid) {
        const dot = storageKey.indexOf('.')
        const ns = storageKey.slice(0, dot)
        const key = storageKey.slice(dot + 1)
        if (prefs.getLock(ns, key) || deepEqual(prefs.get(ns, key), value)) continue
        if (storageKey === LANGUAGE_KEY) await this.switchLanguage(value)
        else await prefs.set(ns, key, value)
      }
      if (valid.length) ctx.emit('preferences-ui/saved', { changes: Object.fromEntries(valid) })
      return !Object.keys(found).length
    }
    props.bindSave(() => commit())

    /** Every keyshortcut field of every form, whichever window it is shown in */
    const shortcutFields = createMemo(() =>
      (version(), prefs.getDefinitions()).flatMap((d) =>
        (d.form?.fields ?? [])
          .filter((f) => f.type === 'keyshortcut')
          .map((field) => ({ ns: d.namespace, field }))
      )
    )
    /** Other shortcut fields sharing a combo with `value`, and the combos they share */
    const clashesOf = (ns: string, key: string, value: unknown) =>
      shortcutFields()
        .filter((o) => o.ns !== ns || o.field.key !== key)
        .map((o) => ({
          ...o,
          combos: sharedKeyCombos(String(value ?? ''), String(valueOf(o.ns, o.field.key) ?? '')),
        }))
        .filter((o) => o.combos.length)
    const clashParams = (clashes: ReturnType<typeof clashesOf>) => ({
      labels: clashes.map((o) => ctx.i18n.text(o.field.label, undefined, o.ns)).join(', '),
      keys: [...new Set(clashes.flatMap((o) => o.combos))].map(keyComboLabel).join(', '),
    })
    /**
     * A recorded shortcut another field already uses: ask before taking the combo from it. A
     * pressed combo runs every action bound to it, so two fields must never share one.
     */
    const setShortcut = (ns: string, key: string, value: unknown, store: () => void) => {
      const clashes = clashesOf(ns, key, value)
      if (!clashes.length) return store()
      const params = clashParams(clashes)
      if (clashes.some((o) => prefs.getLock(o.ns, o.field.key))) {
        setErrors((e) => ({
          ...e,
          [`${ns}.${key}`]: ctx.$('preferencesUI.keyCombo.conflictLocked', params),
        }))
        return
      }
      ctx.modal.confirm(
        {
          title: ctx.$('preferencesUI.keyCombo.conflictTitle'),
          content: ctx.$('preferencesUI.keyCombo.conflictContent', params),
          cancelBtn: { label: ctx.$('std.cancel'), className: 'ipe-is-ghost' },
          okBtn: { label: ctx.$('preferencesUI.keyCombo.replace'), className: 'ipe-is-primary' },
        },
        async (ok) => {
          if (!ok) return
          for (const o of clashes) {
            const other = `${o.ns}.${o.field.key}`
            const rest = withoutKeyCombos(String(valueOf(o.ns, o.field.key) ?? ''), o.combos)
            setDraft((d) => ({ ...d, [other]: rest }))
            await commit(other)
          }
          store()
        }
      )
    }

    const model = (ns: string, field: PreferenceField): FieldModel => {
      const key = `${ns}.${field.key}`
      const write = (value: unknown, pending?: boolean) => {
        const store = () => {
          setDraft((d) => ({ ...d, [key]: value }))
          setErrors(({ [key]: _, ...rest }) => rest)
          if (!pending) void commit(key)
        }
        if (field.type === 'keyshortcut' && !pending) setShortcut(ns, field.key, value, store)
        else store()
      }
      const m: FieldModel = {
        ctx,
        namespace: ns,
        field,
        schema: prefs.getDefinition(ns)?.schema.dict?.[field.key],
        value: () => valueOf(ns, field.key),
        setValue: (value, pending) => {
          forgetReset(key)
          write(value, pending)
        },
        commit: () => void commit(`${ns}.${field.key}`),
        lock: () => (version(), prefs.getLock(ns, field.key)),
        disabledReason: () => {
          const when = field.disabledWhen
          if (!when || !holds(ns, when)) return
          const fields = prefs.getDefinition(ns)?.form?.fields
          const label = (s: string) => ctx.i18n.text(s, undefined, ns)
          return Object.entries(when)
            .map(([key, value]) => {
              const other = fields?.find((f) => f.key === key)
              const name = other ? label(other.label) : key
              if (typeof value === 'boolean') {
                return ctx.$(`preferencesUI.disabledWhen${value ? 'On' : 'Off'}`, { label: name })
              }
              const option =
                other?.options?.()[String(value)] ?? other?.optionLabels?.[String(value)]
              return ctx.$('preferencesUI.disabledWhenValue', {
                label: name,
                value: option ? label(option) : String(value),
              })
            })
            .join('\n')
        },
        defaultValue: () => (version(), prefs.getEffectiveDefault(ns, field.key)),
        // The undo is recorded before the write: storing flushes the view, and a moment with
        // neither the reset nor its undo available would rebuild the button under the pointer.
        // A shortcut whose default another field uses gets no undo: the reset may be refused or
        // cancelled, or take the combo from that field, which an undo of this field cannot return.
        reset: () => {
          const written = m.defaultValue()
          const previous = valueOf(ns, field.key)
          const clashes = field.type === 'keyshortcut' && clashesOf(ns, field.key, written).length
          if (!clashes) {
            setResets((list) => [
              ...list.filter((r) => r.key !== key),
              { key, written, restore: () => m.setValue(previous) },
            ])
          }
          write(written)
        },
        canUndoReset: () => resets().some((r) => r.key === key),
        undoReset: () =>
          resets()
            .find((r) => r.key === key)
            ?.restore(),
        error: () => errors()[`${ns}.${field.key}`],
        conflict: () => {
          if (field.type !== 'keyshortcut') return
          const clashes = clashesOf(ns, field.key, valueOf(ns, field.key))
          if (clashes.length) return ctx.$('preferencesUI.keyCombo.conflict', clashParams(clashes))
        },
      }
      return m
    }

    /** Ctrl/⌘+Z outside a text box (which keeps its own undo) undoes the last reset */
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return
      if (!(e.ctrlKey || e.metaKey)) return
      const target = e.target as HTMLElement
      if (
        target.closest(
          'textarea, select, [contenteditable], input:not([type=checkbox], [type=radio], [type=button])'
        )
      )
        return
      const last = resets().at(-1)
      if (!last) return
      e.preventDefault()
      last.restore()
    }

    const text = (value: string | undefined, ns?: string) =>
      value ? ctx.i18n.text(value, undefined, ns) : ''
    const $from = (name: string) => (version(), ctx.$('preferencesUI.fromPlugin', { name }))

    return (
      <div class="ipe-preferences" onKeyDown={onKeyDown}>
        <Show when={!props.namespaces}>
          <nav class="ipe-preferences__nav">
            <div class="ipe-preferences__tabs" role="tablist" ref={fadeOverflow}>
              <For each={tabs()}>
                {(tab) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeCategory()?.name === tab.name ? 'true' : 'false'}
                    class={{
                      'ipe-preferences__tab': true,
                      'ipe-is-active': activeCategory()?.name === tab.name,
                    }}
                    data-value={tab.name}
                    onClick={(e) => {
                      setActive(tab.name)
                      setResets([])
                      e.currentTarget.scrollIntoView({
                        behavior: 'smooth',
                        block: 'nearest',
                        inline: 'center',
                      })
                    }}
                  >
                    {(version(), text(tab.label))}
                    <Show when={pluginName((tab as RegisteredCategory).scopes ?? [])}>
                      {(name) => (
                        <span title={$from(name())}>
                          <IconPuzzle class="ipe-preferences__from" />
                        </span>
                      )}
                    </Show>
                  </button>
                )}
              </For>
            </div>
            {/* Wide windows only (style.scss); the About tab shows it everywhere */}
            <div class="ipe-preferences__version">v{ctx.version}</div>
          </nav>
        </Show>
        <div class="ipe-preferences__content" data-category={activeCategory()?.name}>
          <Show when={!props.namespaces && activeCategory()?.render} keyed>
            {(renderer) => <CustomMount class="ipe-preferences__custom" render={renderer} />}
          </Show>
          <For
            each={definitions()
              .filter((d) => props.namespaces || categoryOf(d) === activeCategory()?.name)
              .sort((a, b) => (a.form!.index ?? 0) - (b.form!.index ?? 0))}
          >
            {(def) => (
              <section class="ipe-preferences__section" data-namespace={def.namespace}>
                <Show when={def.form!.title}>
                  <h3>
                    {(version(), text(def.form!.title, def.namespace))}
                    <Show when={!props.namespaces && pluginName(def.scopes)}>
                      {(name) => (
                        <span title={$from(name())}>
                          <IconPuzzle class="ipe-preferences__from" />
                        </span>
                      )}
                    </Show>
                  </h3>
                </Show>
                <Show when={def.form!.description}>
                  <p class="ipe-preferences__description">
                    {(version(), text(def.form!.description, def.namespace))}
                  </p>
                </Show>
                <Show when={def.form!.fields.length}>
                  <div class="ipe-preferences__group">
                    <For each={def.form!.fields}>
                      {(field) => (
                        <Show when={visible(def.namespace, field)}>
                          {
                            (structure(),
                            (<PreferenceFieldView model={model(def.namespace, field)} />))
                          }
                        </Show>
                      )}
                    </For>
                  </div>
                </Show>
                <For each={this.panels[0]().filter((p) => p.namespace === def.namespace)}>
                  {(panel) => (
                    <CustomMount
                      class="ipe-preferences__panel"
                      render={(el) =>
                        panel.render(el, { get: (key) => valueOf(def.namespace, key) })
                      }
                    />
                  )}
                </For>
              </section>
            )}
          </For>
        </div>
      </div>
    ) as JSX.Element
  }

  private renderAbout(container: HTMLElement) {
    const $ = (key: string, params?: Record<string, unknown>) =>
      this.ctx.$(`preferencesUI.about.${key}`, params)
    const version = this.ctx.version
    const release = changelogId(version)
    const channel = /-(alpha|beta|rc|dev)/.exec(version)?.[1]
    const [copied, setCopied] = createSignal(false)
    const [logoFailed, setLogoFailed] = createSignal(false)
    // Seven clicks on the logo set off the confetti
    const [clicks, setClicks] = createSignal(0)
    const [party, setParty] = createSignal(0)
    const [game, setGame] = createSignal<typeof import('./AboutGame').AboutGame>()
    const pokeLogo = () => {
      const next = clicks() + 1
      if (next >= 7) {
        setClicks(0)
        setParty((n) => n + 1)
        // The game is its own chunk, fetched only once someone finds the egg
        if (!game()) {
          this.ctx.emit('analytics/event', { feature: 'easter-egg', subtype: 'about-game' })
          void import('./AboutGame').then((m) => setGame(() => m.AboutGame))
        }
      } else setClicks(next)
    }
    // Reloading drops any unsaved edit on the page, so ask first
    const clearCaches = () =>
      this.ctx.modal.confirm(
        {
          title: $('clearCache.title'),
          content: $('clearCache.confirm'),
          cancelBtn: { label: this.ctx.$('std.cancel'), className: 'ipe-is-ghost' },
          okBtn: { label: $('clearCache.button'), className: 'ipe-is-danger' },
        },
        async (ok) => {
          if (!ok) return
          await this.ctx.parallel('clear-cache')
          location.reload()
        }
      )
    const copyQQ = async () => {
      await navigator.clipboard?.writeText(String(Endpoints.QQ_GROUP_ID))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }

    return render(
      () => (
        <section class="ipe-about">
          <header class="ipe-about__hero">
            <Show when={!logoFailed()} fallback={<h2 class="ipe-about__name">InPageEdit NEXT</h2>}>
              <button type="button" class="ipe-about__logo" tabindex={-1} onClick={pokeLogo}>
                <img
                  src={`${Endpoints.HOME_URL}images/logo/ipe-next-uwu.png`}
                  alt="InPageEdit NEXT"
                  draggable={false}
                  onError={() => setLogoFailed(true)}
                />
              </button>
            </Show>
            <p class="ipe-about__intro">{$('intro')}</p>
            <div class="ipe-about__pills">
              <span class="ipe-tag">v{release}</span>
              <Show when={channel}>
                <span class="ipe-tag ipe-about__channel">{channel}</span>
              </Show>
              <span class="ipe-tag">{this.ctx.i18n.language}</span>
            </div>
            {/* Each new party value remounts the confetti, so the animation replays */}
            <For each={party() ? [party()] : []}>
              {() => (
                <div class="ipe-about__party" aria-live="polite">
                  <For each={Array.from({ length: 28 })}>
                    {(_, i) => (
                      <i
                        style={{
                          '--c': ABOUT_DOTS[i() % ABOUT_DOTS.length],
                          '--x': `${Math.round(Math.random() * 240 - 120)}px`,
                          '--y': `${Math.round(-60 - Math.random() * 110)}px`,
                          '--r': `${Math.round(Math.random() * 720 - 360)}deg`,
                          '--d': `${Math.round(Math.random() * 150)}ms`,
                        }}
                      />
                    )}
                  </For>
                  <span class="ipe-about__egg">{$('egg')}</span>
                </div>
              )}
            </For>
          </header>

          <Show when={game()}>
            {(Game) =>
              Game()({ t: (key, params) => this.ctx.$(`preferencesUI.about.${key}`, params) })
            }
          </Show>

          <div class="ipe-about__links">
            <a class="ipe-about__link" href={Endpoints.HOME_URL} target="_blank">
              <strong>{$('website')}</strong>
              <span>{new URL(Endpoints.HOME_URL).host}</span>
            </a>
            <a
              class="ipe-about__link"
              href={`${Endpoints.UPDATE_LOGS_URL}#${release}`}
              target="_blank"
            >
              <strong>{$('changelog')}</strong>
              <span>v{release}</span>
            </a>
            <a class="ipe-about__link" href={Endpoints.GITHUB_URL} target="_blank">
              <strong>GitHub</strong>
              <span>{`${Endpoints.GITHUB_OWNER}/${Endpoints.GITHUB_REPO}`}</span>
            </a>
            <button type="button" class="ipe-about__link" onClick={copyQQ}>
              <strong>{$('qqGroup')}</strong>
              <span>
                {Endpoints.QQ_GROUP_ID} · {copied() ? $('copied') : $('clickToCopy')}
              </span>
            </button>
          </div>

          {/* The only place `clear-cache` is emitted: for when IPE shows the wrong user or site */}
          <p class="ipe-about__troubleshoot">
            <span>
              {$('clearCache.hint', {
                user: this.ctx.wiki.userInfo.name,
                site: this.ctx.wiki.general.sitename,
              })}
            </span>
            <button type="button" class="ipe-about__danger-link" onClick={clearCaches}>
              {$('clearCache.button')}
            </button>
          </p>

          <p class="ipe-about__copyright">{$('copyright')}</p>
        </section>
      ),
      container
    )
  }
}

export default PreferencesUIService
