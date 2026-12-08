import type { Plugin } from 'vite'

/** Plugin entries: `src/plugins/<name>/index.ts(x)` in core and engine. */
const PLUGIN_ENTRY = /\/packages\/(core|engine)\/src\/plugins\/[^/]+\/index\.tsx?$/
const EXPORT_DEFAULT = /^export default (?!interface\b|type\b)/m
const HMR_VAR = '__ipe_hmr_default'

/**
 * Hot-reload one InPageEdit plugin at a time.
 *
 * Every plugin entry becomes an HMR boundary. When it re-executes, the runtime
 * (`globalThis.__IPE_HMR__`, installed by the autoloader in dev) disposes every fork of the
 * previous plugin object and installs the new one with the same parent and config.
 * Cordis then reloads whatever depends on the plugin's services. Plugin code needs nothing.
 */
export function ipePluginHmr(): Plugin {
  return {
    name: 'ipe:plugin-hmr',
    apply: 'serve',
    enforce: 'post',
    transform(code, id) {
      const path = id.split('?')[0]
      if (!PLUGIN_ENTRY.test(path) || !EXPORT_DEFAULT.test(code)) return
      const out =
        code.replace(EXPORT_DEFAULT, `const ${HMR_VAR} = `) +
        `
export default ${HMR_VAR}
if (import.meta.hot) {
  const prev = import.meta.hot.data.plugin
  import.meta.hot.data.plugin = ${HMR_VAR}
  if (prev && prev !== ${HMR_VAR}) globalThis.__IPE_HMR__?.(prev, ${HMR_VAR}, ${JSON.stringify(path)})
  import.meta.hot.accept()
}
`
      return { code: out, map: null }
    },
  }
}
