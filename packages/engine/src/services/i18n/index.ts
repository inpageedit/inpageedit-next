import { Service } from '@cordisjs/core'
import { Schema } from '../../schema.js'
import type { InPageEdit } from '../../InPageEdit.js'
import { renderTemplate } from '../../template/index.js'
import { flattenMessages, isPlainObject } from '../../utils/object.js'
import { scopeChain } from '../../utils/caller.js'
import stdEn from './locales/en.json'
import { toMediaWikiLanguageCode } from './mediawiki-language-code.js'

export type Messages = Record<string, unknown>
/** Messages, or a lazy loader (e.g. `() => import('./locales/ja.json')`) */
export type MessageSource = Messages | (() => Promise<Messages | { default: Messages }>)

export interface TranslateOptions {
  /** Namespace used for relative keys (".title") */
  namespace?: string
  /** Return `fallback` instead of the key (and do not warn) when the message is missing */
  fallback?: string
}

type PluralSuffix = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other'
type StripPlural<K extends string> = K extends `${infer Base}_${PluralSuffix}` ? Base : K

/** Keys of a message object as `$` takes them: nested objects become dot paths, plural suffixes merge. */
export type MessageKeys<M> = string extends keyof M
  ? string
  : {
      [K in keyof M & string]: M[K] extends Record<string, unknown>
        ? `${K}.${MessageKeys<M[K]>}`
        : StripPlural<K>
    }[keyof M & string]

/** Keys of a namespace, inferred from its `en` source; `string` when that cannot be read statically. */
export type SourceKeys<S> = S extends { en: infer E }
  ? E extends (...args: any[]) => any
    ? string
    : MessageKeys<E>
  : string

type TranslateArgs<P, Key> = Key extends keyof P
  ? [P[Key]] extends [void]
    ? []
    : [params: P[Key]]
  : [params?: Record<string, unknown>]

/**
 * What `define(namespace, …)` returns: the promise that settles once the current language is
 * loaded, plus `$` bound to the namespace. Messages given as objects are usable at once.
 */
export interface I18nHandle<K extends string = string, P = {}> extends Promise<void> {
  readonly namespace: string
  /** `handle.$('title')` is `ctx.$('<namespace>.title')`. */
  $<Key extends K>(key: Key, ...params: TranslateArgs<P, Key>): string
  /**
   * Narrows the params of some keys (`void`: no params); unlisted keys keep loose params.
   * Types only: returns this same handle.
   */
  typed<
    Q extends { [Key in K]?: Record<string, unknown> | void } & Record<Exclude<keyof Q, K>, never>,
  >(): I18nHandle<K, Q>
}

declare module '@inpageedit/engine' {
  interface InPageEdit {
    i18n: I18nService
    /**
     * Translate a message.
     * - `.title` resolves in the caller's namespace (`ctx.i18n.define('quickEdit', …)` → `quickEdit.title`)
     * - `std.cancel` is absolute: the first segment is the namespace
     *
     * Params are rendered with the template engine (`{name}`, `{a.b}`, `{#x}…{/x}`).
     * A numeric `count` selects plural forms via `key_one` / `key_other` … suffixes.
     */
    $: I18nService['$']
  }
  interface Events {
    'i18n/changed'(payload: { language: string }): void
  }
}

const RESERVED_NAMESPACES = ['std']

/** MediaWiki language codes → the locale our message files use, plus their own fallbacks. */
const LOCALE_FALLBACKS: Record<string, string[]> = {
  zh: ['zh-hans'],
  'zh-cn': ['zh-hans'],
  'zh-sg': ['zh-hans'],
  'zh-my': ['zh-hans'],
  'zh-hans': [],
  'zh-tw': ['zh-hant', 'zh-hans'],
  'zh-hk': ['zh-hant', 'zh-hans'],
  'zh-mo': ['zh-hant', 'zh-hans'],
  'zh-hant': ['zh-hans'],
}

export function resolveLocaleChain(language: string): string[] {
  const lang = toMediaWikiLanguageCode(language)
  const chain = [lang, ...(LOCALE_FALLBACKS[lang] ?? [])]
  const base = lang.split('-')[0]
  if (base !== lang) chain.push(base, ...(LOCALE_FALLBACKS[base] ?? []))
  chain.push('en')
  return [...new Set(chain)]
}

const PreferencesSchema = Schema.object({
  /** `@user`: the wiki user's interface language; `@site`: the wiki content language; or a code */
  language: Schema.string().default('@user'),
})

export class I18nService extends Service {
  static inject = ['wiki', 'preferences']

  /** locale (or `$locale` override layer) → full key → message */
  private readonly messages = new Map<string, Map<string, string>>()
  /** namespace → locale → source still to load */
  private readonly sources = new Map<string, Map<string, MessageSource>>()
  /** plugin scope → namespace defined by it */
  private readonly scopeNamespaces = new WeakMap<object, string>()
  private readonly loaded = new Set<string>()
  private readonly warned = new Set<string>()
  private chain: string[] = ['en']
  language = 'en'

  constructor(public ctx: InPageEdit) {
    super(ctx, 'i18n', false)
    ctx.mixin('i18n', ['$'])
  }

  private get logger() {
    return this.ctx.logger('I18N')
  }

  protected async start() {
    this.defineNamespace('std', { en: stdEn, ...STD_LOCALES }, true)
    const prefs = this.ctx.preferences.define('i18n', {
      schema: PreferencesSchema,
      form: {
        category: 'general',
        index: -100,
        title: 'std.language.title',
        fields: [
          {
            key: 'language',
            type: 'text',
            label: 'std.language.label',
            help: 'std.language.help',
            placeholder: 'zh-hans',
            // Language names are written in their own language, so they need no translation
            suggestions: {
              '@user': 'std.language.user',
              '@site': 'std.language.site',
              en: 'English',
              'zh-hans': '简体中文',
              'zh-hant': '繁體中文',
              ja: '日本語',
            },
          },
        ],
      },
    })
    await this.setLanguage(this.resolveLanguage(prefs.get('language')))
    prefs.watch('language', (value) => {
      void this.setLanguage(this.resolveLanguage(value))
    })
  }

  private resolveLanguage(pref: string): string {
    if (!pref || pref === '@user') {
      return (
        this.ctx.wiki.bootstrap?.userLanguage ||
        (this.ctx.wiki.userOptions?.language as string) ||
        this.ctx.wiki.general.lang ||
        'en'
      )
    }
    if (pref === '@site') return this.ctx.wiki.general.lang || 'en'
    return pref
  }

  async setLanguage(language: string) {
    this.language = language
    this.chain = resolveLocaleChain(language)
    // One event once every namespace has loaded: listeners may read any of them
    await Promise.all([...this.sources.keys()].map((ns) => this.loadNamespace(ns, false)))
    this.ctx.emit('i18n/changed', { language })
  }

  /** Locales in lookup order for the current language, e.g. ["zh-tw", "zh-hant", "zh-hans", "en"] */
  get localeChain() {
    return this.chain
  }

  // ====== definitions ======

  /**
   * - `define('quickEdit', { en, 'zh-hans': () => import(...) })` registers a namespace for the caller;
   *   relative keys (".x") of the caller resolve in it. Resolves once the current language is loaded.
   * - `define('$zh-hans', { 'quickEdit.title': '…' })` adds overrides (highest priority) for a locale.
   *
   * Both are removed with the caller.
   */
  define(target: `$${string}`, messages: Messages): Promise<void>
  define<const S extends Record<string, MessageSource>>(
    namespace: string,
    sources: S
  ): I18nHandle<SourceKeys<S>>
  define(target: string, sources: Record<string, MessageSource> | Messages) {
    if (target.startsWith('$')) {
      this.defineOverride(target, sources as Messages)
      return Promise.resolve()
    }
    if (RESERVED_NAMESPACES.includes(target)) {
      throw new Error(`[InPageEdit] i18n namespace "${target}" is reserved`)
    }
    const ready = this.defineNamespace(target, sources as Record<string, MessageSource>)
    const handle: I18nHandle = Object.assign(ready, {
      namespace: target,
      $: (key: string, params?: Record<string, unknown>) =>
        this.translate(`.${key}`, params, { namespace: target }),
      typed: () => handle as any,
    })
    return handle
  }

  private defineNamespace(
    namespace: string,
    sources: Record<string, MessageSource>,
    internal = false
  ): Promise<void> {
    if (!namespace || namespace.includes('.')) {
      throw new Error(`[InPageEdit] Invalid i18n namespace "${namespace}"`)
    }
    const map = new Map<string, MessageSource>()
    for (const [locale, source] of Object.entries(sources))
      map.set(toMediaWikiLanguageCode(locale), source)
    if (!internal) this.scopeNamespaces.set(this.ctx.scope, namespace)
    this.ctx.effect(() => {
      this.sources.set(namespace, map)
      return () => {
        if (this.sources.get(namespace) !== map) return
        this.sources.delete(namespace)
        for (const locale of map.keys()) {
          this.loaded.delete(`${namespace}@${locale}`)
          const dict = this.messages.get(locale)
          if (!dict) continue
          for (const key of [...dict.keys()]) {
            if (key.startsWith(namespace + '.')) dict.delete(key)
          }
        }
      }
    })
    return this.loadNamespace(namespace)
  }

  private defineOverride(locale: string, messages: Messages) {
    const flat = flattenMessages(messages)
    const layer = '$' + toMediaWikiLanguageCode(locale.slice(1))
    this.ctx.effect(() => {
      const dict = this.dict(layer)
      const previous = new Map<string, string | undefined>()
      for (const [key, value] of Object.entries(flat)) {
        previous.set(key, dict.get(key))
        dict.set(key, value)
      }
      this.ctx.emit('i18n/changed', { language: this.language })
      return () => {
        for (const [key, value] of previous) {
          if (value === undefined) dict.delete(key)
          else dict.set(key, value)
        }
        this.ctx.emit('i18n/changed', { language: this.language })
      }
    })
  }

  private dict(locale: string) {
    let dict = this.messages.get(locale)
    if (!dict) this.messages.set(locale, (dict = new Map()))
    return dict
  }

  private async loadNamespace(namespace: string, announce = true) {
    const sources = this.sources.get(namespace)
    if (!sources) return
    let lazyLoaded = false
    await Promise.all(
      this.chain.map(async (locale) => {
        const id = `${namespace}@${locale}`
        const source = sources.get(locale)
        if (!source || this.loaded.has(id)) return
        this.loaded.add(id)
        if (typeof source === 'function') lazyLoaded = true
        try {
          let messages = typeof source === 'function' ? await source() : source
          if (isPlainObject(messages) && isPlainObject(messages.default)) {
            messages = messages.default as Messages
          }
          const dict = this.dict(locale)
          for (const [key, value] of Object.entries(flattenMessages(messages as Messages))) {
            const full = `${namespace}.${key}`
            if (dict.has(full) && dict.get(full) !== value) {
              this.logger.warn('override', locale, full)
            }
            dict.set(full, value)
          }
        } catch (e) {
          this.loaded.delete(id)
          this.logger.error(`Failed to load ${id}`, e)
        }
      })
    )
    // UI rendered with the fallback text before an async locale arrived must re-render
    if (lazyLoaded && announce) this.ctx.emit('i18n/changed', { language: this.language })
  }

  // ====== translate ======

  private callerNamespace(): string | undefined {
    for (const scope of scopeChain(this.ctx)) {
      const ns = this.scopeNamespaces.get(scope)
      if (ns) return ns
    }
  }

  /** Resolve a relative/absolute key to "namespace.key". */
  resolveKey(key: string, namespace = this.callerNamespace()): string {
    if (key.startsWith('.')) {
      if (!namespace) {
        throw new Error(`[InPageEdit] Relative i18n key "${key}" used outside a defined namespace`)
      }
      return namespace + key
    }
    if (!key.includes('.')) {
      throw new Error(
        `[InPageEdit] i18n key "${key}" has no namespace; use ".${key}" or "ns.${key}"`
      )
    }
    return key
  }

  private lookup(full: string, count?: number): string | undefined {
    for (const locale of this.chain) {
      const candidates = [full]
      if (typeof count === 'number') {
        const form = pluralForm(locale, count)
        candidates.unshift(...(form ? [`${full}_${form}`] : []), `${full}_other`)
      }
      for (const layer of ['$' + locale, locale]) {
        const dict = this.messages.get(layer)
        if (!dict) continue
        for (const key of candidates) {
          const value = dict.get(key)
          if (value !== undefined) return value
        }
      }
    }
  }

  get globals() {
    const wiki = this.ctx.root.wiki
    return {
      user: { name: wiki?.userInfo?.name ?? '' },
      site: { name: wiki?.general?.sitename ?? '' },
    }
  }

  $(key: string, params?: Record<string, unknown>): string {
    return this.translate(key, params, { namespace: this.callerNamespace() })
  }

  translate(key: string, params?: Record<string, unknown>, options: TranslateOptions = {}): string {
    const full = this.resolveKey(key, options.namespace ?? this.callerNamespace())
    const count = typeof params?.count === 'number' ? (params.count as number) : undefined
    const message = this.lookup(full, count)
    if (message === undefined) {
      if (options.fallback !== undefined) return options.fallback
      if (!this.warned.has(full)) {
        this.warned.add(full)
        this.logger.warn('missing', full)
      }
      return full
    }
    return renderTemplate(message, { ...this.globals, ...params })
  }

  /**
   * For labels that may be either a message key or literal text (preference forms, third-party UI):
   * returns the message when it exists, otherwise the input unchanged.
   */
  text(keyOrText: string, params?: Record<string, unknown>, namespace?: string): string {
    if (!keyOrText) return ''
    let full: string
    try {
      full = this.resolveKey(keyOrText, namespace ?? this.callerNamespace())
    } catch {
      return keyOrText
    }
    const count = typeof params?.count === 'number' ? (params.count as number) : undefined
    const message = this.lookup(full, count)
    return message === undefined
      ? keyOrText
      : renderTemplate(message, { ...this.globals, ...params })
  }

  has(key: string, namespace?: string): boolean {
    try {
      return this.lookup(this.resolveKey(key, namespace ?? this.callerNamespace())) !== undefined
    } catch {
      return false
    }
  }
}

const STD_LOCALES: Record<string, MessageSource> = {
  'zh-hans': () => import('./locales/zh-hans.json'),
  'zh-hant': () => import('./locales/zh-hant.json'),
  ja: () => import('./locales/ja.json'),
}

/**
 * Plural category of `count` in `locale`, or undefined when Intl rejects the locale.
 * MediaWiki codes such as `zh-classical`, `zh-min-nan` or `bat-smg` are not valid BCP 47 tags:
 * `new Intl.PluralRules()` throws a RangeError for them, so never call it unguarded.
 */
function pluralForm(locale: string, count: number): Intl.LDMLPluralRule | undefined {
  try {
    return new Intl.PluralRules(locale).select(count)
  } catch {
    return undefined
  }
}
