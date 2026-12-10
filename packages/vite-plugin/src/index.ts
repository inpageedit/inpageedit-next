import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import type { Plugin, ResolvedConfig, UserConfig } from 'vite'
import { ipeHmr } from './hmr.js'

export { ipeHmr, rewriteDefaultExport, type IPEHmrOptions } from './hmr.js'

export interface IPEPluginOptions {
  /**
   * The plugin entry, relative to the Vite root; it must `export default` a Cordis plugin.
   * Default: the first of `src/index.{ts,tsx,js,jsx}` that exists.
   */
  entry?: string
}

/** `package.json#$ipe`: how the plugin store loads an npm package. */
export interface IPEPackageManifest {
  /** ESM module whose default export is the Cordis plugin, relative to the package root */
  entry: string
  /** Stylesheets loaded with the plugin, relative to the package root */
  styles?: string[]
}

const DEFAULT_ENTRIES = ['src/index.ts', 'src/index.tsx', 'src/index.js', 'src/index.jsx']
const DEFAULT_PORT = 5173

/**
 * Develop and build one InPageEdit plugin.
 *
 * - `vite`: the entry hot-reloads inside any IPE page (a live wiki included); the dev server
 *   prints the line to paste into common.js or the browser console.
 * - `vite build`: an ES module plus one stylesheet, checked against `package.json#$ipe`.
 */
export function ipePlugin(options: IPEPluginOptions = {}): Plugin[] {
  let root = process.cwd()
  let entry = options.entry
  const entryOf = (at: string) => {
    if (entry) return entry
    const found = DEFAULT_ENTRIES.find((file) => existsSync(resolve(at, file)))
    if (!found)
      throw new Error(
        `[inpageedit] No plugin entry: create one of ${DEFAULT_ENTRIES.join(', ')} or pass \`entry\``
      )
    return (entry = found)
  }

  const devServer: Plugin = {
    name: 'inpageedit:dev-server',
    apply: 'serve',
    config(config) {
      const port = config.server?.port ?? DEFAULT_PORT
      return {
        server: {
          // Wikis load the entry cross-origin; Vite only allows localhost origins by default.
          cors: config.server?.cors ?? { origin: true },
          // Asset URLs in injected CSS must point at the dev server, not at the wiki.
          origin: config.server?.origin ?? `http://localhost:${port}`,
          // The origin above names this port, so do not drift to another one.
          strictPort: config.server?.strictPort ?? true,
          port,
        },
      } satisfies UserConfig
    },
    configResolved(config) {
      root = config.root
    },
    configureServer(server) {
      server.httpServer?.once('listening', () => {
        const url = `${server.config.server.origin}/${entryOf(root)}`
        setTimeout(() => {
          server.config.logger.info(
            `\n  InPageEdit: paste into the browser console of a wiki page (not common.js):\n\n` +
              `  import(${JSON.stringify(url)}).then((m) => (window.__IPE_MODULES__ ||= []).push(m.default))\n`
          )
        })
      })
    },
  }

  let resolved: ResolvedConfig
  const build: Plugin = {
    name: 'inpageedit:build',
    apply: 'build',
    config(config) {
      if (config.build?.lib) return
      return {
        build: {
          lib: {
            entry: entryOf(config.root ? resolve(config.root) : process.cwd()),
            formats: ['es'],
            fileName: 'index',
            cssFileName: 'style',
          },
        },
      } satisfies UserConfig
    },
    configResolved(config) {
      resolved = config
    },
    writeBundle(output, bundle) {
      const outDir = output.dir ?? resolve(resolved.root, resolved.build.outDir)
      const emitted = Object.keys(bundle).map((file) =>
        relative(resolved.root, resolve(outDir, file))
      )
      checkManifest(resolved.root, emitted)
    },
  }

  return [ipeHmr({ include: (config) => entryOf(config.root) }), devServer, build]
}

const normalize = (path: string) => path.replace(/\\/g, '/').replace(/^\.\//, '')

/** Fail the build when `package.json#$ipe` does not describe what was just built. */
export function checkManifest(root: string, emitted: string[]) {
  const files = emitted.map(normalize)
  const js = files.filter((file) => /\.m?js$/.test(file))
  const css = files.filter((file) => file.endsWith('.css'))
  const suggestion = JSON.stringify({ entry: js[0], ...(css.length ? { styles: css } : {}) })

  const pkgPath = resolve(root, 'package.json')
  const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, 'utf8')) : undefined
  const manifest: IPEPackageManifest | undefined = pkg?.$ipe
  const problems: string[] = []
  if (!manifest?.entry) {
    problems.push('package.json has no `$ipe.entry`')
  } else {
    if (!files.includes(normalize(manifest.entry)))
      problems.push(`\`$ipe.entry\` is ${manifest.entry}, which this build did not produce`)
    for (const style of manifest.styles ?? [])
      if (!files.includes(normalize(style)))
        problems.push(`\`$ipe.styles\` lists ${style}, which this build did not produce`)
    const listed = new Set((manifest.styles ?? []).map(normalize))
    for (const file of css)
      if (!listed.has(file)) problems.push(`${file} was built but is missing from \`$ipe.styles\``)
  }
  if (problems.length) {
    throw new Error(
      `[inpageedit] ${problems.join('; ')}.\nSet in package.json: "$ipe": ${suggestion}`
    )
  }
}
