import { onWikipageContent } from '../../bootstrap/mw-hook'
import { Service, Schema, type InPageEdit, type WikiLinkMetadata } from '@inpageedit/engine'
import { createSignal, onSettled, Show } from 'solid-js'
import { render } from '@solidjs/web'
import type { CustomPanelForm } from '../preferences-ui'
import { withLocales } from '../../utils/locales'
import en from './locales/en.json'
import { compareFromLink, quickEditTargetFromLink } from './targets'

export { compareFromLink, quickEditTargetFromLink } from './targets'

export interface InArticleLink extends WikiLinkMetadata {
  anchor: HTMLAnchorElement
  /** `mw:File` when the anchor wraps a media file */
  kind: 'normal' | 'mw:File'
  external: boolean
  redlink: boolean
}

/** `id` of the link kind a clicked button belongs to: the built-in two, or a registered one */
export type InArticleLinkAction = 'quickEdit' | 'quickDiff' | (string & {})

export interface InArticleLinkKind {
  /** Passed as `action` to `in-article-links/anchor-clicked` */
  id: string
  /** The button to insert after the link, or null to leave this link alone */
  create(info: InArticleLink): HTMLElement | null
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    inArticleLinks: InArticleLinksService
  }
  interface Events {
    /** A wiki link in the content was parsed for the first time */
    'in-article-links/anchor-parsed'(payload: {
      anchor: HTMLAnchorElement
      info: InArticleLink
    }): void
    /** A button added next to `anchor` was clicked; `action` is its kind's `id` */
    'in-article-links/anchor-clicked'(payload: {
      anchor: HTMLAnchorElement
      info: InArticleLink
      event: MouseEvent
      action: InArticleLinkAction
    }): void
  }
}

const Preferences = Schema.object({
  enable: Schema.boolean().default(true),
  quickEdit: Schema.boolean().default(true),
  quickDiff: Schema.boolean().default(true),
  redlinks: Schema.boolean().default(true),
})

/** Class of the links this plugin inserts */
export const IN_ARTICLE_LINK_CLASS = 'ipe-in-article-link'
const CONTENT_SELECTOR = '#mw-content-text'
/** Where buttons go: the content, and the revision navigation above an old revision */
const DECORATE_SELECTOR = `${CONTENT_SELECTOR}, #mw-revision-nav`

/**
 * Adds buttons after links in the page content: quick edit after edit links and quick diff after
 * diff links, each while its UI plugin (`quickEditUI` / `quickDiffUI`) is loaded, and whatever
 * other plugins add with `register()`.
 */
export class InArticleLinksService extends Service {
  static inject = ['wikiTitle', 'currentPage', 'dom', 'preferences', 'i18n']

  readonly prefs
  private cache = new WeakMap<HTMLAnchorElement, InArticleLink | null>()

  constructor(public ctx: InPageEdit) {
    super(ctx, 'inArticleLinks', true)
    ctx.i18n.define(
      'inArticleLinks',
      withLocales(
        en,
        import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })
      )
    )
    this.prefs = ctx.preferences.define('inArticleLinks', {
      schema: Preferences,
      form: {
        category: 'in-article-links',
        title: '.prefs.title',
        description: '.prefs.description',
        fields: [
          { key: 'enable', type: 'boolean', label: '.prefs.enable' },
          { key: 'quickEdit', type: 'boolean', label: '.prefs.quickEdit', when: { enable: true } },
          {
            key: 'redlinks',
            type: 'boolean',
            label: '.prefs.redlinks',
            when: { enable: true },
            disabledWhen: { quickEdit: false },
          },
          { key: 'quickDiff', type: 'boolean', label: '.prefs.quickDiff', when: { enable: true } },
        ],
      },
    })
    ctx.inject(['preferencesUI'], (ctx) => {
      ctx.preferencesUI.defineCategory({
        name: 'in-article-links',
        label: 'inArticleLinks.prefs.category',
        index: 20,
      })
      ctx.preferencesUI.customPanel('inArticleLinks', (container, form) =>
        render(() => this.Demo(form), container)
      )
    })
    ctx.inject(['quickEditUI'], (ctx) => {
      const refresh = this.decorate(ctx, {
        id: 'quickEdit',
        create: (info) => {
          if (!this.prefs.get('quickEdit')) return null
          const target = quickEditTargetFromLink(info, { redlinks: this.prefs.get('redlinks') })
          return target && ctx.quickEditUI.createLink(target, { label: '' })
        },
      })
      ctx.preferences.watch('inArticleLinks', 'quickEdit', refresh)
      ctx.preferences.watch('inArticleLinks', 'redlinks', refresh)
    })
    ctx.inject(['quickDiffUI'], (ctx) => {
      const refresh = this.decorate(ctx, {
        id: 'quickDiff',
        create: (info) => {
          if (!this.prefs.get('quickDiff')) return null
          const compare = compareFromLink(info)
          return compare && ctx.quickDiffUI.createLink(compare, { label: '' })
        },
      })
      ctx.preferences.watch('inArticleLinks', 'quickDiff', refresh)
    })
  }

  /**
   * A sample sentence with the links this plugin would add, following the switches as the user
   * flips them. The links are inert: they show what appears, not open anything.
   */
  private Demo = (form: CustomPanelForm) => {
    // Locales load lazily: the panel may render before this plugin's strings arrive
    const [lang, bumpLang] = createSignal(0)
    onSettled(() => this.ctx.on('i18n/changed', () => bumpLang((v) => v + 1)))
    const $ = (key: string) => (lang(), this.ctx.$(`inArticleLinks.demo.${key}`))
    const on = (key: string) => !!form.get('enable') && !!form.get(key)
    const quickEditUI = this.ctx.get('quickEditUI')
    const quickDiffUI = this.ctx.get('quickDiffUI')
    const edit = () => quickEditUI?.createLink({ title: 'Example' }, { label: '' })
    const diff = () => quickDiffUI?.createLink({ fromrev: 1, torev: 2 }, { label: '' })
    return (
      <div
        class="ipe-in-article-links__demo"
        style={{
          padding: '8px 12px',
          border: '1px dashed var(--ipe-color-border)',
          'border-radius': 'var(--ipe-radius)',
        }}
        // Capture, so the links' own handlers never open anything
        ref={(el) =>
          el.addEventListener(
            'click',
            (e) => {
              e.preventDefault()
              e.stopPropagation()
            },
            true
          )
        }
      >
        <div style={{ color: 'var(--ipe-color-muted)', 'font-size': '12px' }}>{$('title')}</div>
        <p style={{ margin: '4px 0 0' }}>
          <a href="#">{$('link')}</a>
          <Show when={quickEditUI && on('quickEdit')}>{edit()}</Show>
          {' · '}
          <a href="#" class="new" style={{ color: '#d73333' }}>
            {$('redlink')}
          </a>
          <Show when={quickEditUI && on('quickEdit') && form.get('redlinks')}>{edit()}</Show>
          {' · '}
          <a href="#">{$('diff')}</a>
          <Show when={quickDiffUI && on('quickDiff')}>{diff()}</Show>
        </p>
      </div>
    )
  }

  /** Wiki link metadata of an anchor, or null for non-wiki links. Cached per element. */
  parseAnchor(anchor: HTMLAnchorElement): InArticleLink | null {
    if (this.cache.has(anchor)) return this.cache.get(anchor)!
    let info: InArticleLink | null = null
    const attrHref = anchor.getAttribute('href') || ''
    const link = this.ctx.wikiTitle.validateHrefAttr(attrHref)
      ? this.ctx.wikiTitle.parseWikiLink(anchor.href)
      : null
    if (link) {
      info = {
        ...link,
        anchor,
        kind: anchor.closest('[typeof^="mw:File"]') ? 'mw:File' : 'normal',
        external: anchor.classList.contains('external') || attrHref.startsWith('http'),
        redlink: anchor.classList.contains('new') || link.params.has('redlink'),
      }
    }
    this.cache.set(anchor, info)
    if (info) this.ctx.emit('in-article-links/anchor-parsed', { anchor, info })
    return info
  }

  /** Parsed wiki links below `parent` (default: the page content), optionally filtered. */
  scanAnchors(
    parent: ParentNode | null = document.querySelector(CONTENT_SELECTOR),
    filter?: (info: InArticleLink) => boolean
  ): InArticleLink[] {
    if (!parent) return []
    const result: InArticleLink[] = []
    for (const anchor of parent.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      // Never parse our own links
      if (anchor.classList.contains(IN_ARTICLE_LINK_CLASS)) continue
      let info: InArticleLink | null = null
      try {
        info = this.parseAnchor(anchor)
      } catch (e) {
        this.ctx.logger('IN_ARTICLE_LINKS').error('scanAnchors', anchor, e)
      }
      if (info && (!filter || filter(info))) result.push(info)
    }
    return result
  }

  /**
   * Insert `kind.create(info)` after every wiki link of the content, now and again after SPA
   * navigation, content MediaWiki replaces, and toggling `enable`. A kind registered after the
   * first scan works the same: anchors are parsed once and cached. The buttons are removed with
   * the caller. Returns a function that rebuilds them, for when the caller's own settings change.
   */
  register(kind: InArticleLinkKind): () => void {
    return this.decorate(this.ctx, kind)
  }

  /** `register()` with an explicit owner: the built-in kinds belong to their UI plugin's context */
  private decorate(ctx: InPageEdit, { id: action, create }: InArticleLinkKind): () => void {
    let removers: (() => void)[] = []
    const clear = () => {
      removers.forEach((remove) => remove())
      removers = []
    }
    const refresh = () => {
      clear()
      if (!this.prefs.get('enable')) return
      for (const info of [...document.querySelectorAll(DECORATE_SELECTOR)].flatMap((parent) =>
        this.scanAnchors(parent)
      )) {
        const link = create(info)
        if (!link) continue
        link.classList.add(IN_ARTICLE_LINK_CLASS)
        link.addEventListener('click', (event) =>
          this.ctx.emit('in-article-links/anchor-clicked', {
            anchor: info.anchor,
            info,
            event,
            action,
          })
        )
        removers.push(ctx.mount(info.anchor, link, 'after'))
      }
    }

    ctx.preferences.watch('inArticleLinks', 'enable', refresh)
    // The router may swap the content right after pushState: scan on the next frame
    let frame = 0
    ctx.effect(() => () => cancelAnimationFrame(frame))
    const scheduleRefresh = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(refresh)
    }
    ctx.on('current-page/changed', scheduleRefresh)
    // Content MediaWiki replaces itself (live preview, ajax): rescan the page content
    onWikipageContent(ctx, (element) => {
      if (element.closest('#mw-content-text') || element.querySelector('#mw-content-text')) {
        scheduleRefresh()
      }
    })
    if (document.readyState !== 'loading') refresh()
    else
      ctx.effect(() => {
        document.addEventListener('DOMContentLoaded', refresh, { once: true })
        return () => document.removeEventListener('DOMContentLoaded', refresh)
      })
    return refresh
  }
}

export default InArticleLinksService
