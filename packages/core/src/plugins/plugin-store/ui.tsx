import type { InPageEdit } from '@inpageedit/engine'
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import { NPM_SOURCE, type PluginStoreService } from './index'
import type { PeerProblem } from './peer-deps'
import type { PluginStorePackage, PluginStoreRegistry } from './schema'
import './style.scss'

type Filter = 'all' | 'installed' | 'available'

interface RegistryView {
  url: string
  registry?: PluginStoreRegistry
  error?: string
}

interface Row {
  key: string
  registryUrl: string
  registry?: PluginStoreRegistry
  id: string
  pkg?: PluginStorePackage
}

const hostname = (url: string) => {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/**
 * The registry's homepage when it is on the registry's own origin. A registry can claim any
 * homepage (a fork that kept the official one would pose as ipe.wiki), so others are not trusted.
 */
const trustedHomepage = (registry: PluginStoreRegistry | undefined, url: string) => {
  if (!registry?.homepage) return
  try {
    return new URL(registry.homepage).origin === new URL(url, location.href).origin
      ? registry.homepage
      : undefined
  } catch {
    return
  }
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Render Solid content into a modal body; disposed with the modal. */
function modalContent(
  ctx: InPageEdit,
  view: () => JSX.Element,
  open: (content: HTMLElement) => { on: (...args: any[]) => unknown; Event: { Destroy: any } }
) {
  const content = document.createElement('div')
  content.className = 'ipe-prose'
  const dispose = render(view, content)
  const modal = open(content)
  modal.on(modal.Event.Destroy, () => void dispose())
  return modal
}

/** Render the plugin store into a settings tab; returns the cleanup. */
export function renderPluginStore(
  ctx: InPageEdit,
  store: PluginStoreService,
  container: HTMLElement
) {
  return render(() => <PluginStoreApp ctx={ctx} store={store} />, container)
}

function PluginStoreApp(props: { ctx: InPageEdit; store: PluginStoreService }) {
  const ctx = props.ctx
  const store = props.store
  const $ = (key: string, params?: Record<string, unknown>) => ctx.$(`pluginStore.${key}`, params)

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
    const offs = [
      ctx.on('preferences/changed', ({ namespace, key }) => {
        if (namespace !== 'pluginStore') return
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
      <NpmInstaller ctx={ctx} store={store} tick={tick()} />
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
  store: PluginStoreService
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
    ctx.$(`pluginStore.${key}`, params)
  )
  const std = (key: string) => (props.tick, ctx.$(`std.${key}`))

  const [search, setSearch] = createSignal('')
  const [filter, setFilter] = createSignal<Filter>('all')
  const [busy, setBusy] = createSignal<Set<string>>(new Set())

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

  const visible = createMemo(() => {
    const q = search().trim().toLowerCase()
    const f = filter()
    return rows().filter((row) => {
      const installed = store.isInstalled(row.registryUrl, row.id)
      if (f === 'installed' && !installed) return false
      if (f === 'available' && installed) return false
      if (!q) return true
      const p = row.pkg
      return [row.id, p?.name, p?.description, p?.author, row.registryUrl, p?.category]
        .filter(Boolean)
        .some((s) => s!.toLowerCase().includes(q))
    })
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

  const install = (row: Row) =>
    run(row.key, async () => {
      if (row.pkg?.insecure && !(await confirmInsecure(row.pkg.name))) return
      const state = await store.install(row.registryUrl, row.id).catch((error) => {
        if (error?.name === 'PluginPeerError') {
          ctx.modal.notify('warning', {
            title: $('installBlocked', { name: row.pkg?.name ?? row.id }),
            content: (error.problems as PeerProblem[]).map(describeProblem).join('\n'),
          })
          return null
        }
        throw error
      })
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
    const status = (): string | undefined => {
      if (installed()) return state()?.status ?? 'loading'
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
            <Show when={status()}>
              {(s) => <span class={['ipeps-badge', `ipe-is-${s()}`]}>{$(`status.${s()}`)}</span>}
            </Show>
          </div>
          <div class="ipeps-tags">
            <Show
              when={trustedHomepage(row.registry, row.registryUrl)}
              fallback={
                <span
                  class={{
                    'ipeps-tag': true,
                    'ipeps-registry-tag': true,
                    'ipeps-broken': !row.registry,
                  }}
                  title={row.registryUrl}
                >
                  {registryLabel()}
                </span>
              }
            >
              {(homepage) => (
                <a
                  class="ipeps-tag ipeps-registry-tag"
                  href={homepage()}
                  target="_blank"
                  title={row.registryUrl}
                >
                  {registryLabel()}
                </a>
              )}
            </Show>
            <span class="ipeps-plugin-id ipeps-tag">{row.id}</span>
            <Show when={row.pkg?.category}>{(c) => <span class="ipeps-tag">{c()}</span>}</Show>
            <Show when={row.pkg?.verified}>
              <span class="ipeps-tag ipe-is-verified">{$('tag.verified')}</span>
            </Show>
            <Show when={row.pkg?.insecure}>
              <span class="ipeps-tag ipe-is-insecure" title={$('insecure.hint')}>
                {$('tag.insecure')}
              </span>
            </Show>
            <Show when={row.pkg?.deprecated}>
              <span class="ipeps-tag ipe-is-deprecated">{$('tag.deprecated')}</span>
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
                  class="ipeps-button ipe-is-primary"
                  disabled={isBusy()}
                  onClick={() => run(row.key, () => store.upgrade(row.registryUrl, row.id))}
                >
                  {$('upgrade.button', { version: v() })}
                </button>
              </div>
            )}
          </Show>
          <div class="ipeps-plugin-meta">
            <Show when={shown()?.version}>
              <span class="ipeps-version">v{shown()!.version}</span>
            </Show>
            <Show when={row.pkg?.downloads}>
              <span class="ipeps-downloads">
                ⬇ {$('downloads', { count: row.pkg!.downloads })}
              </span>
            </Show>
            <Show when={row.pkg?.author}>
              <span class="ipeps-author">👤 {row.pkg!.author}</span>
            </Show>
            <Show when={row.pkg?.license}>
              <span class="ipeps-license">📜 {row.pkg!.license}</span>
            </Show>
          </div>
        </div>
        <div class="ipeps-actions">
          <Show
            when={installed()}
            fallback={
              <button
                type="button"
                class="ipeps-button ipe-is-primary"
                disabled={isBusy() || !row.pkg || incompatible().length > 0}
                onClick={() => install(row)}
              >
                {std('install')}
              </button>
            }
          >
            <button
              type="button"
              class="ipeps-button ipe-is-ghost"
              disabled={isBusy()}
              onClick={() =>
                run(row.key, () => store.setEnabled(row.registryUrl, row.id, !enabled()))
              }
            >
              {enabled() ? std('disable') : std('enable')}
            </button>
            <button
              type="button"
              class="ipeps-button ipe-is-danger"
              disabled={isBusy()}
              onClick={() => run(row.key, () => store.uninstall(row.registryUrl, row.id))}
            >
              {std('remove')}
            </button>
          </Show>
        </div>
      </div>
    )
  }

  return (
    <section id="ipe-plugin-install-manager">
      <div class="ipeps-header">
        <div class="ipeps-header-title">{$('plugins')}</div>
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
        <select
          class="ipeps-input ipeps-select"
          value={filter()}
          onChange={(e) => setFilter(e.currentTarget.value as Filter)}
        >
          <option value="all">{$('filter.all')}</option>
          <option value="installed">{$('filter.installed')}</option>
          <option value="available">{$('filter.available')}</option>
        </select>
        <button
          type="button"
          class={{
            'ipeps-button': true,
            'ipe-is-primary': true,
            'ipeps-refreshing': props.refreshing,
          }}
          disabled={props.refreshing || !props.registries.length}
          onClick={() => props.onRefresh()}
        >
          {props.refreshing ? $('refreshing') : std('refresh')}
        </button>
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
    </section>
  )
}

function RegistryManager(props: {
  ctx: InPageEdit
  store: PluginStoreService
  registries: RegistryView[]
  loaded: boolean
  tick: number
}) {
  const ctx = props.ctx
  const store = props.store
  const $ = (key: string, params?: Record<string, unknown>) => (
    props.tick,
    ctx.$(`pluginStore.${key}`, params)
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
    <section id="ipe-registry-manager">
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
          class="ipeps-button ipe-is-primary"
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
                class="ipeps-button ipe-is-primary"
                disabled={adding()}
                onClick={() => add(store.defaultRegistry)}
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
                    <Show when={view.registry?.homepage}>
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
                    class="ipeps-button ipe-is-danger"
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
                  <div class="ipeps-item-meta">{$('legacy.notSupported')}</div>
                </div>
                <div class="ipeps-actions">
                  <button
                    type="button"
                    class="ipeps-button ipe-is-danger"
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
    </section>
  )
}

/** Install a package straight from npm: preview what it is, then install on confirmation. */
function NpmInstaller(props: { ctx: InPageEdit; store: PluginStoreService; tick: number }) {
  const ctx = props.ctx
  const store = props.store
  const $ = (key: string, params?: Record<string, unknown>) => (
    props.tick,
    ctx.$(`pluginStore.${key}`, params)
  )
  const std = (key: string) => (props.tick, ctx.$(`std.${key}`))

  const [spec, setSpec] = createSignal('')
  const [busy, setBusy] = createSignal(false)

  const describeProblem = (p: PeerProblem) => {
    if (p.type === 'version')
      return $('problem.version', { name: p.name, range: p.range, found: p.found })
    if (p.type === 'missing') return $('problem.missing', { name: p.name, range: p.range })
    return $('problem.invalid', { name: p.name, range: p.range })
  }

  const inspect = async () => {
    const input = spec().trim()
    if (!input || busy()) return
    setBusy(true)
    try {
      const { info, range, problems } = await store.inspectNpm(input)
      const rows: [string, string | undefined][] = [
        [$('npm.field.package'), `${info.name}@${info.version}`],
        [$('npm.field.follows'), range],
        [$('npm.field.description'), info.description],
        [$('npm.field.author'), info.author],
        [$('npm.field.license'), info.license],
        [$('npm.field.repository'), info.repository ?? info.homepage],
        [$('npm.field.entry'), [info.manifest.entry, ...(info.manifest.styles ?? [])].join(', ')],
        [
          $('npm.field.peers'),
          Object.entries(info.peerDependencies ?? {})
            .map(([n, r]) => `${n} ${r}`)
            .join(', ') || undefined,
        ],
      ]
      const modal = modalContent(
        ctx,
        () => (
          <>
            <table class="ipeps-npm-meta">
              <tbody>
                <For each={rows.filter(([, v]) => v)}>
                  {([k, v]) => (
                    <tr>
                      <th>{k}</th>
                      <td>{v}</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
            <Show
              when={problems.length}
              fallback={<p class="ipeps-npm-warning">⚠️ {$('npm.warning')}</p>}
            >
              <p>
                <strong>{$('installBlocked', { name: info.name })}</strong>
              </p>
              <ul class="ipeps-plugin-reasons">
                <For each={problems}>{(p) => <li>{describeProblem(p)}</li>}</For>
              </ul>
            </Show>
          </>
        ),
        (content) =>
          ctx.modal.dialog({
            title: $('npm.previewTitle'),
            content,
            buttons: [
              { label: std('cancel'), className: 'ipe-is-ghost', method: (_, m) => m.close() },
              ...(problems.length
                ? []
                : [
                    {
                      label: std('install'),
                      className: 'ipe-is-danger',
                      method: (_: unknown, m: { close: () => void }) => {
                        m.close()
                        void installNow(input, info.name)
                      },
                    },
                  ]),
            ],
          })
      )
      return modal
    } catch (error) {
      ctx.modal.notify('error', { content: errorText(error) })
    } finally {
      setBusy(false)
    }
  }

  const installNow = async (input: string, name: string) => {
    setBusy(true)
    try {
      const state = await store.installNpm(input)
      if (state?.status === 'error') {
        ctx.modal.notify('error', { title: $('status.error'), content: state.error ?? '' })
      } else {
        setSpec('')
        ctx.modal.notify('success', { content: $('installed', { name }) })
      }
    } catch (error) {
      ctx.modal.notify('error', { content: errorText(error) })
    } finally {
      setBusy(false)
    }
  }

  const sourceInput = (key: 'npmRegistry' | 'npmCdn') => (
    <label class="ipeps-npm-source">
      {/* The CDN label shows the template placeholders literally */}
      <span>{$(`npm.${key}`, { name: '{name}', version: '{version}', path: '{path}' })}</span>
      <input
        class="ipeps-input"
        type="text"
        value={(props.tick, store.prefs.get(key))}
        onChange={(e) => void store.prefs.set(key, e.currentTarget.value.trim())}
      />
    </label>
  )

  return (
    <section id="ipe-plugin-npm-installer">
      <div class="ipeps-header">
        <div class="ipeps-header-title">{$('npm.title')}</div>
        <div class="ipeps-input-wrapper">
          <input
            class="ipeps-input ipeps-with-icon"
            type="text"
            value={spec()}
            placeholder={$('npm.placeholder')}
            disabled={busy()}
            onInput={(e) => setSpec(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void inspect()
              }
            }}
          />
          <div class="ipeps-input-icon">📥</div>
        </div>
        <button
          type="button"
          class="ipeps-button ipe-is-primary"
          disabled={busy() || !spec().trim()}
          onClick={() => inspect()}
        >
          {busy() ? std('loading') : $('npm.inspect')}
        </button>
      </div>
      <details class="ipeps-npm-sources">
        <summary>{$('npm.sources')}</summary>
        {sourceInput('npmRegistry')}
        {sourceInput('npmCdn')}
      </details>
    </section>
  )
}
