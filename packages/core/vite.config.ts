/// <reference types="vitest/config" />
import { defineConfig, type Plugin, type UserConfig } from 'vite'
import solid from '@solidjs/vite-plugin'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import pkg from './package.json' with { type: 'json' }
// Source import: `pnpm dev` works without building the workspace vite-plugin first
import { ipeHmr } from '../vite-plugin/src/hmr.js'

const BUILD_FORMAT = process.env.VITE_BUILD_FORMAT || 'import'
const r = (p: string) => resolve(import.meta.dirname, p)

export default defineConfig(({ command }) => {
  const isServe = command === 'serve'
  const config: UserConfig = {
    plugins: [
      solid(),
      // Every plugin entry in core and engine hot-reloads on its own
      isServe &&
        ipeHmr({ include: /\/packages\/(core|engine)\/src\/plugins\/[^/]+\/index\.tsx?$/ }),
      isServe && mockNpmRegistry(),
      isServe && devStyleSlot(),
    ],
    resolve: {
      alias: {
        '@': r('src'),
        // Workspace sources: edits in engine/logger hot-reload without a build step.
        // The modal package is consumed from its build (it is compiled with jsx-dom, not Solid).
        // Before '@inpageedit/engine': a string alias also matches its subpaths
        '@inpageedit/engine/testing': r('../engine/src/__test__/utils/index.ts'),
        '@inpageedit/engine': r('../engine/src/index.ts'),
        '@inpageedit/logger': r('../logger/src/index.ts'),
        'idb-plus': r('../idb-plus/src/index.ts'),
      },
    },
    // The library can be installed on a CDN or self-hosted under any path. Resolve the
    // packaged About image relative to the emitted JS, not the MediaWiki page URL.
    experimental: {
      renderBuiltUrl(filename, { type }) {
        if (type !== 'asset' || filename !== 'ipe-next-uwu.webp') return
        if (BUILD_FORMAT !== 'bundle') return { relative: true }
        // The preferences code is initialized after the script tag has finished executing.
        return { runtime: `new URL(${JSON.stringify(filename)}, __ipeBundleAssetBase).href` }
      },
    },
    define: {
      'import.meta.env.__VERSION__': JSON.stringify(
        isServe
          ? `${pkg.version}-dev.${new Date().toISOString().split('T')[0].replaceAll('-', '')}`
          : pkg.version
      ),
    },
    server: { host: true, port: 1005, cors: true },
    preview: { host: true, port: 1005, cors: true },
    test: {
      environment: 'happy-dom',
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
    },
  }

  if (BUILD_FORMAT === 'import') {
    config.build = {
      target: 'es2022',
      lib: {
        entry: { index: r('src/index.ts'), browser: r('src/browser.ts') },
        formats: ['es'],
        fileName: (_, entryName) => `${entryName}.js`,
        cssFileName: 'style',
      },
      emptyOutDir: true,
      sourcemap: true,
      // Keep dynamic-import chunks: lazy plugins and locales are fetched on demand.
    }
  } else if (BUILD_FORMAT === 'bundle') {
    config.build = {
      target: 'es2020',
      outDir: 'lib',
      emptyOutDir: true,
      sourcemap: true,
      lib: {
        entry: r('src/index.ts'),
        name: 'InPageEditBundle',
        formats: ['umd'],
        fileName: (format) => `index.${format}.js`,
        cssFileName: 'style',
      },
    }
  } else {
    throw new Error(`Invalid build format: ${BUILD_FORMAT}`)
  }

  // Lib mode does not minify ES output by default. console.* calls are dropped; the logger
  // reads console methods by property access, so its output survives.
  config.build.minify = true
  config.build.rolldownOptions = {
    output: {
      ...(BUILD_FORMAT === 'bundle' && {
        intro: 'var __ipeBundleAssetBase = document.currentScript?.src || document.baseURI;',
      }),
      minify: { compress: { dropConsole: true }, mangle: true, codegen: true },
    },
  }
  return config
})

/**
 * Dev-only npm registry for the plugin store: `/src/__mock__/npm/registry/<name>` serves
 * `<name>.json`. Packument URLs have no extension, which Vite would otherwise transform as a JS
 * module or answer with index.html.
 */
/**
 * Run dev/style-slot.ts before the autoloader, so core's styles sit in IPE's style slot as in a
 * release. A transform rather than an import in src/index.ts: the autoloader is the SDK example
 * and imports only from browser.ts; this also covers the loader pasted into a real wiki.
 */
function devStyleSlot(): Plugin {
  const entry = r('src/index.ts')
  return {
    name: 'ipe:dev-style-slot',
    apply: 'serve',
    transform(code, id) {
      if (id.split('?')[0] !== entry) return
      // Same line: every line keeps its number, so the entry's source map still lines up
      return { code: `import '/dev/style-slot.ts';${code}`, map: null }
    },
  }
}

function mockNpmRegistry(): Plugin {
  return {
    name: 'ipe:mock-npm-registry',
    configureServer(server) {
      server.middlewares.use('/src/__mock__/npm/registry/', async (req, res) => {
        const name = decodeURIComponent((req.url ?? '').slice(1).split('?')[0])
        try {
          const body = await readFile(r(`src/__mock__/npm/registry/${name}.json`))
          res.setHeader('content-type', 'application/json')
          res.end(body)
        } catch {
          res.statusCode = 404
          res.end('{"error":"Not found"}')
        }
      })
    },
  }
}
