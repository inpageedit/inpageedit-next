import { Service, Schema, type InPageEdit } from '@inpageedit/engine'
import {
  BUILTIN_SITE_ADAPTERS,
  createClassBasedAdapter,
  type SiteThemeAdapter,
  type ThemeMode,
} from './adapters'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

declare module '@inpageedit/engine' {
  interface InPageEdit {
    theme: ThemeService
  }
  interface Events {
    'theme/changed'(payload: { theme: ThemeMode }): void
  }
}

const ThemePreferences = Schema.object({
  theme: Schema.union(['auto', 'light', 'dark', 'site']).default('auto'),
})

export class ThemeService extends Service {
  static inject = ['preferences', 'i18n']

  private media?: MediaQueryList
  private adapters: SiteThemeAdapter[] = []
  private activeAdapter: SiteThemeAdapter | null = null
  private applying = false
  private queued = false
  private readonly prefs

  constructor(public ctx: InPageEdit) {
    super(ctx, 'theme', true)
    ctx.i18n.define(
      'theme',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('theme', {
      schema: ThemePreferences,
      form: {
        category: 'general',
        index: -80,
        title: '.title',
        fields: [
          {
            key: 'theme',
            type: 'select',
            label: '.label',
            optionLabels: {
              auto: '.auto',
              light: '.light',
              dark: '.dark',
              site: '.site',
            },
          },
        ],
      },
    })
    for (const config of BUILTIN_SITE_ADAPTERS) {
      this.adapters.push(createClassBasedAdapter(config))
    }
    this.resolveActiveAdapter()
    ctx.effect(() => {
      this.media = window.matchMedia('(prefers-color-scheme: dark)')
      const onChange = () => this.applyTheme()
      this.media.addEventListener('change', onChange)
      return () => {
        this.media?.removeEventListener('change', onChange)
        this.activeAdapter?.stopObserving()
      }
    })
    this.prefs.watch('theme', () => this.applyTheme())
    this.applyTheme()
  }

  /** Register a skin adapter (removed with the caller). Later adapters take priority. */
  registerSiteThemeAdapter(adapter: SiteThemeAdapter) {
    return this.ctx.effect(() => {
      this.adapters.unshift(adapter)
      this.resolveActiveAdapter()
      this.applyTheme()
      return () => {
        this.adapters = this.adapters.filter((a) => a !== adapter)
        this.resolveActiveAdapter()
        this.applyTheme()
      }
    })
  }

  /** An adapter that stops being active must stop observing, or its observer outlives it. */
  private resolveActiveAdapter() {
    const next = this.adapters.find((a) => a.match()) ?? null
    if (next !== this.activeAdapter) this.activeAdapter?.stopObserving()
    this.activeAdapter = next
  }

  /**
   * Re-entrancy guard: on some skins changing body classes triggers third-party observers that
   * change them again, which re-triggers our site-theme observer. Queue one rerun instead of
   * recursing (the recursion once spawned thousands of listeners on Fandom).
   */
  applyTheme() {
    if (this.applying) {
      this.queued = true
      return
    }
    this.applying = true
    try {
      const pref = this.prefs.get('theme')
      if (pref === 'site' && this.activeAdapter) {
        this.activeAdapter.startObserving(() => this.applyTheme())
      } else {
        this.activeAdapter?.stopObserving()
      }
      const theme = this.resolveTheme(pref)
      const root = document.body
      // Skip redundant writes: they wake up MutationObservers on the body
      if (root.getAttribute('data-ipe-theme') !== theme) {
        root.setAttribute('data-ipe-theme', theme)
        this.ctx.emit('theme/changed', { theme })
      }
    } finally {
      this.applying = false
      if (this.queued) {
        this.queued = false
        this.applyTheme()
      }
    }
  }

  private resolveTheme(pref: string): ThemeMode {
    if (pref === 'light' || pref === 'dark') return pref
    if (pref === 'site' && this.activeAdapter) return this.activeAdapter.getCurrentTheme()
    return this.media?.matches ? 'dark' : 'light'
  }

  get currentTheme(): ThemeMode {
    return document.body.getAttribute('data-ipe-theme') === 'dark' ? 'dark' : 'light'
  }
}
