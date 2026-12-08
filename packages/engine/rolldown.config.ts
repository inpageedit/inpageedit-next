import { defineConfig } from 'rolldown'
import { dts } from 'rolldown-plugin-dts'

// Type declarations only; the JavaScript comes from Vite.
export default defineConfig({
  input: './src/index.ts',
  plugins: [dts({ sourcemap: false, tsconfig: 'tsconfig.json', dtsOnly: true })],
  external: [/^@cordisjs\//, /^@inpageedit\//, /^wiki-saikou/, /^schemastery/],
  output: { dir: 'dist', format: 'es', cleanDir: false },
})
