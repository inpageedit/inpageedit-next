import { defaultClientConditions, defaultServerConditions, defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  define: {
    'import.meta.env.__VERSION__': JSON.stringify(pkg.version),
  },
  // Workspace packages expose their TypeScript sources under the "source" condition.
  resolve: { conditions: ['source', ...defaultClientConditions] },
  ssr: { resolve: { conditions: ['source', ...defaultServerConditions] } },
  build: {
    target: 'es2022',
    lib: {
      entry: { index: 'src/index.ts' },
      formats: ['es'],
      fileName: (_, entryName) => `${entryName}.js`,
    },
    sourcemap: true,
    emptyOutDir: true,
    rollupOptions: {
      external: [/^@cordisjs\//, /^@inpageedit\//, /^wiki-saikou/, /^schemastery/],
    },
  },
  test: {
    environment: 'node',
  },
})
