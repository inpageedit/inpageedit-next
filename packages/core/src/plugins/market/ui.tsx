import type { InPageEdit } from '@inpageedit/engine'
import { IconLock, IconPlus, IconRefresh, IconSettings, IconTrash } from '../../ui/icons'
import { Segmented } from '../../ui/Segmented'
import { createMemo, createSignal, For, onCleanup, onSettled, Show, untrack } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import { Endpoints } from '../../constants/endpoints'
import { httpUrl, trustedHomepage } from './guards'
import { NPM_SOURCE, type MarketService } from './index'
import type { PeerProblem } from './peer-deps'
import type { MarketPackage, MarketRegistry } from './schema'
import './style.scss'

type Filter = 'all' | 'installed' | 'available'

interface RegistryView {
  url: string
  registry?: MarketRegistry
  error?: string
}

interface Row {
  key: string
  registryUrl: string
  registry?: MarketRegistry
  id: string
  pkg?: MarketPackage
}

const hostname = (url: string) => {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Render the market into a settings tab; returns the cleanup. */
export function renderMarket(ctx: InPageEdit, store: MarketService, container: HTMLElement) {
  return render(() => <MarketApp ctx={ctx} store={store} />, container)
}

function MarketApp(props: { ctx: InPageEdit; store: MarketService }) {
  const ctx = props.ctx
  const store = props.store
  const $ = (key: string, params?: Record<string, unknown>) => ctx.$(`market.${key}`, params)

  const [registries, setRegistries] = createSignal<RegistryView[]>([])
  const [loaded, setLoaded] = createSignal(false)
  const [refreshing, setRefreshing] = createSignal(false)
  /** Bumped on language / preference changes */
  const [tick, setTick] = createSignal(0)

  const load = async (refresh = false) => {
    const urls = store.registries
    const results = await Promise.allSettled(urls.map((url) => store.getRegistry(url, { refresh })))
    setRegistries(
      urls.map((url, i) => {
        const r = results[i]
        return r.status === 'fulfilled'
          ? { url, registry: r.value }
          : { url, error: errorText(r.reason) }
      })
    )
    setLoaded(true)
  }

  onSettled(() => {
    void load()
    void store.recheckLegacyRegistries()
    const offs = [
      ctx.on('preferences/changed', ({ namespace, key }) => {
        // A plugin's switch is its loader preference
        if (namespace !== 'market' && namespace !== 'loader') return
        setTick((v) => v + 1)
        if (key === 'registries') void load()
      }),
      ctx.on('i18n/changed', () => setTick((v) => v + 1)),
    ]
    return () => offs.forEach((off) => off())
  })

  const refresh = async () => {
    if (refreshing()) return
    setRefreshing(true)
    try {
      const results = await store.refreshRegistries()
      const failed = Object.entries(results).filter(([, r]) => r instanceof Error)
      const ok = Object.keys(results).length - failed.length
      if (ok) ctx.modal.notify('success', { content: $('refreshed', { count: ok }) })
      if (failed.length) {
        ctx.modal.notify('error', {
          title: $('refreshFailed'),
          content: failed.map(([url, e]) => `${url}: ${(e as Error).message}`).join('\n'),
        })
      }
      await load()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div id="ipe-plugin-store-app">
      <BuiltinFeatures ctx={ctx} tick={tick()} />
      <PluginList
        ctx={ctx}
        store={store}
        registries={registries()}
        loaded={loaded()}
        refreshing={refreshing()}
        tick={tick()}
        onRefresh={refresh}
      />
      <div class="ipeps-divider-wrapper">
        <hr class="ipeps-divider" />
      </div>
      <RegistryManager
        ctx={ctx}
        store={store}
        registries={registries()}
        loaded={loaded()}
        tick={tick()}
      />
    </div>
  ) as JSX.Element
}

/** Matches the lock notes of the settings form: code outside any named plugin reads as a script */
const fromScript = (source: string) =>
  source === 'root' || source === 'anonymous' || /^__IPE_MODULES__#\d+$/.test(source)

/** The built-in features (loader group "builtin"), one switch each; folded, since most people keep them all on */
function BuiltinFeatures(props: { ctx: InPageEdit; tick: number }) {
  const ctx = props.ctx
  const $ = (key: string, params?: Record<string, unknown>) => (
    props.tick,
    ctx.$(`market.${key}`, params)
  )
  const std = (key: string) => (props.tick, ctx.$(`std.${key}`))
  const [version, setVersion] = createSignal(0)
  const bump = () => setVersion((v) => v + 1)
  onCleanup(ctx.on('loader/changed', bump))
  onCleanup(ctx.on('preferences/definitions-changed', bump))
  onCleanup(ctx.on('i18n/changed', bump))

  const list = () => (version(), ctx.loader.list('builtin'))
  const enabledCount = () => list().filter((e) => ctx.loader.isEnabled(e.id)).length
  const [busy, setBusy] = createSignal<string>()

  const toggle = async (name: string, enabled: boolean) => {
    setBusy(name)
    try {
      await ctx.loader.setEnabled(name, enabled)
    } catch (error) {
      ctx.modal.notify('error', { content: errorText(error) })
    } finally {
      setBusy(undefined)
    }
  }

  const Item = (itemProps: { name: string }) => {
    const feature = () => (version(), ctx.loader.get(itemProps.name)!)
    const text = (key?: string) => (key ? (version(), props.tick, ctx.i18n.text(key)) : '')
    const enabled = () => (version(), ctx.loader.isEnabled(itemProps.name))
    const lock = () => (version(), ctx.loader.getLock(itemProps.name))
    const packs = () => (version(), ctx.loader.loadedBy(itemProps.name))
    /** Settings forms defined by the feature's plugins, for the settings button */
    const settings = () => {
      version()
      const plugin = feature().plugin
      const runtime = plugin && ctx.registry.get(plugin as any)
      if (!runtime) return []
      return ctx.preferences
        .getDefinitions()
        .filter((d) => d.form && d.scopes.includes(runtime))
        .map((d) => d.namespace)
    }
    const note = () => {
      if (feature().required) return $('builtin.required')
      const l = lock()
      if (l) {
        return fromScript(l.source)
          ? ctx.$('preferencesUI.lockedByScript')
          : ctx.$('preferencesUI.lockedBy', { source: l.source })
      }
    }
    return (
      <div class="ipeps-item" data-feature={itemProps.name}>
        <div class="ipeps-plugin-info">
          <div class="ipeps-plugin-header">
            <div class="ipeps-item-name">{text(feature().title)}</div>
          </div>
          <Show when={feature().description}>
            <div class="ipeps-plugin-desc">{text(feature().description)}</div>
          </Show>
          <Show when={note()}>
            <div class="ipe-pref-locked ipeps-builtin-note">
              <IconLock class="ipe-icon" /> {note()}
              <Show when={feature().required}>
                {' '}
                <a href={Endpoints.SDK_GUIDE_URL} target="_blank">
                  {$('builtin.sdkGuide')}
                </a>
              </Show>
            </div>
          </Show>
          <Show when={!enabled() && packs().length}>
            <div class="ipeps-plugin-desc ipeps-builtin-note">
              {$('builtin.loadedBy', { names: packs().join(', ') })}
            </div>
          </Show>
        </div>
        <div class="ipeps-actions">
          <Show when={settings().length ? ctx.get('preferencesUI') : undefined}>
            {(prefsUI) => (
              <button
                type="button"
                class="ipe-modal-btn ipe-is-small ipe-is-ghost ipeps-button ipeps-icon-button"
                title={$('settings')}
                aria-label={$('settings')}
                onClick={() => prefsUI().openPlugin(text(feature().title), settings())}
              >
                <IconSettings />
              </button>
            )}
          </Show>
          <input
            type="checkbox"
            role="switch"
            class="ipe-switch"
            title={enabled() ? std('disable') : std('enable')}
            aria-label={enabled() ? std('disable') : std('enable')}
            checked={enabled()}
            disabled={feature().required || !!lock() || busy() === itemProps.name}
            onChange={(e) => toggle(itemProps.name, e.currentTarget.checked)}
          />
        </div>
      </div>
    )
  }

  return (
    <Show when={list().length}>
      <details id="ipe-builtin-features" class="ipeps-advanced ipeps-builtin">
        <summary>
          {$('builtin.title')}
          <span class="ipeps-builtin-count">
            {$('builtin.count', { enabled: enabledCount(), total: list().length })}
          </span>
        </summary>
        <p class="ipeps-builtin-intro">{$('builtin.description')}</p>
        <div class="ipeps-list">
          <For each={list().map((e) => e.id)}>{(name) => <Item name={name} />}</For>
        </div>
      </details>
    </Show>
  )
}

function PluginList(props: {
  ctx: InPageEdit
  store: MarketService
  registries: RegistryView[]
  loaded: boolean
  refreshing: boolean
  tick: number
  onRefresh: () => void
}) {
  const ctx = props.ctx
  const store = props.store
  const $ = (key: string, params?: Record<string, unknown>) => (
    props.tick,
    ctx.$(`market.${key}`, params)
  )
  const std = (key: string) => (props.tick, ctx.$(`std.${key}`))

  const [search, setSearch] = createSignal('')
  const [filter, setFilter] = createSignal<Filter>('all')
  const [busy, setBusy] = createSignal<Set<string>>(new Set())
  // A plugin defines its settings once loaded, after its row may have rendered
  const [defsVersion, setDefsVersion] = createSignal(0)
  onCleanup(ctx.on('preferences/definitions-changed', () => setDefsVersion((v) => v + 1)))

  const rows = createMemo<Row[]>(() => {
    props.tick
    const list: Row[] = []
    const seen = new Set<string>()
    for (const view of props.registries) {
      for (const pkg of view.registry?.packages ?? []) {
        const key = `${view.url}\n${pkg.id}`
        seen.add(key)
        list.push({ key, registryUrl: view.url, registry: view.registry, id: pkg.id, pkg })
      }
    }
    // Installed plugins the registries no longer list (or whose registry is gone) come first
    const orphans: Row[] = store.installed
      .filter((p) => !seen.has(`${p.registry}\n${p.id}`))
      .map((p) => ({
        key: `${p.registry}\n${p.id}`,
        registryUrl: p.registry,
        registry: props.registries.find((r) => r.url === p.registry)?.registry,
        id: p.id,
        pkg: store.getState(p.registry, p.id)?.pkg,
      }))
    return [...orphans, ...list]
  })

  /**
   * Whether each row was installed when the list first showed it. Order and filter read this, not
   * the live state, so a row stays put while the user installs or removes it; the list re-sorts
   * on the next visit or filter change.
   */
  let seen = new Map<string, boolean>()
  let seenFilter: Filter | undefined
  const visible = createMemo(() => {
    const q = search().trim().toLowerCase()
    const f = filter()
    if (f !== seenFilter) {
      seen = new Map()
      seenFilter = f
    }
    const isInstalled = (row: Row) => {
      if (!seen.has(row.key)) {
        seen.set(
          row.key,
          untrack(() => store.isInstalled(row.registryUrl, row.id))
        )
      }
      return seen.get(row.key)!
    }
    // Installed plugins come first, as "your plugins"; sort is stable, so each group keeps its order
    const matches = rows().filter((row) => {
      const installed = isInstalled(row)
      if (f === 'installed' && !installed) return false
      if (f === 'available' && installed) return false
      if (!q) return true
      const p = row.pkg
      return [row.id, p?.name, p?.description, p?.author, row.registryUrl, p?.category]
        .filter(Boolean)
        .some((s) => s!.toLowerCase().includes(q))
    })
    return matches.sort((a, b) => Number(isInstalled(b)) - Number(isInstalled(a)))
  })

  const run = async (key: string, task: () => Promise<unknown>) => {
    setBusy((s) => new Set(s).add(key))
    try {
      await task()
    } catch (error) {
      ctx.modal.notify('error', { content: errorText(error) })
    } finally {
      setBusy((s) => {
        const next = new Set(s)
        next.delete(key)
        return next
      })
    }
  }

  const describeProblem = (p: PeerProblem) => {
    const name = store.findPackageByName(p.name)?.name ?? p.name
    if (p.type === 'version') return $('problem.version', { name, range: p.range, found: p.found })
    if (p.type === 'missing') return $('problem.missing', { name, range: p.range })
    return $('problem.invalid', { name, range: p.range })
  }

  const confirmInsecure = (name: string) =>
    new Promise<boolean>((resolve) =>
      ctx.modal.confirm(
        {
          title: $('insecure.title', { name }),
          content: $('insecure.confirm'),
          cancelBtn: { label: std('cancel'), className: 'ipe-is-ghost' },
          okBtn: { label: std('install'), className: 'ipe-is-danger' },
        },
        (ok) => resolve(ok)
      )
    )

  /** Catch handler: explain a PluginPeerError under `title` and resolve null; rethrow others. */
  const explainPeerError = (title: string) => (error: any) => {
    if (error?.name !== 'PluginPeerError') throw error
    ctx.modal.notify('warning', {
      title,
      content: (error.problems as PeerProblem[]).map(describeProblem).join('\n'),
    })
    return null
  }

  const install = (row: Row) =>
    run(row.key, async () => {
      if (row.pkg?.insecure && !(await confirmInsecure(row.pkg.name))) return
      const state = await store
        .install(row.registryUrl, row.id)
        .catch(explainPeerError($('installBlocked', { name: row.pkg?.name ?? row.id })))
      if (state === null) return
      if (state?.status === 'error') {
        ctx.modal.notify('error', { title: $('status.error'), content: state.error ?? '' })
      } else {
        ctx.modal.notify('success', { content: $('installed', { name: row.pkg?.name ?? row.id }) })
      }
    })

  const Item = (itemProps: { row: Row }) => {
    const row = itemProps.row
    const state = () => store.getState(row.registryUrl, row.id)
    const installed = () => (props.tick, store.isInstalled(row.registryUrl, row.id))
    const enabled = () =>
      store.installed.find((p) => p.registry === row.registryUrl && p.id === row.id)?.enabled
    const incompatible = () =>
      !installed() && row.pkg ? store.checkPackage(row.registryUrl, row.pkg) : []
    const isBusy = () => busy().has(row.key)
    /** Namespaces this plugin defined settings for; it registers them once it has loaded */
    const settings = () => (defsVersion(), store.settingsOf(row.registryUrl, row.id))
    /** A badge for states the switch does not show: loading, problems, incompatibility */
    const status = (): string | undefined => {
      if (installed()) {
        const s = state()?.status ?? 'loading'
        return s === 'active' || s === 'disabled' ? undefined : s
      }
      if (incompatible().length) return 'incompatible'
    }
    const reasons = (): string[] => {
      const s = state()
      if (installed() && s?.status === 'missing') return [$(`missing.${s.missing}`)]
      if (installed() && s?.status === 'error') return [s.error ?? '']
      if (installed() && s?.status === 'blocked') return (s.problems ?? []).map(describeProblem)
      return incompatible().map(describeProblem)
    }
    const registryLabel = () =>
      row.registryUrl === NPM_SOURCE ? 'npm' : row.registry?.name || hostname(row.registryUrl)
    /** The version actually loaded wins over what the registry lists */
    const shown = () => state()?.pkg ?? row.pkg
    const upgrade = () => (installed() ? state()?.npm?.upgrade : undefined)
    /** Any registry can set `verified`; only the official index's word earns the badge */
    const verified = () => row.registryUrl === store.officialRegistry && !!row.pkg?.verified

    return (
      <div
        class={{
          'ipeps-item': true,
          'ipe-is-installed': installed() && state()?.status === 'active',
          'ipeps-broken':
            installed() && ['missing', 'error', 'blocked'].includes(state()?.status ?? ''),
          'ipe-is-incompatible': status() === 'incompatible',
        }}
        data-plugin-id={row.id}
      >
        <div class="ipeps-plugin-info">
          <div class="ipeps-plugin-header">
            <div class="ipeps-item-name">{row.pkg?.name || row.id}</div>
            <Show when={shown()?.version}>
              <span class="ipeps-version">v{shown()!.version}</span>
            </Show>
            <Show when={status()}>
              {(s) => (
                <span class={['ipe-tag', 'ipeps-badge', `ipe-is-${s()}`]}>
                  {$(`status.${s()}`)}
                </span>
              )}
            </Show>
            <Show
              when={row.pkg?.category || verified() || row.pkg?.insecure || row.pkg?.deprecated}
            >
              <div class="ipeps-tags">
                <Show when={row.pkg?.category}>
                  {(c) => <span class="ipe-tag ipeps-tag">{c()}</span>}
                </Show>
                <Show when={verified()}>
                  <span class="ipe-tag ipeps-tag ipe-is-verified">{$('tag.verified')}</span>
                </Show>
                <Show when={row.pkg?.insecure}>
                  <span class="ipe-tag ipeps-tag ipe-is-insecure" title={$('insecure.hint')}>
                    {$('tag.insecure')}
                  </span>
                </Show>
                <Show when={row.pkg?.deprecated}>
                  <span class="ipe-tag ipeps-tag ipe-is-deprecated">{$('tag.deprecated')}</span>
                </Show>
              </div>
            </Show>
          </div>
          <Show when={row.pkg?.description}>
            <div class="ipeps-plugin-desc">{row.pkg!.description}</div>
          </Show>
          <Show when={reasons().length}>
            <ul class="ipeps-plugin-reasons">
              <For each={reasons()}>{(r) => <li>{r}</li>}</For>
            </ul>
          </Show>
          <Show when={upgrade()}>
            {(v) => (
              <div class="ipeps-plugin-upgrade">
                <span>{$('upgrade.available', { version: v() })}</span>
                <button
                  type="button"
                  class="ipe-modal-btn ipe-is-small ipeps-button ipe-is-primary"
                  disabled={isBusy()}
                  onClick={() =>
                    run(row.key, () =>
                      store
                        .upgrade(row.registryUrl, row.id)
                        .catch(
                          explainPeerError(
                            $('upgrade.blocked', { name: row.pkg?.name ?? row.id, version: v() })
                          )
                        )
                    )
                  }
                >
                  {$('upgrade.button', { version: v() })}
                </button>
              </div>
            )}
          </Show>
          <div class="ipeps-plugin-meta">
            <span class="ipeps-plugin-id">{row.id}</span>
            <Show when={row.pkg?.author}>
              <span class="ipeps-author">{row.pkg!.author}</span>
            </Show>
            <Show when={row.pkg?.license}>
              <span class="ipeps-license">{row.pkg!.license}</span>
            </Show>
            <Show when={row.pkg?.downloads}>
              <span class="ipeps-downloads">{$('downloads', { count: row.pkg!.downloads })}</span>
            </Show>
            <Show
              when={trustedHomepage(row.registry, row.registryUrl)}
              fallback={
                <span
                  class={{ 'ipeps-registry': true, 'ipeps-broken': !row.registry }}
                  title={row.registryUrl}
                >
                  {registryLabel()}
                </span>
              }
            >
              {(homepage) => (
                <a class="ipeps-registry" href={homepage()} target="_blank" title={row.registryUrl}>
                  {registryLabel()}
                </a>
              )}
            </Show>
          </div>
        </div>
        <div class="ipeps-actions">
          <Show
            when={installed()}
            fallback={
              <button
                type="button"
                class="ipe-modal-btn ipe-is-small ipeps-button ipeps-icon-button"
                title={std('install')}
                aria-label={std('install')}
                disabled={isBusy() || !row.pkg || incompatible().length > 0}
                onClick={() => install(row)}
              >
                <IconPlus />
              </button>
            }
          >
            <Show when={settings().length ? ctx.get('preferencesUI') : undefined}>
              {(prefsUI) => (
                <button
                  type="button"
                  class="ipe-modal-btn ipe-is-small ipe-is-ghost ipeps-button ipeps-icon-button"
                  title={$('settings')}
                  aria-label={$('settings')}
                  onClick={() => prefsUI().openPlugin(row.pkg?.name || row.id, settings())}
                >
                  <IconSettings />
                </button>
              )}
            </Show>
            <input
              type="checkbox"
              role="switch"
              class="ipe-switch"
              title={enabled() ? std('disable') : std('enable')}
              aria-label={enabled() ? std('disable') : std('enable')}
              checked={enabled()}
              disabled={isBusy()}
              onChange={() =>
                run(row.key, () => store.setEnabled(row.registryUrl, row.id, !enabled()))
              }
            />
            <button
              type="button"
              class="ipe-modal-btn ipe-is-small ipe-is-ghost ipe-is-danger ipeps-button ipeps-icon-button"
              title={std('remove')}
              aria-label={std('remove')}
              disabled={isBusy()}
              onClick={() => run(row.key, () => store.uninstall(row.registryUrl, row.id))}
            >
              <IconTrash />
            </button>
          </Show>
        </div>
      </div>
    )
  }

  return (
    <section id="ipe-plugin-install-manager">
      <div class="ipeps-header">
        <div class="ipeps-input-wrapper">
          <input
            class="ipeps-input ipeps-with-icon"
            type="search"
            value={search()}
            placeholder={$('searchPlaceholder')}
            onInput={(e) => setSearch(e.currentTarget.value)}
          />
          <div class="ipeps-input-icon">🔍</div>
        </div>
        <button
          type="button"
          class={{
            'ipe-modal-btn': true,
            'ipe-is-small': true,
            'ipeps-button': true,
            'ipeps-icon-button': true,
            'ipeps-refreshing': props.refreshing,
          }}
          title={props.refreshing ? $('refreshing') : std('refresh')}
          aria-label={props.refreshing ? $('refreshing') : std('refresh')}
          disabled={props.refreshing || !props.registries.length}
          onClick={() => props.onRefresh()}
        >
          <IconRefresh />
        </button>
      </div>
      <Segmented
        class="ipeps-filter"
        name="ipeps-filter"
        value={filter()}
        options={[
          { value: 'all', label: $('filter.all') },
          { value: 'installed', label: $('filter.installed') },
          { value: 'available', label: $('filter.available') },
        ]}
        onChange={setFilter}
      />
      <Show
        when={props.loaded}
        fallback={
          <div class="ipeps-loading">
            <div class="ipeps-loading-spinner" />
            <div class="ipeps-loading-text">{std('loading')}</div>
          </div>
        }
      >
        <Show
          when={visible().length}
          fallback={
            <div class="ipeps-empty">
              <div class="ipeps-plugin-empty-icon">📦</div>
              <div class="ipeps-plugin-empty-text">{$('noMatch')}</div>
            </div>
          }
        >
          <div class="ipeps-list">
            <For each={visible()}>{(row) => <Item row={row} />}</For>
          </div>
        </Show>
      </Show>
    </section>
  )
}

function RegistryManager(props: {
  ctx: InPageEdit
  store: MarketService
  registries: RegistryView[]
  loaded: boolean
  tick: number
}) {
  const ctx = props.ctx
  const store = props.store
  const $ = (key: string, params?: Record<string, unknown>) => (
    props.tick,
    ctx.$(`market.${key}`, params)
  )
  const std = (key: string) => (props.tick, ctx.$(`std.${key}`))

  const [input, setInput] = createSignal('')
  const [adding, setAdding] = createSignal(false)

  const add = async (url = input().trim()) => {
    if (!url) return
    if (store.registries.includes(url)) {
      ctx.modal.notify('info', { content: $('registryExists') })
      return
    }
    setAdding(true)
    try {
      await store.addRegistry(url)
      setInput('')
      ctx.modal.notify('success', { content: $('registryAdded') })
    } catch (error) {
      const legacy = (error as Error)?.name === 'RegistryVersionError'
      ctx.modal.notify('error', { content: legacy ? $('legacy.notSupported') : errorText(error) })
    } finally {
      setAdding(false)
    }
  }

  const sourceInput = (key: 'registryMirror' | 'npmRegistry' | 'npmCdn') => (
    <label class="ipeps-npm-source">
      {/* The CDN label shows the template placeholders literally */}
      <span>{$(`sources.${key}`, { name: '{name}', version: '{version}', path: '{path}' })}</span>
      <input
        class="ipeps-input"
        type="text"
        value={(props.tick, store.prefs.get(key))}
        onChange={(e) => void store.prefs.set(key, e.currentTarget.value.trim())}
      />
    </label>
  )

  const remove = (url: string) => {
    const installed = store.installed.filter((p) => p.registry === url)
    const r = (key: string, params?: Record<string, unknown>) => $(`removeRegistry.${key}`, params)
    if (!installed.length) {
      ctx.modal.confirm(
        {
          title: r('title'),
          content: `${r('tip')}\n${url}`,
          cancelBtn: { label: std('cancel'), className: 'ipe-is-ghost' },
          okBtn: { label: std('remove'), className: 'ipe-is-danger' },
        },
        async (ok) => {
          if (!ok) return
          await store.removeRegistry(url)
          ctx.modal.notify('success', { content: r('removed') })
        }
      )
      return
    }
    const content = document.createElement('div')
    content.className = 'ipe-prose'
    const dispose = render(
      () => (
        <>
          <p>{r('confirm', { count: installed.length })}</p>
          <ul>
            <For each={installed}>
              {(p) => (
                <li>
                  {store.peekRegistry(url)?.packages.find((x) => x.id === p.id)?.name ?? p.id}
                </li>
              )}
            </For>
          </ul>
        </>
      ),
      content
    )
    const modal = ctx.modal.dialog({
      title: r('title'),
      content,
      buttons: [
        {
          label: r('removeOnly'),
          className: 'ipe-is-danger ipe-is-ghost',
          method: async (_, m) => {
            m.close()
            await store.removeRegistry(url)
            ctx.modal.notify('success', { content: r('removed') })
          },
        },
        {
          label: r('removeAndUninstall'),
          className: 'ipe-is-danger',
          method: async (_, m) => {
            m.close()
            await store.removeRegistry(url, { uninstall: true })
            ctx.modal.notify('success', {
              content: r('removedWithPlugins', { count: installed.length }),
            })
          },
        },
      ],
    })
    modal.on(modal.Event.Destroy, () => void dispose())
  }

  return (
    <details id="ipe-registry-manager" class="ipeps-advanced">
      <summary>{$('advanced.title')}</summary>
      <p class="ipeps-advanced-note">⚠️ {$('advanced.note')}</p>
      <div class="ipeps-header">
        <div class="ipeps-header-title">{$('registries')}</div>
        <div class="ipeps-input-wrapper">
          <input
            class="ipeps-input ipeps-with-icon"
            type="url"
            value={input()}
            placeholder={`${$('addRegistryPlaceholder')} (https://...)`}
            disabled={adding()}
            onInput={(e) => setInput(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void add()
              }
            }}
          />
          <div class="ipeps-input-icon">📦</div>
        </div>
        <button
          type="button"
          class="ipe-modal-btn ipe-is-small ipeps-button ipe-is-primary"
          disabled={adding() || !input().trim()}
          onClick={() => add()}
        >
          {adding() ? $('adding') : std('add')}
        </button>
      </div>
      <Show
        when={props.registries.length || !props.loaded}
        fallback={
          <div class="ipeps-empty">
            <div class="ipeps-icon">🗂️</div>
            <div class="ipeps-text">{$('noRegistries')}</div>
            <div class="ipeps-description">
              <button
                type="button"
                class="ipe-modal-btn ipe-is-small ipeps-button ipe-is-primary"
                disabled={adding()}
                onClick={() => add(store.officialRegistry)}
              >
                {$('setupDefault')}
              </button>
            </div>
          </div>
        }
      >
        <div class="ipeps-list">
          <For each={props.registries}>
            {(view) => (
              <div class={{ 'ipeps-item': true, 'ipeps-broken': !!view.error }}>
                <div class="ipeps-registry-info">
                  <div class="ipeps-item-name">{view.registry?.name || hostname(view.url)}</div>
                  <div class="ipeps-item-desc">
                    <Show when={httpUrl(view.registry?.homepage)}>
                      {(homepage) => (
                        <div class="ipeps-homepage">
                          <a href={homepage()} target="_blank">
                            {homepage()}
                          </a>
                          <Show when={!trustedHomepage(view.registry, view.url)}>
                            <div class="ipeps-homepage-warning">⚠️ {$('homepageMismatch')}</div>
                          </Show>
                        </div>
                      )}
                    </Show>
                    <div class="ipeps-url">{view.url}</div>
                  </div>
                  <div class="ipeps-item-meta">
                    {view.error
                      ? $('registryUnavailable', { error: view.error })
                      : $('packages', { count: view.registry?.packages.length ?? 0 })}
                  </div>
                </div>
                <div class="ipeps-actions">
                  <button
                    type="button"
                    class="ipe-modal-btn ipe-is-small ipeps-button ipe-is-danger"
                    onClick={() => remove(view.url)}
                  >
                    {std('remove')}
                  </button>
                </div>
              </div>
            )}
          </For>
          <For each={(props.tick, store.legacyRegistries)}>
            {(url) => (
              <div class="ipeps-item ipeps-broken">
                <div class="ipeps-registry-info">
                  <div class="ipeps-item-name">{hostname(url)}</div>
                  <div class="ipeps-item-desc">
                    <div class="ipeps-url">{url}</div>
                  </div>
                  <div class="ipeps-item-meta">
                    {$('legacy.expired')}{' '}
                    <a
                      href={`${Endpoints.HOME_URL}guide/migration-1.0#expired-registries`}
                      target="_blank"
                    >
                      {$('legacy.learnMore')}
                    </a>
                  </div>
                </div>
                <div class="ipeps-actions">
                  <button
                    type="button"
                    class="ipe-modal-btn ipe-is-small ipeps-button ipe-is-danger"
                    onClick={() => store.forgetLegacyRegistry(url)}
                  >
                    {std('remove')}
                  </button>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
      <div class="ipeps-npm-sources">
        {sourceInput('registryMirror')}
        {sourceInput('npmRegistry')}
        {sourceInput('npmCdn')}
      </div>
    </details>
  )
}
