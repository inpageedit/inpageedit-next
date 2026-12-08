import type { MessageSource, Messages } from '@inpageedit/engine'

/**
 * Locale sources for `ctx.i18n.define()`: English bundled, every other locale its own chunk.
 *
 * @example
 * import en from './locales/en.json'
 * ctx.i18n.define('quickEditUI', withLocales(en, import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })))
 */
export function withLocales(
  en: Messages,
  lazy: Record<string, () => Promise<unknown>>
): Record<string, MessageSource> {
  const sources: Record<string, MessageSource> = { en }
  for (const [path, load] of Object.entries(lazy)) {
    const locale = path
      .split('/')
      .pop()!
      .replace(/\.json$/, '')
    if (locale !== 'en') sources[locale] = load as () => Promise<Messages>
  }
  return sources
}
