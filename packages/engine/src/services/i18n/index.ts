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

interface NamespaceDefinition {
  sources: Map<string, MessageSource>
  messages: Map<string, Map<string, string>>
  pending: Map<string, Promise<void>>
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

  private readonly definitions = new Map<string, NamespaceDefinition>()
  /** Each override registration owns a layer; the newest value wins for each key. */
  private readonly overrides = new Map<string, Array<Map<string, string>>>()
  /** plugin scope → namespace defined by it */
  private readonly scopeNamespaces = new WeakMap<object, string>()
  private languageGeneration = 0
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
    this.ctx.effect(() => () => { ++this.languageGeneration })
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
    const generation = ++this.languageGeneration
    this.language = language
    const chain = (this.chain = resolveLocaleChain(language))
    // One event once every namespace has loaded: listeners may read any of them
    await Promise.all([...this.definitions].map(([ns, definition]) =>
      this.loadNamespace(ns, definition, chain)
    ))
    if (this.languageGeneration === generation) {
      this.ctx.emit('i18n/changed', { language })
    }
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
   * Both are removed with the caller. A new definition for the same namespace replaces the old one.
   */
  define(target: string, sources: Record<string, MessageSource> | Messages): Promise<void> {
    if (target.startsWith('$')) {
      this.defineOverride(target, sources as Messages)
      return Promise.resolve()
    }
    if (RESERVED_NAMESPACES.includes(target)) {
      throw new Error(`[InPageEdit] i18n namespace "${target}" is reserved`)
    }
    return this.defineNamespace(target, sources as Record<string, MessageSource>)
  }

  private defineNamespace(
    namespace: string,
    sources: Record<string, MessageSource>,
    internal = false
  ): Promise<void> {
    if (!namespace || namespace.includes('.')) {
      throw new Error(`[InPageEdit] Invalid i18n namespace "${namespace}"`)
    }
    const definition: NamespaceDefinition = { sources: new Map(), messages: new Map(), pending: new Map() }
    for (const [locale, source] of Object.entries(sources)) {
      definition.sources.set(toMediaWikiLanguageCode(locale), source)
    }
    if (!internal) this.scopeNamespaces.set(this.ctx.scope, namespace)
    const replaced = this.definitions.has(namespace)
    this.ctx.effect(() => {
      this.definitions.set(namespace, definition)
      return () => {
        if (this.definitions.get(namespace) !== definition) return
        this.definitions.delete(namespace)
        this.ctx.emit('i18n/changed', { language: this.language })
      }
    })
    const chain = this.chain
    return this.loadNamespace(namespace, definition, chain).then(() => {
      if (this.definitions.get(namespace) !== definition) return
      if (replaced || this.chain.some((locale) =>
        chain.includes(locale) && typeof definition.sources.get(locale) === 'function'
      )) {
        this.ctx.emit('i18n/changed', { language: this.language })
      }
    })
  }

  private defineOverride(locale: string, messages: Messages) {
    const flat = new Map(Object.entries(flattenMessages(messages)))
    const code = toMediaWikiLanguageCode(locale.slice(1))
    this.ctx.effect(() => {
      let layers = this.overrides.get(code)
      if (!layers) this.overrides.set(code, (layers = []))
      layers.push(flat)
      this.ctx.emit('i18n/changed', { language: this.language })
      return () => {
        const index = layers.indexOf(flat)
        if (index < 0) return
        layers.splice(index, 1)
        if (!layers.length) this.overrides.delete(code)
        this.ctx.emit('i18n/changed', { language: this.language })
      }
    })
  }

  private async loadNamespace(namespace: string, definition: NamespaceDefinition, chain: readonly string[]) {
    await Promise.all(chain.map((locale) => this.loadLocale(namespace, definition, locale)))
  }

  private loadLocale(namespace: string, definition: NamespaceDefinition, locale: string) {
    const source = definition.sources.get(locale)
    if (!source || definition.messages.has(locale)) return
    const existing = definition.pending.get(locale)
    if (existing) return existing

    const current = () => this.definitions.get(namespace) === definition
    const store = (messages: Messages) => {
      if (!current()) return
      if (isPlainObject(messages) && isPlainObject(messages.default)) {
        messages = messages.default as Messages
      }
      definition.messages.set(locale, new Map(Object.entries(flattenMessages(messages))))
    }
    const fail = (error: unknown) => {
      if (current()) this.logger.error(`Failed to load ${namespace}@${locale}`, error)
    }
    if (typeof source !== 'function') {
      // Eager dictionaries are observable synchronously even when define() is not awaited.
      try { store(source) } catch (error) { fail(error) }
      return
    }
    // Defer the call until pending is installed, so even a reentrant loader shares this promise.
    const pending = Promise.resolve().then(() => current() ? source() : undefined)
      .then((messages) => { if (messages !== undefined) store(messages) })
      .catch(fail)
      .finally(() => { if (current()) definition.pending.delete(locale) })
    definition.pending.set(locale, pending)
    return pending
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
    const separator = full.indexOf('.')
    const definition = this.definitions.get(full.slice(0, separator))
    for (const locale of this.chain) {
      const candidates = [full]
      if (typeof count === 'number') {
        const form = pluralForm(locale, count)
        candidates.unshift(...(form ? [`${full}_${form}`] : []), `${full}_other`)
      }
      const layers = this.overrides.get(locale) ?? []
      for (const key of candidates) {
        for (let i = layers.length - 1; i >= 0; i--) {
          const value = layers[i].get(key)
          if (value !== undefined) return value
        }
      }
      const dict = definition?.messages.get(locale)
      for (const key of candidates) {
        const value = dict?.get(key.slice(separator + 1))
        if (value !== undefined) return value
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
