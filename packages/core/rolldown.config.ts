import { defineConfig } from 'rolldown'
import { dts } from 'rolldown-plugin-dts'

// Type declarations only; the JavaScript comes from Vite.
export default defineConfig({
  input: { index: './src/index.ts', browser: './src/browser.ts' },
  tsconfig: 'tsconfig.json',
  plugins: [dts({ sourcemap: false, tsconfig: 'tsconfig.json', emitDtsOnly: true })],
  resolve: { alias: { '@': './src' } },
  external: [/\.s?css$/, /\.sass$/, /^@inpageedit\//, /^wiki-saikou/, /^solid-js/, /^@solidjs\//],
  output: { dir: 'dist', format: 'es', cleanDir: false },
})
