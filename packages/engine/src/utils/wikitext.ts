/**
 * Heading text of a section's wikitext (as returned by `rvsection`), or undefined
 * when the first line is not a heading (section 0, or a section edited into plain text).
 */
export function extractSectionHeading(wikitext: string): string | undefined {
  let line = (wikitext.replace(/^\s*\n/, '').split('\n', 1)[0] ?? '').trimEnd()
  // Strip trailing comments one by one. Folding them into the heading regex as a repeated group
  // backtracks exponentially on a line of many comments, and page text is anyone's input.
  while (line.endsWith('-->')) {
    const start = line.lastIndexOf('<!--')
    if (start < 0) break
    line = line.slice(0, start).trimEnd()
  }
  const match = /^(={1,6})(.+?)\1$/.exec(line)
  const heading = match?.[2].trim()
  return heading || undefined
}

/**
 * Text of the `/* … *\/` autocomment MediaWiki links to the section anchor.
 * Mirrors what the wiki's own section edit produces: link and formatting markup are removed.
 */
export function sectionAutocommentText(heading: string): string {
  return heading
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[(?:https?:)?\/\/[^\s\]]+\s+([^\]]*)\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sectionAutocomment(heading: string | undefined): string {
  const text = heading ? sectionAutocommentText(heading) : ''
  return text ? `/* ${text} */` : ''
}
