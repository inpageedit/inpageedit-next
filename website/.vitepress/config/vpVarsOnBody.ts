/**
 * Re-declare VitePress's theme variables on `body` as well as `:root`.
 *
 * The docs theme maps `--vp-c-*` onto IPE's `--ipe-*` tokens on `body`, because IPE skins and
 * `[data-ipe-theme]` live on `body`. A custom property resolves where it is declared, so VitePress's
 * derived variables (`--vp-button-brand-bg: var(--vp-c-brand-3)` and ~130 more) declared only on
 * `:root` would keep VitePress's own colours. Declaring them on `body` too makes them resolve
 * against the body-level overrides. Only `vars.css` of the default theme is touched.
 */
export const vpVarsOnBody = {
  postcssPlugin: 'vp-vars-on-body',
  Rule(rule: { selector: string; source?: { input?: { file?: string } } }) {
    const file = rule.source?.input?.file?.replaceAll('\\', '/') ?? ''
    if (!file.endsWith('/theme-default/styles/vars.css')) return
    if (rule.selector === ':root') rule.selector = ':root, body'
    else if (rule.selector === '.dark') rule.selector = '.dark, .dark body'
  },
}
