import { deepEqual, Service, type InPageEdit, type PreferenceField } from '@inpageedit/engine'
import { createMemo, createSignal, flush, For, onCleanup, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import type { CustomIPEModal } from '../../services/modal'
import { Endpoints } from '../../constants/endpoints'
import { withLocales } from '../../utils/locales'
import { compareVersions, parseVersion } from '../plugin-store/peer-deps'
import { PreferenceFieldView, templateProblems, type FieldModel } from './fields'
import en from './locales/en.json'
import './style.scss'

/** A settings tab that renders itself (plugin store, sync, about…) */
export interface PreferencesCategory {
  name: string
  /** i18n key or literal text */
  label: string
  index?: number
  /** Render into `container`; return a cleanup function. Without it the tab shows standard forms only. */
  render?: (container: HTMLElement) => void | (() => void)
}

/** Extra UI below a namespace's standard form, for what the form data cannot express */
export type CustomPanelRenderer = (container: HTMLElement) => void | (() => void)

declare module '@inpageedit/engine' {
  interface InPageEdit {
    preferencesUI: PreferencesUIService
  }
  interface Events {
    'preferences-ui/opened'(payload: { modal: CustomIPEModal; root: HTMLElement }): void
    'preferences-ui/saved'(payload: { changes: Record<string, unknown> }): void
  }
}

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
        icon: () => (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            class="ipe-icon ipe-icon--settings"
          >
            <path stroke="none" d="M0 0h24v24H0z" fill="none" />
            <path d="M14.647 4.081a.724 .724 0 0 0 1.08 .448c2.439 -1.485 5.23 1.305 3.745 3.744a.724 .724 0 0 0 .447 1.08c2.775 .673 2.775 4.62 0 5.294a.724 .724 0 0 0 -.448 1.08c1.485 2.439 -1.305 5.23 -3.744 3.745a.724 .724 0 0 0 -1.08 .447c-.673 2.775 -4.62 2.775 -5.294 0a.724 .724 0 0 0 -1.08 -.448c-2.439 1.485 -5.23 -1.305 -3.745 -3.744a.724 .724 0 0 0 -.447 -1.08c-2.775 -.673 -2.775 -4.62 0 -5.294a.724 .724 0 0 0 .448 -1.08c-1.485 -2.439 1.305 -5.23 3.744 -3.745a.722 .722 0 0 0 1.08 -.447c.673 -2.775 4.62 -2.775 5.294 0zm-2.647 4.919a3 3 0 1 0 0 6a3 3 0 0 0 0 -6z" />
          </svg>
        ),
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
    return this.ctx.effect(() => {
      set((list) => [...list.filter((c) => c.name !== category.name), category])
      flush()
      return () => {
        set((list) => list.filter((c) => c !== category))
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
   * Save the edits pending in the open panel, so actions that read stored preferences
   * (export, backup) include them. Resolves false when validation rejects the form.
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
    const modal = this.ctx.modal
      .createObject({
        className: 'ipe-preference ipe-modal-compact-buttons',
        sizeClass: 'small',
        outSideClose: false,
        center: true,
        title: `${$('title')} (${this.ctx.version})`,
      })
      .init()
    this.modal = modal

    const root = document.createElement('div')
    root.id = 'ipe-preferences-app'
    let save!: () => Promise<boolean>
    const dispose = render(
      () => <this.App initial={category} bindSave={(fn) => (save = fn)} />,
      root
    )
    this.saveForm = () => save()
    modal.setContent(root)
    modal.setButtons([
      { label: this.ctx.$('std.close'), className: 'ipe-is-ghost', method: () => modal.close() },
      {
        label: this.ctx.$('std.save'),
        className: 'ipe-is-primary ipe-is-ghost',
        method: async () => {
          if (!(await save())) return
          modal.close()
          this.ctx.modal.notify('success', { title: $('saved.title'), content: $('saved.content') })
        },
      },
    ])
    modal.on(modal.Event.Destroy, () => {
      dispose()
      this.modal = undefined
      this.saveForm = undefined
    })
    modal.show()
    this.ctx.emit('preferences-ui/opened', { modal, root })
    return modal
  }

  private App = (props: { initial?: string; bindSave: (save: () => Promise<boolean>) => void }) => {
    const ctx = this.ctx
    const prefs = ctx.preferences
    const [version, setVersion] = createSignal(0)
    const bump = () => setVersion((v) => v + 1)
    /** Unsaved edits, "namespace.key" → value. `valueOf` prefers them over stored values. */
    const [draft, setDraft] = createSignal<Record<string, unknown>>({})
    const [errors, setErrors] = createSignal<Record<string, string>>({})
    const offs = [
      // A value stored from elsewhere (restore, sync) replaces the unsaved edit of that field;
      // a kept edit would hide it and the next Save would write the edit back over it
      ctx.on('preferences/changed', ({ namespace, key }) => {
        setDraft(({ [`${namespace}.${key}`]: _, ...rest }) => rest)
        bump()
      }),
      ctx.on('preferences/definitions-changed', bump),
      ctx.on('i18n/changed', bump),
    ]
    onCleanup(() => offs.forEach((off) => off()))

    const definitions = createMemo(() => (version(), prefs.getDefinitions().filter((d) => d.form)))
    const tabs = createMemo(() => {
      const custom = this.categories[0]()
      const used = new Set(definitions().map((d) => d.form!.category || 'general'))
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
    const visible = (ns: string, field: PreferenceField) =>
      !field.when || Object.entries(field.when).every(([k, v]) => deepEqual(valueOf(ns, k), v))

    props.bindSave(async () => {
      const changes = draft()
      const found: Record<string, string> = {}
      for (const [storageKey, value] of Object.entries(changes)) {
        const dot = storageKey.indexOf('.')
        const ns = storageKey.slice(0, dot)
        const key = storageKey.slice(dot + 1)
        const def = prefs.getDefinition(ns)
        const field = def?.form?.fields.find((f) => f.key === key)
        const parsed = def?.schema.shape[key]?.safeParse(value)
        if (parsed && !parsed.success)
          found[storageKey] = parsed.error.issues[0]?.message ?? 'Invalid value'
        const problem = field && templateProblems(ctx, field, value)
        if (problem) found[storageKey] = problem
      }
      setErrors(found)
      flush()
      if (Object.keys(found).length) {
        const first = Object.keys(found)[0]
        const ns = first.slice(0, first.indexOf('.'))
        setActive(prefs.getDefinition(ns)?.form?.category || 'general')
        return false
      }
      for (const [storageKey, value] of Object.entries(changes)) {
        const dot = storageKey.indexOf('.')
        if (prefs.getLock(storageKey.slice(0, dot), storageKey.slice(dot + 1))) continue
        await prefs.set(storageKey.slice(0, dot), storageKey.slice(dot + 1), value)
      }
      setDraft({})
      ctx.emit('preferences-ui/saved', { changes })
      return true
    })

    const model = (ns: string, field: PreferenceField): FieldModel => ({
      ctx,
      namespace: ns,
      field,
      schema: prefs.getDefinition(ns)?.schema.shape[field.key] as any,
      value: () => valueOf(ns, field.key),
      setValue: (value) => {
        setDraft((d) => ({ ...d, [`${ns}.${field.key}`]: value }))
        setErrors(({ [`${ns}.${field.key}`]: _, ...rest }) => rest)
      },
      lock: () => (version(), prefs.getLock(ns, field.key)),
      defaultValue: () => (version(), prefs.getEffectiveDefault(ns, field.key)),
      error: () => errors()[`${ns}.${field.key}`],
    })

    const text = (value: string | undefined, ns?: string) =>
      value ? ctx.i18n.text(value, undefined, ns) : ''

    return (
      <div class="ipe-preferences">
        <div class="ipe-preferences__tabs" role="tablist">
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
                  e.currentTarget.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                    inline: 'center',
                  })
                }}
              >
                {(version(), text(tab.label))}
              </button>
            )}
          </For>
        </div>
        <div class="ipe-preferences__content" data-category={activeCategory()?.name}>
          <Show when={activeCategory()?.render} keyed>
            {(renderer) => <CustomMount class="ipe-preferences__custom" render={renderer} />}
          </Show>
          <For
            each={definitions()
              .filter((d) => (d.form!.category || 'general') === activeCategory()?.name)
              .sort((a, b) => (a.form!.index ?? 0) - (b.form!.index ?? 0))}
          >
            {(def) => (
              <section class="ipe-preferences__section" data-namespace={def.namespace}>
                <Show when={def.form!.title}>
                  <h3>{(version(), text(def.form!.title, def.namespace))}</h3>
                </Show>
                <Show when={def.form!.description}>
                  <p class="ipe-preferences__description">
                    {text(def.form!.description, def.namespace)}
                  </p>
                </Show>
                <For each={def.form!.fields}>
                  {(field) => (
                    <Show when={visible(def.namespace, field)}>
                      {(version(), (<PreferenceFieldView model={model(def.namespace, field)} />))}
                    </Show>
                  )}
                </For>
                <For each={this.panels[0]().filter((p) => p.namespace === def.namespace)}>
                  {(panel) => <CustomMount class="ipe-preferences__panel" render={panel.render} />}
                </For>
              </section>
            )}
          </For>
        </div>
      </div>
    ) as JSX.Element
  }

  private renderAbout(container: HTMLElement) {
    const $ = (key: string) => this.ctx.$(`preferencesUI.about.${key}`)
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
    const clearCaches = async () => {
      await this.ctx.parallel('clear-cache')
      location.reload()
    }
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
            {/* The only place `clear-cache` is emitted: for when IPE shows the wrong user or site */}
            <button type="button" class="ipe-about__link" onClick={clearCaches}>
              <strong>{$('clearCache')}</strong>
              <span>
                {this.ctx.wiki.userInfo.name} @ {this.ctx.wiki.general.sitename}
              </span>
            </button>
            <button type="button" class="ipe-about__link" onClick={copyQQ}>
              <strong>{$('qqGroup')}</strong>
              <span>
                {Endpoints.QQ_GROUP_ID} · {copied() ? $('copied') : $('clickToCopy')}
              </span>
            </button>
          </div>

          <p class="ipe-about__copyright">{$('copyright')}</p>
        </section>
      ),
      container
    )
  }
}

export default PreferencesUIService
