import type { MarkdownRenderer } from 'vitepress'

/**
 * Titles and language icons for code blocks.
 *
 * - A fence with a title outside a code group (```js [common.js]) gets a title bar.
 * - Every title, in a bar or a code-group tab, carries `data-lang` with the fence's language;
 *   the theme draws the icon from it (theme/code-titles.scss).
 *
 * Icons follow the fence language, never the title text: matching words in titles put the
 * Next.js logo on "MediaWiki:Gadget-IPE-NEXT.js".
 */
export function codeTitles(md: MarkdownRenderer) {
  const lang = (info: string) =>
    info
      .trim()
      .split(/[\s{[]/)[0]
      .toLowerCase()
  const titleOf = (info: string) => info.match(/\[((?:[^[\]]|\[[^[\]]*\])*)\]/)?.[1]

  const fence = md.renderer.rules.fence!
  md.renderer.rules.fence = (tokens, idx, ...rest) => {
    // Read the info first: VitePress's fence renderer strips the [title] from it
    const { info } = tokens[idx]
    const html = fence(tokens, idx, ...rest)
    const title = titleOf(info)
    if (!title || inCodeGroup(tokens, idx)) return html
    return `<div class="vp-code-block-title"><div class="vp-code-block-title-bar"><span class="vp-code-block-title-text" data-lang="${md.utils.escapeHtml(lang(info))}">${md.utils.escapeHtml(title)}</span></div>${html}</div>`
  }

  // VitePress renders the tab labels in the group's opening tag, in fence order
  const groupOpen = md.renderer.rules['container_code-group_open']!
  md.renderer.rules['container_code-group_open'] = (tokens, idx, ...rest) => {
    const html = groupOpen(tokens, idx, ...rest)
    if (tokens[idx].nesting !== 1) return html
    const langs: string[] = []
    for (let i = idx + 1; i < tokens.length; i++) {
      if (tokens[i].type === 'container_code-group_close') break
      if (tokens[i].type === 'fence') langs.push(lang(tokens[i].info))
    }
    let n = 0
    return html.replace(
      /<label\b/g,
      (label) => `${label} data-lang="${md.utils.escapeHtml(langs[n++] ?? '')}"`
    )
  }
}

function inCodeGroup(tokens: { type: string }[], idx: number) {
  for (let i = idx - 1; i >= 0; i--) {
    if (tokens[i].type === 'container_code-group_open') return true
    if (tokens[i].type === 'container_code-group_close') return false
  }
  return false
}
