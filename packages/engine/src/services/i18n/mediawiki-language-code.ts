// Reverse lookup of MediaWiki core's NON_STANDARD_LANGUAGE_CODE_MAPPING.
// https://github.com/wikimedia/mediawiki/blob/1e20bd9d52c316b5c069df1a995014001654d0ab/includes/Language/LanguageCode.php#L84-L124
const bcp47ToInternal = new Map([
  ['cbk', 'cbk-zam'],
  ['de-x-formal', 'de-formal'],
  ['egl', 'eml'],
  ['en-x-rtl', 'en-rtl'],
  ['es-x-formal', 'es-formal'],
  ['hu-x-formal', 'hu-formal'],
  ['jv-x-bms', 'map-bms'],
  ['ro-cyrl-md', 'mo'],
  ['nrf', 'nrm'],
  ['nl-x-informal', 'nl-informal'],
  ['nap-x-tara', 'roa-tara'],
  ['en-simple', 'simple'],
  ['sr-cyrl', 'sr-ec'],
  ['sr-latn', 'sr-el'],
  ['crh-latn-ro', 'crh-ro'],
  ['kk-arab-cn', 'kk-cn'],
  ['kk-latn-tr', 'kk-tr'],
  ['zh-hans-cn', 'zh-cn'],
  ['zh-hans-sg', 'zh-sg'],
  ['zh-hans-my', 'zh-my'],
  ['zh-hant-tw', 'zh-tw'],
  ['zh-hant-hk', 'zh-hk'],
  ['zh-hant-mo', 'zh-mo'],
])

export function toMediaWikiLanguageCode(language: string): string {
  const code = language.toLowerCase()
  return bcp47ToInternal.get(code) ?? code
}
