import { Service, Schema, type Database, type InPageEdit } from '@inpageedit/engine'
import { createSignal, Show } from 'solid-js'
import { render } from '@solidjs/web'
import { Endpoints } from '../../constants/endpoints'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

export interface IPEBeaconPayload {
  siteApi: string
  siteName?: string
  userId: number
  userName: string
  version?: string
  usages: IPEBeaconUsage[]
}

export interface IPEBeaconUsage {
  ts: number
  feature: string
  subtype?: string
  page?: string
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    analytics: AnalyticsService
  }
  interface Events {
    /** Report a usage from any plugin; dropped unless the user opted in */
    'analytics/event'(payload: { feature: string; subtype?: string; page?: string }): void
  }
}

const Preferences = Schema.object({ enabled: Schema.boolean().default(false) })

const MAX_QUEUE_SIZE = 50
const INTERVAL_MS = 60 * 1000

const DASH_URL = import.meta.env.PROD ? Endpoints.ANALYTICS_DASH_URL : 'http://localhost:20105'
const API_BASE = import.meta.env.PROD
  ? Endpoints.ANALYTICS_API_BASE
  : 'http://localhost:20105/api/v6'

/**
 * Opt-in usage reporting to InPageEdit Analytics. Nothing is queued or sent until the user
 * enables `analytics.enabled`; the first start asks once.
 */
export class AnalyticsService extends Service {
  static inject = ['preferences', 'i18n', 'wiki', 'storage', 'modal']

  readonly prefs
  private readonly db: Database<number>
  private queue: IPEBeaconUsage[] = []

  constructor(public ctx: InPageEdit) {
    super(ctx, 'analytics', true)
    ctx.i18n.define(
      'analytics',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('analytics', {
      schema: Preferences,
      form: {
        category: 'analytics',
        title: '.prefs.title',
        fields: [{ key: 'enabled', type: 'boolean', label: '.prefs.enabled' }],
      },
    })
    this.db = ctx.storage.createDatabase('analytics', { scope: 'global' })
    ctx.inject(['preferencesUI'], (ctx) => {
      ctx.preferencesUI.defineCategory({
        name: 'analytics',
        label: 'analytics.prefs.category',
        index: 95,
      })
      ctx.preferencesUI.customPanel('analytics', (container, form) =>
        render(() => this.Panel(() => !!form.get('enabled')), container)
      )
    })
    this.prefs.watch('enabled', (enabled) => {
      if (!enabled) this.queue = []
    })
    ctx.on('i18n/changed', () => this.language[1]((v) => v + 1))
    this.listen()
    this.setupFlush()
  }

  private get logger() {
    return this.ctx.logger('ANALYTICS')
  }

  protected start() {
    void this.askOnce()
  }

  get enabled() {
    return this.prefs.get('enabled')
  }

  /** Queue one usage; sent within a minute, or at once when the queue is full. */
  addEvent(feature: string, subtype?: string, page?: string) {
    if (!feature || !this.enabled) return this
    this.queue.push({ ts: Date.now(), feature, subtype, page })
    if (this.queue.length >= MAX_QUEUE_SIZE) void this.flush()
    return this
  }

  private listen() {
    const ctx = this.ctx
    ctx.on('analytics/event', (payload) => {
      if (payload) this.addEvent(payload.feature, payload.subtype, payload.page)
    })
    ctx.on('quick-edit/loaded', (session) => {
      this.addEvent('quick-edit', undefined, session.page.title)
    })
    ctx.on('quick-edit/submitted', (session) => {
      this.addEvent('quick-edit', 'submit', session.page.title)
    })
    // Every listener below is inert unless that feature's plugin is installed
    ctx.on('toolbox/button-clicked', ({ id }) => {
      this.addEvent('toolbox', `button-clicked#${id || 'unknown'}`)
    })
    ctx.on('quick-preview-ui/loaded', ({ title }) => {
      this.addEvent('quick-preview', 'loaded', title)
    })
    ctx.on('quick-diff-ui/loaded', ({ compare }) => {
      this.addEvent('quick-diff', 'loaded', compare.fromtitle)
    })
    ctx.on('quick-move/moved', () => this.addEvent('quick-move', 'submit'))
    ctx.on('quick-redirect/created', (options) => {
      this.addEvent('quick-redirect', 'submit', options.to || undefined)
    })
    ctx.on('quick-upload/before-upload', ({ request }) => {
      this.addEvent('quick-upload', undefined, request.filename || undefined)
    })
    ctx.on('in-article-links/anchor-clicked', ({ action }) => {
      this.addEvent(
        'in-article-links',
        action.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
      )
    })
    // The event category stays "plugin-store": the analytics server groups past data by it
    ctx.on('market/plugin-installed', ({ registry, pkg }) => {
      this.addEvent('plugin-store', 'plugin-installed', `${pkg.id}@${registry?.name ?? 'npm'}`)
    })
    ctx.on('market/plugin-uninstalled', ({ url, id, registry }) => {
      this.addEvent('plugin-store', 'plugin-uninstalled', `${id}@${registry?.name ?? url}`)
    })
  }

  private setupFlush() {
    this.ctx.effect(() => {
      const timer = setInterval(() => void this.flush(), INTERVAL_MS)
      const onHidden = () => {
        if (document.visibilityState === 'hidden') void this.flush()
      }
      const onLeave = () => void this.flush()
      document.addEventListener('visibilitychange', onHidden)
      window.addEventListener('pagehide', onLeave)
      return () => {
        clearInterval(timer)
        document.removeEventListener('visibilitychange', onHidden)
        window.removeEventListener('pagehide', onLeave)
        void this.flush()
      }
    })
  }

  /** Send queued usages. Uses `sendBeacon` so it survives page unload. */
  async flush(): Promise<boolean> {
    if (!this.queue.length) return true
    if (!this.enabled) {
      this.queue = []
      return true
    }
    const usages = this.queue.splice(0, this.queue.length)
    const wiki = this.ctx.wiki
    const payload: IPEBeaconPayload = {
      siteApi: wiki.getScriptUrl('api'),
      siteName: wiki.general.sitename,
      userId: wiki.userInfo.id,
      userName: wiki.userInfo.name,
      version: this.ctx.version.split('-')[0],
      usages,
    }
    const body = JSON.stringify(payload)
    const endpoint = `${API_BASE}/submit`
    if (navigator.sendBeacon?.(endpoint, body)) {
      this.logger.debug('Beacon sent', payload)
      return true
    }
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      })
      return res.ok
    } catch (error) {
      this.logger.debug('Failed to send usages', error)
      return false
    }
  }

  /** Bumped on language change; reading it makes `$` reactive in the panels */
  private readonly language = createSignal(0)

  private $(key: string, params?: Record<string, unknown>) {
    this.language[0]()
    return this.ctx.$(`analytics.${key}`, params)
  }

  private DataList = () => (
    <ul style={{ 'list-style': 'auto', 'padding-left': '1.5em' }}>
      <li>
        <strong>{this.$('data.usage')}</strong>: {this.$('data.usageDetail')}
      </li>
      <li>
        <strong>{this.$('data.user')}</strong>: {this.$('data.userDetail')}
      </li>
      <li>
        <strong>{this.$('data.site')}</strong>: {this.$('data.siteDetail')}
      </li>
    </ul>
  )

  /** The intro, then the user's own stats once sharing is on (the charts are their own chunk) */
  private Panel = (enabled: () => boolean) => {
    const [profile, setProfile] = createSignal<typeof import('./Profile').AnalyticsProfile>()
    const url = `${API_BASE}/profile?${new URLSearchParams({
      siteApi: this.ctx.wiki.getScriptUrl('api'),
      mwUserId: String(this.ctx.wiki.userInfo.id),
    })}`
    const load = () => {
      if (!profile()) void import('./Profile').then((m) => setProfile(() => m.AnalyticsProfile))
      return true
    }
    return (
      <>
        <this.Intro open={!enabled()} />
        <Show when={this.ctx.wiki.userInfo.id > 0}>
          <Show
            when={enabled() && load() && profile()}
            fallback={
              <Show when={!enabled()}>
                <p class="ipe-analytics-off">{this.$('profile.off')}</p>
              </Show>
            }
          >
            {(Profile) => {
              const View = Profile()
              return <View ctx={this.ctx} url={url} $={(key, params) => this.$(key, params)} />
            }}
          </Show>
        </Show>
      </>
    )
  }

  private Intro = (props: { open?: boolean }) => {
    const myData = `${DASH_URL}/_redirect/user?${new URLSearchParams({
      siteApi: this.ctx.wiki.getScriptUrl('api'),
      mwUserId: String(this.ctx.wiki.userInfo.id),
    })}`
    return (
      // Open while sharing is off, to explain it; folded once on, so the stats come first
      <details class="ipe-pref-more ipe-prose ipe-analytics-intro" open={props.open}>
        <summary>{this.$('data.title')}</summary>
        <this.DataList />
        <p>
          <strong>{this.$('noSensitive')}</strong>
        </p>
        <p>{this.$('intro')}</p>
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <a
            href={DASH_URL}
            target="_blank"
            rel="noopener noreferrer"
            class="ipe-modal-btn ipe-is-default"
            style={{ 'text-align': 'center' }}
          >
            {this.$('platform')}
          </a>
          <a
            href={myData}
            target="_blank"
            rel="noopener noreferrer"
            class="ipe-modal-btn ipe-is-default"
            style={{ 'text-align': 'center' }}
          >
            {this.$('myData')}
          </a>
        </div>
      </details>
    )
  }

  /**
   * Ask for consent until the user answers, once per browser, unless code locked the value.
   * Closing the toast with × is not an answer: it asks again on the next page load.
   */
  private async askOnce() {
    const shownKey = 'confirm-shown'
    if (this.enabled || this.ctx.preferences.getLock('analytics', 'enabled')) return
    if (await this.db.get(shownKey)) return
    if (!this.ctx.scope.isActive) return
    const content = document.createElement('div')
    const dispose = render(
      () => (
        <div>
          <p>{this.$('ask.content')}</p>
          <p>{this.$('data.title')}</p>
          <this.DataList />
          <p>
            <strong>{this.$('noSensitive')}</strong>
          </p>
        </div>
      ),
      content
    )
    const modal = this.ctx.modal.notify(
      'confirm',
      {
        title: this.$('ask.title'),
        content,
        okBtn: { label: this.ctx.$('std.enable') },
        cancelBtn: { label: this.ctx.$('std.disable') },
        closeAfter: 0,
      },
      (result) => {
        void this.db.set(shownKey, 1)
        void this.prefs.set('enabled', result).then(() => {
          if (result) this.addEvent('analytics', 'enabled')
        })
      }
    )
    // Answered elsewhere: a lock from a common.js that loaded late, the settings panel, another
    // tab. The buttons would do nothing now, so the toast goes away.
    const off = this.prefs.watch('enabled', () => {
      if (this.enabled || this.ctx.preferences.getLock('analytics', 'enabled')) modal.close()
    })
    modal.on(modal.Event.Destroy, () => {
      off()
      dispose()
    })
  }
}

export default AnalyticsService
