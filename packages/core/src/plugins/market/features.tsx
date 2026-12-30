import type { InPageEdit } from '@inpageedit/engine'
import { IconLock, IconSettings } from '../../ui/icons'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import { Endpoints } from '../../constants/endpoints'
import { loaderIdOf, NPM_SOURCE, type MarketService } from './index'
import { fromScript } from './guards'
import { localizedField } from './categories'
import './style.scss'

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Render the features tab: a switch for each built-in feature and each installed plugin. */
export function renderFeatures(ctx: InPageEdit, store: MarketService, container: HTMLElement) {
  return render(() => <FeaturesApp ctx={ctx} store={store} />, container)
}

interface SwitchRowProps {
  ctx: InPageEdit
  /** Loader id of the switch */
  id: string
  title: string
  description?: string
  required?: boolean
  /** Problem the plugin has, shown under its description */
  problem?: string
  /** Settings forms the plugin defined */
  settings: string[]
  busy: boolean
  onToggle: (enabled: boolean) => void
  version: number
}

function SwitchRow(props: SwitchRowProps) {
  const ctx = props.ctx
  const $ = (key: string, params?: Record<string, unknown>) => (
    props.version,
    ctx.$(`market.${key}`, params)
  )
  const enabled = () => (props.version, ctx.loader.isEnabled(props.id))
  const lock = () => (props.version, ctx.loader.getLock(props.id))
  const packs = () => (props.version, ctx.loader.loadedBy(props.id))
  const note = () => {
    if (props.required) return $('builtin.required')
    const l = lock()
    if (l) {
      return fromScript(l.source)
        ? ctx.$('preferencesUI.lockedByScript')
        : ctx.$('preferencesUI.lockedBy', { source: l.source })
    }
  }
  return (
    <div class="ipeps-item" data-feature={props.id}>
      <div class="ipeps-plugin-info">
        <div class="ipeps-plugin-header">
          <div class="ipeps-item-name">{props.title}</div>
        </div>
        <Show when={props.description}>
          <div class="ipeps-plugin-desc">{props.description}</div>
        </Show>
        <Show when={props.problem}>
          <div class="ipeps-plugin-desc ipeps-builtin-note ipeps-problem">{props.problem}</div>
        </Show>
        <Show when={note()}>
          <div class="ipe-pref-locked ipeps-builtin-note">
            <IconLock class="ipe-icon" /> {note()}
            <Show when={props.required}>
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
        <Show when={props.settings.length ? ctx.get('preferencesUI') : undefined}>
          {(prefsUI) => (
            <button
              type="button"
              class="ipe-modal-btn ipe-is-small ipe-is-ghost ipeps-button ipeps-icon-button"
              title={$('settings')}
              aria-label={$('settings')}
              onClick={() => prefsUI().openPlugin(props.title, props.settings)}
            >
              <IconSettings />
            </button>
          )}
        </Show>
        <input
          type="checkbox"
          role="switch"
          class="ipe-switch"
          title={enabled() ? ctx.$('std.disable') : ctx.$('std.enable')}
          aria-label={enabled() ? ctx.$('std.disable') : ctx.$('std.enable')}
          checked={enabled()}
          disabled={props.required || !!lock() || props.busy}
          onChange={(e) => props.onToggle(e.currentTarget.checked)}
        />
      </div>
    </div>
  )
}

function FeaturesApp(props: { ctx: InPageEdit; store: MarketService }) {
  const ctx = props.ctx
  const store = props.store
  const [version, setVersion] = createSignal(0)
  const bump = () => setVersion((v) => v + 1)
  for (const event of [
    'loader/changed',
    'preferences/changed',
    'preferences/definitions-changed',
    'i18n/changed',
  ] as const) {
    onCleanup(ctx.on(event, bump))
  }
  const $ = (key: string, params?: Record<string, unknown>) => (
    version(),
    ctx.$(`market.${key}`, params)
  )
  const text = (key?: string) => (key ? (version(), ctx.i18n.text(key)) : undefined)
  const chain = () => (version(), ctx.i18n.localeChain)

  const [busy, setBusy] = createSignal<string>()
  const run = async (id: string, task: () => Promise<unknown>) => {
    setBusy(id)
    try {
      await task()
    } catch (error) {
      ctx.modal.notify('error', { content: errorText(error) })
    } finally {
      setBusy(undefined)
    }
  }

  const builtin = () => (version(), ctx.loader.list('builtin'))
  /** Settings forms defined by a feature's plugins */
  const settingsOf = (id: string) => {
    version()
    const plugin = ctx.loader.get(id)?.plugin
    const runtime = plugin && ctx.registry.get(plugin as any)
    if (!runtime) return []
    return ctx.preferences
      .getDefinitions()
      .filter((d) => d.form && d.scopes.includes(runtime))
      .map((d) => d.namespace)
  }

  // Today's seasonal plugin is not installed: the market tab is where it is dismissed
  const installed = () => (version(), store.installed.filter((p) => !p.seasonal))
  /** Only what keeps a plugin from running; the switch already shows on and off */
  const problemOf = (registry: string, id: string) => {
    const s = store.getState(registry, id)
    if (s?.status === 'missing') return $(`missing.${s.missing}`)
    if (s?.status === 'blocked' || s?.status === 'error') return $(`status.${s.status}`)
  }

  return (
    <div id="ipe-features-app">
      <section class="ipeps-builtin">
        <div class="ipeps-header-title">{$('builtin.title')}</div>
        <p class="ipeps-builtin-intro">{$('builtin.description')}</p>
        <div class="ipeps-list">
          <For each={builtin()}>
            {(entry) => (
              <SwitchRow
                ctx={ctx}
                id={entry.id}
                title={text(entry.title) ?? entry.id}
                description={text(entry.description)}
                required={entry.required}
                settings={settingsOf(entry.id)}
                busy={busy() === entry.id}
                version={version()}
                onToggle={(on) => run(entry.id, () => ctx.loader.setEnabled(entry.id, on))}
              />
            )}
          </For>
        </div>
      </section>
      <section class="ipeps-builtin">
        <div class="ipeps-header-title">{$('featuresTab.plugins')}</div>
        <p class="ipeps-builtin-intro">{$('featuresTab.pluginsHint')}</p>
        <Show
          when={installed().length}
          fallback={<p class="ipeps-builtin-intro">{$('featuresTab.noPlugins')}</p>}
        >
          <div class="ipeps-list">
            <For each={installed()}>
              {(p) => {
                const state = () => store.getState(p.registry, p.id)
                const id = loaderIdOf(p.registry, p.id)
                const source = p.registry === NPM_SOURCE ? 'npm' : undefined
                return (
                  <SwitchRow
                    ctx={ctx}
                    id={id}
                    title={localizedField(state()?.pkg, 'name', chain()) || p.id}
                    description={localizedField(state()?.pkg, 'description', chain()) ?? source}
                    problem={problemOf(p.registry, p.id)}
                    settings={store.settingsOf(p.registry, p.id)}
                    busy={busy() === id}
                    version={version()}
                    onToggle={(on) => run(id, () => store.setEnabled(p.registry, p.id, on))}
                  />
                )
              }}
            </For>
          </div>
        </Show>
      </section>
    </div>
  ) as JSX.Element
}
