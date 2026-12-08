import { createFilter, type FilterPattern, type Plugin, type ResolvedConfig } from 'vite'

export interface IPEHmrOptions {
  /**
   * Plugin entry modules: each must `export default` a Cordis plugin. Strings resolve against the
   * Vite root; a function is called once the config is resolved.
   */
  include: FilterPattern | ((config: ResolvedConfig) => FilterPattern)
  exclude?: FilterPattern
}

const HMR_VAR = '__ipe_hmr_default'
// `export default class Foo` / `export default function foo`: keep the declaration so code that
// refers to `Foo` by name still works, and re-export it afterwards.
const NAMED_DECLARATION =
  /^export default ((?:abstract\s+)?class|(?:async\s+)?function\s*\*?)\s+([A-Za-z_$][\w$]*)/m
const EXPRESSION = /^export default (?!interface\b|type\b)/m

/**
 * Turn every plugin entry into an HMR boundary. When an entry re-executes, the IPE runtime
 * (`globalThis.__IPE_HMR__`, present in every IPE build) disposes each instance of the previous
 * plugin and installs the new one with the same parent and config. Plugin code needs nothing.
 */
export function ipeHmr(options: IPEHmrOptions): Plugin {
  let filter: (id: string) => boolean = () => false
  return {
    name: 'inpageedit:hmr',
    apply: 'serve',
    enforce: 'post',
    configResolved(config) {
      const include =
        typeof options.include === 'function' ? options.include(config) : options.include
      filter = createFilter(include, options.exclude, { resolve: config.root })
    },
    transform(code, id) {
      const path = id.split('?')[0]
      if (!filter(path)) return
      const out = rewriteDefaultExport(code)
      if (!out) {
        this.warn(`${path} has no \`export default <plugin>\`, so it cannot hot-reload`)
        return
      }
      return {
        code: `${out}
if (import.meta.hot) {
  const prev = import.meta.hot.data.plugin
  import.meta.hot.data.plugin = ${HMR_VAR}
  if (prev && prev !== ${HMR_VAR}) globalThis.__IPE_HMR__?.(prev, ${HMR_VAR}, ${JSON.stringify(path)})
  import.meta.hot.accept()
}
`,
        map: null,
      }
    },
  }
}

/** Bind the default export to a local name and re-export it; undefined when there is none to bind. */
export function rewriteDefaultExport(code: string): string | undefined {
  const named = code.match(NAMED_DECLARATION)
  if (named) {
    const [statement, keyword, name] = named
    return (
      code.replace(statement, `${keyword} ${name}`) +
      `\nconst ${HMR_VAR} = ${name}\nexport default ${HMR_VAR}\n`
    )
  }
  if (EXPRESSION.test(code)) {
    return code.replace(EXPRESSION, `const ${HMR_VAR} = `) + `\nexport default ${HMR_VAR}\n`
  }
  return undefined
}
