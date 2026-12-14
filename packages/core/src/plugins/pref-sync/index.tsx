import { Service, WatchlistAction, type InPageEdit, type IWikiTitle } from '@inpageedit/engine'
import { createSignal, For, onSettled, Show } from 'solid-js'
import { render, type JSX } from '@solidjs/web'
import { mapLegacyPreferences } from '../../bootstrap/migrate-0.19'
import { withoutNewPluginSources } from './plugin-sources'
import { OFFICIAL_REGISTRY, PLUGINS_NAMESPACE } from '../market/prefs'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'

export interface PrefSyncImportResult {
  /** "namespace.key" entries written */
  imported: string[]
  /** Invalid or locked entries that were left untouched */
  skipped: string[]
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    prefSync: PrefSyncService
  }
}

const USER_PAGE_SUFFIX = 'ipe-prefs.json'

/**
 * The "Sync" settings tab: back up preferences to a JSON user subpage, and import/export them
 * as files. Files from 0.19 are accepted; renamed keys are mapped to their 1.0 names.
 */
export class PrefSyncService extends Service {
  static inject = ['preferences', 'preferencesUI', 'modal', 'i18n', 'wiki', 'wikiTitle', 'wikiPage']

  constructor(public ctx: InPageEdit) {
    super(ctx, 'prefSync', true)
    ctx.i18n.define(
      'prefSync',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    ctx.preferencesUI.defineCategory({
      name: 'pref-sync',
      label: 'prefSync.title',
      index: 98,
      render: (container) => render(() => this.Panel(), container),
    })
  }

  private get logger() {
    return this.ctx.logger('PREF_SYNC')
  }

  /** `User:<name>/ipe-prefs.json`, or null for anonymous users. */
  getUserPageTitle(): IWikiTitle | null {
    const { id, name } = this.ctx.wiki.userInfo
    if (!id || !name) return null
    return this.ctx.wikiTitle.newTitle(`User:${name}/${USER_PAGE_SUFFIX}`, 2)
  }

  /** Stored preferences as pretty JSON. Unsaved changes in an open settings panel are not included. */
  exportJSON(): string {
    return JSON.stringify(this.ctx.preferences.exportStored(), null, 2)
  }

  /**
   * Stored preferences fit for a public wiki page (the JSON subpage, common.js): without `secret`
   * fields, which hold keys and tokens. A field counts as secret only while its plugin has defined
   * it; the local export keeps everything, for moving to another browser.
   */
  private publicStored(): Record<string, unknown> {
    const prefs = this.ctx.preferences
    return Object.fromEntries(
      Object.entries(prefs.exportStored()).filter(([storageKey]) => {
        const dot = storageKey.indexOf('.')
        const field = prefs
          .getDefinition(storageKey.slice(0, dot))
          ?.form?.fields.find((f) => f.key === storageKey.slice(dot + 1))
        return field?.type !== 'secret'
      })
    )
  }

  /**
   * Code for the user's common.js that locks the preferences they changed to their current
   * values. Only fields shown in the settings panel: internal state stays unlocked.
   */
  lockCode(): string | null {
    const prefs = this.ctx.preferences
    const byNamespace = new Map<string, Record<string, unknown>>()
    for (const [storageKey, value] of Object.entries(this.publicStored())) {
      const dot = storageKey.indexOf('.')
      const namespace = storageKey.slice(0, dot)
      const key = storageKey.slice(dot + 1)
      // Loader switches and installed plugins have no form; the market shows them
      const shown =
        prefs.getDefinition(namespace)?.form?.fields.some((f) => f.key === key) ||
        namespace === 'loader' ||
        namespace === PLUGINS_NAMESPACE
      if (!shown) continue
      const values = byNamespace.get(namespace) ?? {}
      values[key] = value
      byNamespace.set(namespace, values)
    }
    if (!byNamespace.size) return null
    const lines = [...byNamespace].map(
      ([namespace, values]) =>
        `  ctx.preferences.lock(${JSON.stringify(namespace)}, ${JSON.stringify(values, null, 2).replace(/\n/g, '\n  ')})`
    )
    return [
      '// InPageEdit: lock these preferences. Remove this block to unlock them.',
      // Named, so the settings panel shows where the lock lives and the user can find it again
      ';(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function PluginLockMyPreferences(ctx) {',
      ...lines,
      '})',
      '',
    ].join('\n')
  }

  /** Save the stored preferences to the user's JSON subpage. */
  async exportToUserPage(): Promise<IWikiTitle> {
    const title = this.getUserPageTitle()
    if (!title) throw new Error('Anonymous users have no user page')
    const page = this.ctx.wikiPage.newBlankPage({ title: title.getPrefixedText(), ns: 2 })
    await page.edit({
      text: JSON.stringify(this.publicStored(), null, 2),
      summary: 'Update InPageEdit preferences',
      watchlist: WatchlistAction.nochange,
    })
    this.logger.info('Exported preferences to', title.getPrefixedText())
    return title
  }

  async importFromUserPage(): Promise<PrefSyncImportResult> {
    const title = this.getUserPageTitle()
    if (!title) throw new Error('Anonymous users have no user page')
    return this.importFromUrl(title.getURL({ action: 'raw', ctype: 'application/json' }).toString())
  }

  async importFromUrl(url: string): Promise<PrefSyncImportResult> {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`)
    return this.importJSON(await response.text())
  }

  /**
   * Import a JSON object of "namespace.key" → value. 0.19 key names are mapped; plugin sources,
   * invalid and locked entries are skipped.
   */
  async importJSON(text: string): Promise<PrefSyncImportResult> {
    let data: Record<string, unknown> | null
    try {
      data = JSON.parse(text)
    } catch (cause) {
      throw new Error(this.$('invalidJson'), { cause })
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(this.$('invalidJson'))
    }
    const prefs = this.ctx.preferences
    // The market runtime defines `registries` only once it loads; until then fall back to the
    // schema default, or every plugin of the official index is skipped as an unknown source.
    const { record, skipped: sources } = withoutNewPluginSources(mapLegacyPreferences(data), {
      registries: (prefs.get('market', 'registries') as string[] | undefined) ?? [
        OFFICIAL_REGISTRY,
      ],
    })
    const { skipped } = await prefs.importStored(record)
    return {
      imported: Object.keys(record).filter((k) => !skipped.includes(k)),
      skipped: [...sources, ...skipped],
    }
  }

  // ====== UI ======

  private $(key: string, params?: Record<string, unknown>) {
    return this.ctx.$(`prefSync.${key}`, params)
  }

  /** Run an action with all buttons of the tab disabled; errors become notifications. */
  private async guard<T>(setBusy: (busy: boolean) => void, task: () => Promise<T>) {
    setBusy(true)
    try {
      return await task()
    } catch (error) {
      this.ctx.modal.notify('error', {
        title: this.$('failed'),
        content: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setBusy(false)
    }
  }

  private notifyImported(result: PrefSyncImportResult | undefined) {
    if (!result) return
    const content = document.createElement('section')
    const dispose = render(
      () => (
        <>
          <p>{this.$('imported', { count: result.imported.length })}</p>
          <Show when={result.imported.length}>
            <ol style={{ 'list-style': 'auto', 'padding-left': '1.5em' }}>
              <For each={result.imported}>{(key) => <li>{key}</li>}</For>
            </ol>
          </Show>
          <Show when={result.skipped.length}>
            <p>{this.$('skipped', { count: result.skipped.length })}</p>
            <ol style={{ 'list-style': 'auto', 'padding-left': '1.5em' }}>
              <For each={result.skipped}>{(key) => <li>{key}</li>}</For>
            </ol>
          </Show>
        </>
      ),
      content
    )
    const modal = this.ctx.modal.notify('success', { title: this.$('importedTitle'), content })
    modal.on(modal.Event.Destroy, () => void dispose())
  }

  private pickFile(): Promise<File | undefined> {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'application/json,.json'
      input.addEventListener('change', () => resolve(input.files?.[0]), { once: true })
      // Mobile Safari fires no "cancel" event: once focus returns without a file, treat it as cancel.
      input.addEventListener('cancel', () => resolve(undefined), { once: true })
      window.addEventListener('focus', () => setTimeout(() => resolve(input.files?.[0]), 500), {
        once: true,
      })
      input.click()
    })
  }

  private askUrl() {
    return new Promise<string | undefined>((resolve) => {
      const content = document.createElement('div')
      const dispose = render(
        () => (
          <div class="ipe-input-box">
            <label for="ipe-pref-sync-url" style={{ display: 'block' }}>
              {this.$('urlLabel')}
            </label>
            <input id="ipe-pref-sync-url" type="url" style={{ width: '100%' }} />
          </div>
        ),
        content
      )
      const modal = this.ctx.modal.confirm(
        {
          title: this.$('importFromUrl'),
          content,
          okBtn: { label: this.ctx.$('std.ok'), className: 'ipe-is-primary' },
          cancelBtn: { label: this.ctx.$('std.cancel'), className: 'ipe-is-ghost' },
        },
        (ok) => resolve(ok ? content.querySelector('input')!.value.trim() || undefined : undefined)
      )
      modal.on(modal.Event.Destroy, () => void dispose())
    })
  }

  private showExport() {
    const json = this.exportJSON()
    const content = document.createElement('div')
    const dispose = render(
      () => (
        <div class="ipe-input-box">
          <label for="ipe-pref-sync-data" style={{ display: 'block' }}>
            {this.$('yourPreferences')}
          </label>
          <textarea
            id="ipe-pref-sync-data"
            rows={10}
            readonly
            style={{ width: '100%' }}
            value={json}
          />
        </div>
      ),
      content
    )
    const modal = this.ctx.modal.dialog({
      title: this.$('saveAsFile'),
      content,
      buttons: [
        {
          label: this.$('copy'),
          className: 'ipe-is-ghost',
          method: async (_, m) => {
            await navigator.clipboard.writeText(json)
            this.ctx.modal.notify('success', { content: this.$('copied') })
            m.close()
          },
        },
        {
          label: this.$('download'),
          className: 'ipe-is-primary',
          method: (_, m) => {
            const a = document.createElement('a')
            a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
            a.download = `ipe-prefs-${new Date().toISOString()}.json`
            a.click()
            setTimeout(() => URL.revokeObjectURL(a.href), 1000)
            m.close()
          },
        },
      ],
    })
    modal.on(modal.Event.Destroy, () => void dispose())
  }

  private showLockCode() {
    const code = this.lockCode()
    if (!code) {
      this.ctx.modal.notify('info', { content: this.$('lockCode.nothing') })
      return
    }
    const name = this.ctx.wiki.userInfo?.name
    const commonJs = name && this.ctx.wikiTitle.newTitle(`User:${name}/common.js`, 2)
    const content = document.createElement('div')
    const dispose = render(
      () => (
        <div class="ipe-input-box">
          <p style={{ margin: '0 0 8px' }}>{this.$('lockCode.hint')}</p>
          <textarea
            rows={12}
            readonly
            spellcheck={false}
            wrap="off"
            style={{ width: '100%', 'font-family': 'monospace', 'font-size': '12px' }}
            value={code}
            onFocus={(e) => e.currentTarget.select()}
          />
          {commonJs && (
            <p style={{ margin: '8px 0 0' }}>
              <a href={commonJs.getURL().toString()} target="_blank" rel="noopener noreferrer">
                {commonJs.getPrefixedText()} →
              </a>
            </p>
          )}
        </div>
      ),
      content
    )
    const modal = this.ctx.modal.dialog({
      title: this.$('lockCode.title'),
      sizeClass: 'medium',
      content,
      buttons: [
        {
          label: this.$('copy'),
          className: 'ipe-is-primary',
          method: async (_, m) => {
            await navigator.clipboard.writeText(code)
            this.ctx.modal.notify('success', { content: this.$('copied') })
            m.close()
          },
        },
      ],
    })
    modal.on(modal.Event.Destroy, () => void dispose())
  }

  private Panel = () => {
    const [busy, setBusy] = createSignal(false)
    const [lang, bumpLang] = createSignal(0)
    onSettled(() => this.ctx.on('i18n/changed', () => bumpLang((v) => v + 1)))
    const $ = (key: string, params?: Record<string, unknown>) => (lang(), this.$(key, params))
    const title = this.getUserPageTitle()

    const Button = (props: { primary?: boolean; onClick: () => void; children: JSX.Element }) => (
      <button
        type="button"
        class={['ipe-modal-btn', props.primary ? 'ipe-is-primary' : 'ipe-is-default']}
        disabled={busy()}
        onClick={() => props.onClick()}
      >
        {props.children}
      </button>
    )

    return (
      // Same section look as the preference forms: heading, muted description, a row of buttons
      <div class="ipe-pref-sync">
        <Show when={title}>
          {(t) => (
            <section class="ipe-preferences__section">
              <h3>{$('userPage.title')}</h3>
              <p class="ipe-preferences__description">
                <a href={t().getURL().toString()} target="_blank">
                  {t().getPrefixedText()} →
                </a>
              </p>
              <div class="ipe-pref-sync__actions">
                <Button
                  primary
                  onClick={() =>
                    this.guard(setBusy, async () =>
                      (await this.ctx.preferencesUI.saveOpenForm())
                        ? this.exportToUserPage()
                        : undefined
                    ).then((saved) => {
                      if (!saved) return
                      this.ctx.modal.notify('success', {
                        title: this.$('exportedTitle'),
                        content: this.$('exported', { title: saved.getPrefixedText() }),
                      })
                    })
                  }
                >
                  {$('userPage.backup')}
                </Button>
                <Button
                  onClick={() =>
                    this.guard(setBusy, () => this.importFromUserPage()).then((r) =>
                      this.notifyImported(r)
                    )
                  }
                >
                  {$('userPage.restore')}
                </Button>
              </div>
            </section>
          )}
        </Show>
        <section class="ipe-preferences__section">
          <h3>{$('importExport')}</h3>
          <p class="ipe-preferences__description">{$('importExportDescription')}</p>
          <div class="ipe-pref-sync__actions">
            <Button
              onClick={() =>
                this.guard(setBusy, async () => {
                  const file = await this.pickFile()
                  return file && this.importJSON(await file.text())
                }).then((r) => this.notifyImported(r))
              }
            >
              {$('importFromFile')}
            </Button>
            <Button
              onClick={async () => {
                const url = await this.askUrl()
                if (!url) return
                this.notifyImported(await this.guard(setBusy, () => this.importFromUrl(url)))
              }}
            >
              {$('importFromUrl')}
            </Button>
            <Button
              onClick={async () => {
                if (await this.ctx.preferencesUI.saveOpenForm()) this.showExport()
              }}
            >
              {$('saveAsFile')}
            </Button>
          </div>
        </section>
        <section class="ipe-preferences__section">
          <h3>{$('lockCode.section')}</h3>
          <p class="ipe-preferences__description">{$('lockCode.description')}</p>
          <div class="ipe-pref-sync__actions">
            <Button
              onClick={async () => {
                if (await this.ctx.preferencesUI.saveOpenForm()) this.showLockCode()
              }}
            >
              {$('lockCode.button')}
            </Button>
          </div>
        </section>
      </div>
    ) as JSX.Element
  }
}

export default PrefSyncService
