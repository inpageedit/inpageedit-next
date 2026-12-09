import { lazy, type InPageEdit } from '@inpageedit/engine'
import {
  FLAGS_DB,
  isInstalledValue,
  pluginKey,
  PLUGINS_NAMESPACE,
  readInstalled,
  seasonalAllowed,
  seasonalToday,
  type InstalledValue,
} from './prefs'

const Runtime = /*#__PURE__*/ lazy(() => import('./index'))

/**
 * The market as installed at startup: preferences, the two settings tabs, and the decision to load
 * the runtime (`ctx.market`). Most users install no plugin, so the runtime and its UI are fetched
 * only when a plugin is installed, the seasonal plugin is due, or a market tab opens.
 */
export const Market = {
  name: 'market-entry',
  inject: ['preferences', 'storage', 'loader'],
  apply(ctx: InPageEdit) {
    let runtimeLoaded = false
    const loadRuntime = () => {
      if (runtimeLoaded) return
      runtimeLoaded = true
      ctx.plugin(Runtime)
    }

    // A plugin that requires `market` (e.g. a common.js module calling `loadPackage`) gets it.
    // Optional injections do not force the download.
    ctx.on('internal/runtime', (runtime) => {
      const want = (runtime.inject as Record<string, { required?: boolean }>)?.market
      if (runtime.uid !== null && want?.required) loadRuntime()
    })

    ctx.on('preferences/changed', ({ namespace }) => {
      if (namespace === PLUGINS_NAMESPACE && readInstalled(ctx).length) loadRuntime()
    })

    /** Resolves once the runtime is up */
    const whenMarket = () =>
      new Promise<void>((resolve) => {
        const fork = ctx.inject(['market'], () => {
          resolve()
          queueMicrotask(() => fork.dispose())
        })
      })
    type Mount = (ctx: InPageEdit, market: InPageEdit['market'], el: HTMLElement) => () => void
    /** A tab whose UI chunk and the runtime it drives load when the tab first renders */
    const tab = (importMount: () => Promise<Mount>) => (container: HTMLElement) => {
      loadRuntime()
      let cleanup: (() => void) | undefined
      let gone = false
      void Promise.all([importMount(), whenMarket()]).then(([mount]) => {
        if (!gone) cleanup = mount(ctx, ctx.market, container)
      })
      return () => {
        gone = true
        cleanup?.()
      }
    }

    ctx.inject(['preferencesUI'], (ctx) => {
      ctx.preferencesUI.defineCategory({
        name: 'features',
        label: 'preferencesUI.category.features',
        index: 80,
        render: tab(() => import('./features').then((m) => m.renderFeatures)),
      })
      ctx.preferencesUI.defineCategory({
        name: 'market',
        label: 'preferencesUI.category.market',
        index: 90,
        render: tab(() => import('./ui').then((m) => m.renderMarket)),
      })
    })

    ctx.effect(() => {
      let active = true
      void (async () => {
        await migrateArray(ctx)
        // The startup queues common.js modules on `ready` before this plugin starts, so their
        // locks and defaults (`loader.seasonal`, preinstalled plugins) are in place after it
        await ctx.ready
        if (!active) return
        if (readInstalled(ctx).length) return loadRuntime()
        const seasonal = seasonalToday()
        if (!seasonal || !seasonalAllowed(ctx)) return
        const flags = ctx.storage.createDatabase<number>(FLAGS_DB, { scope: 'global' })
        if (active && !(await flags.get(seasonal.flag))) loadRuntime()
      })()
      return () => {
        active = false
      }
    })
  },
}

/** Up to 1.0 alphas the installed plugins were one array, `market.plugins`: one key each now. */
async function migrateArray(ctx: InPageEdit) {
  const legacy = ctx.preferences.get('market', 'plugins')
  if (!Array.isArray(legacy)) return
  for (const entry of legacy) {
    if (!entry || typeof entry.registry !== 'string' || typeof entry.id !== 'string') continue
    const key = pluginKey(entry.registry, entry.id)
    const value: InstalledValue = entry.range ? { range: entry.range } : {}
    if (!isInstalledValue(ctx.preferences.get(PLUGINS_NAMESPACE, key))) {
      await ctx.preferences.set(PLUGINS_NAMESPACE, key, value)
    }
  }
  await ctx.preferences.set('market', 'plugins', undefined)
}
