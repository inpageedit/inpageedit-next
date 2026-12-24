import type { MarketPackage } from './schema'

/** Categories with a label and a filter of their own; shared with the official registry's landing page. */
export const KNOWN_CATEGORIES = [
  'editor',
  'toolbox',
  'administration',
  'theme',
  'language-pack',
  'fun',
] as const
export type KnownCategory = (typeof KNOWN_CATEGORIES)[number]
/** Filter value of plugins in no known category */
export const OTHER_CATEGORY = 'other'

type LocalizedTexts = Record<string, { name?: string | null; description?: string | null }>

const ALIASES: Record<string, KnownCategory> = { skin: 'theme' }

/** The categories a package lists, in order: `categories`, or the single `category` of older registries. */
export function packageCategories(pkg: MarketPackage | undefined): string[] {
  const list = pkg?.categories?.length ? pkg.categories : pkg?.category ? [pkg.category] : []
  return [...new Set(list.map((c) => ALIASES[c] ?? c))]
}

/** Filter groups a package belongs to: each known category it lists, or "other". */
export function categoryGroups(pkg: MarketPackage | undefined): string[] {
  const known = packageCategories(pkg).filter((c) =>
    (KNOWN_CATEGORIES as readonly string[]).includes(c)
  )
  return known.length ? known : [OTHER_CATEGORY]
}

/**
 * `name` or `description` in the first locale of `chain` that has it (`$ipe.i18n`), else the
 * package's own value.
 */
export function localizedField(
  pkg: MarketPackage | undefined,
  field: 'name' | 'description',
  chain: readonly string[]
): string | undefined {
  const i18n = pkg?.i18n as LocalizedTexts | null | undefined
  for (const locale of chain) {
    const value = i18n?.[locale]?.[field]
    if (value) return value
  }
  return pkg?.[field] ?? undefined
}
