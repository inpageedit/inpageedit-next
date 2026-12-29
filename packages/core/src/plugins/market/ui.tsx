import type { InPageEdit } from '@inpageedit/engine'
import { IconLock, IconPlus, IconRefresh, IconSettings, IconTrash } from '../../ui/icons'
import { Segmented } from '../../ui/Segmented'
import { createMemo, createSignal, For, onCleanup, onSettled, Show, untrack } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import { Endpoints } from '../../constants/endpoints'
import { fromScript, httpUrl, trustedHomepage } from './guards'
import { NPM_SOURCE, type MarketService } from './index'
import type { PeerProblem } from './peer-deps'
import type { MarketPackage, MarketRegistry } from './schema'
import {
  categoryGroups,
  KNOWN_CATEGORIES,
  localizedField,
  OTHER_CATEGORY,
  packageCategories,
} from './categories'
import { packagePeople } from './people'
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
  /** `all`, a known category or `other` */
  const [category, setCategory] = createSignal('all')
  const chain = () => (props.tick, ctx.i18n.localeChain)
  const nameOf = (row: Row) => localizedField(row.pkg, 'name', chain()) || row.id
  const descriptionOf = (row: Row) => localizedField(row.pkg, 'description', chain())
  /** Known category key → its label; other values show as written */
  const categoryLabel = (c: string) =>
    (KNOWN_CATEGORIES as readonly string[]).includes(c) || c === OTHER_CATEGORY
      ? $(`category.${c}`)
      : c
  /** Rows with an action running, by row key: which action, so its button can spin */
  const [busy, setBusy] = createSignal<Map<string, string>>(new Map())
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

  /** Filter options: the groups present in the registries, with their counts */
  const categoryOptions = createMemo(() => {
    const counts = new Map<string, number>()
    for (const row of rows()) {
      for (const g of categoryGroups(row.pkg)) counts.set(g, (counts.get(g) ?? 0) + 1)
    }
    return [...KNOWN_CATEGORIES, OTHER_CATEGORY]
      .filter((c) => counts.has(c))
      .map((c) => ({ value: c, count: counts.get(c)! }))
  })

  /**
   * Whether each row was installed when the list first showed it. Order and filter read this, not
   * the live state, so a row stays put while the user installs or removes it; the list re-sorts
   * on the next visit or filter change.
   */
  let seen = new Map<string, boolean>()
  let seenFilter: string | undefined
  const visible = createMemo(() => {
    const q = search().trim().toLowerCase()
    const f = filter()
    const filterKey = `${f}\n${category()}`
    if (filterKey !== seenFilter) {
      seen = new Map()
      seenFilter = filterKey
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
      const c = category()
      if (c !== 'all' && !categoryGroups(row.pkg).includes(c)) return false
      if (!q) return true
      const p = row.pkg
      return [
        row.id,
        nameOf(row),
        p?.name,
        descriptionOf(row),
        p?.description,
        ...packagePeople(p),
        row.registryUrl,
        ...packageCategories(p).map(categoryLabel),
      ]
        .filter(Boolean)
        .some((s) => s!.toLowerCase().includes(q))
    })
    return matches.sort((a, b) => Number(isInstalled(b)) - Number(isInstalled(a)))
  })

  const run = async (key: string, task: () => Promise<unknown>, action = 'other') => {
    setBusy((s) => new Map(s).set(key, action))
    try {
      await task()
    } catch (error) {
      ctx.modal.notify('error', { content: errorText(error) })
    } finally {
      setBusy((s) => {
        const next = new Map(s)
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
    run(
      row.key,
      async () => {
        if (row.pkg?.insecure && !(await confirmInsecure(nameOf(row)))) return
        const state = await store
          .install(row.registryUrl, row.id)
          .catch(explainPeerError($('installBlocked', { name: nameOf(row) })))
        if (state === null) return
        if (state?.status === 'error') {
          ctx.modal.notify('error', { title: $('status.error'), content: state.error ?? '' })
        } else {
          ctx.modal.notify('success', {
            content: $('installed', { name: nameOf(row) }),
          })
        }
      },
      'install'
    )

  const Item = (itemProps: { row: Row }) => {
    const row = itemProps.row
    const state = () => store.getState(row.registryUrl, row.id)
    const installed = () => (props.tick, store.isInstalled(row.registryUrl, row.id))
    /** Today's April Fools' plugin: runs for the day without being installed */
    const seasonal = () =>
      (props.tick, store.installed.find((p) => p.registry === row.registryUrl && p.id === row.id))
        ?.seasonal
    const lock = () => (props.tick, store.lockOf(row.registryUrl, row.id))
    const lockNote = () => {
      const l = lock()
      if (!l) return
      return fromScript(l.source)
        ? ctx.$('preferencesUI.lockedByScript')
        : ctx.$('preferencesUI.lockedBy', { source: l.source })
    }
    const incompatible = () =>
      !installed() && row.pkg ? store.checkPackage(row.registryUrl, row.pkg) : []
    const isBusy = () => busy().has(row.key)
    /** The icon of an action's button, swapped for a spinner while that action runs */
    const iconOr = (action: string, icon: () => JSX.Element) =>
      busy().get(row.key) === action ? <span class="ipeps-button-spinner" /> : icon()
    /** Namespaces this plugin defined settings for; it registers them once it has loaded */
    const settings = () => (defsVersion(), store.settingsOf(row.registryUrl, row.id))
    /** A badge for every state but running; the switch is in the features tab */
    const status = (): string | undefined => {
      if (installed()) {
        const s = state()?.status ?? 'loading'
        return s === 'active' ? undefined : s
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
    // The official index's full name repeats on every row: a short label instead
    const registryLabel = () =>
      row.registryUrl === NPM_SOURCE
        ? 'npm'
        : row.registryUrl === store.officialRegistry
          ? $('source.official')
          : row.registry?.name || hostname(row.registryUrl)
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
            <div class="ipeps-item-name">{nameOf(row)}</div>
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
              when={
                packageCategories(row.pkg).length ||
                verified() ||
                row.pkg?.insecure ||
                row.pkg?.deprecated
              }
            >
              <div class="ipeps-tags">
                <For each={packageCategories(row.pkg)}>
                  {(c) => (
                    // Only known categories filter: an unknown one maps to "other", which a row
                    // that also lists a known category is not in, so clicking would hide the row
                    <Show
                      when={(KNOWN_CATEGORIES as readonly string[]).includes(c)}
                      fallback={<span class="ipe-tag ipeps-tag">{categoryLabel(c)}</span>}
                    >
                      <button
                        type="button"
                        class="ipe-tag ipeps-tag ipeps-category-tag"
                        title={$('category.filterBy', { category: categoryLabel(c) })}
                        onClick={() => setCategory(c)}
                      >
                        {categoryLabel(c)}
                      </button>
                    </Show>
                  )}
                </For>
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
          <Show when={descriptionOf(row)}>{(d) => <div class="ipeps-plugin-desc">{d()}</div>}</Show>
          <Show when={seasonal()}>
            <div class="ipeps-plugin-desc ipeps-builtin-note">{$('seasonal.note')}</div>
          </Show>
          <Show when={lockNote()}>
            <div class="ipe-pref-locked ipeps-builtin-note">
              <IconLock class="ipe-icon" /> {lockNote()}
            </div>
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
                            $('upgrade.blocked', { name: nameOf(row), version: v() })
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
            <Show when={packagePeople(row.pkg).join(', ')}>
              {(people) => (
                <span class="ipeps-author" title={people()}>
                  {people()}
                </span>
              )}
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
                disabled={isBusy() || !row.pkg || !!lock() || incompatible().length > 0}
                onClick={() => install(row)}
              >
                {iconOr('install', () => (
                  <IconPlus />
                ))}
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
                  onClick={() => prefsUI().openPlugin(nameOf(row), settings())}
                >
                  <IconSettings />
                </button>
              )}
            </Show>
            <Show
              when={seasonal()}
              fallback={
                <Show when={!lock()}>
                  <button
                    type="button"
                    class="ipe-modal-btn ipe-is-small ipe-is-ghost ipe-is-danger ipeps-button ipeps-icon-button"
                    title={std('remove')}
                    aria-label={std('remove')}
                    disabled={isBusy()}
                    onClick={() =>
                      run(row.key, () => store.uninstall(row.registryUrl, row.id), 'remove')
                    }
                  >
                    {iconOr('remove', () => (
                      <IconTrash />
                    ))}
                  </button>
                </Show>
              }
            >
              <button
                type="button"
                class="ipe-modal-btn ipe-is-small ipe-is-ghost ipeps-button"
                disabled={isBusy()}
                onClick={() => run(row.key, () => store.dismissSeasonal())}
              >
                {$('seasonal.dismiss')}
              </button>
            </Show>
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
      <div class="ipeps-filters">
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
        <Show when={categoryOptions().length > 1}>
          <select
            class="ipeps-category-select"
            aria-label={$('category.label')}
            value={category()}
            onChange={(e) => setCategory(e.currentTarget.value)}
          >
            <option value="all">{$('category.all')}</option>
            <For each={categoryOptions()}>
              {(o) => (
                <option value={o.value}>
                  {categoryLabel(o.value)} ({o.count})
                </option>
              )}
            </For>
          </select>
        </Show>
      </div>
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
      <p class="ipeps-links">
        {$('links.submitPrompt')}{' '}
        <a href={Endpoints.PLUGIN_SUBMIT_GUIDE_URL} target="_blank" rel="noopener">
          {$('links.submitGuide')}
        </a>
        {' · '}
        <a href={Endpoints.PLUGIN_STORE_WEBSITE_URL} target="_blank" rel="noopener">
          {$('links.website')}
        </a>
      </p>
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

  const sourceInput = (key: 'registryMirror' | 'npmRegistry' | 'npmCdn') => {
    // A site that locks a source (preferences.lock) decides it: preferences.set would throw
    const lock = () => (props.tick, ctx.preferences.getLock('market', key))
    const lockNote = () => {
      const l = lock()
      if (!l) return
      return fromScript(l.source)
        ? ctx.$('preferencesUI.lockedByScript')
        : ctx.$('preferencesUI.lockedBy', { source: l.source })
    }
    return (
      <>
        <label class="ipeps-npm-source">
          {/* The CDN label shows the template placeholders literally */}
          <span>
            {$(`sources.${key}`, { name: '{name}', version: '{version}', path: '{path}' })}
          </span>
          <input
            class="ipeps-input"
            type="text"
            value={(props.tick, store.prefs.get(key))}
            readonly={!!lock()}
            onChange={(e) => void store.prefs.set(key, e.currentTarget.value.trim())}
          />
        </label>
        <Show when={lockNote()}>
          <div class="ipe-pref-locked ipeps-builtin-note">
            <IconLock class="ipe-icon" /> {lockNote()}
          </div>
        </Show>
      </>
    )
  }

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
