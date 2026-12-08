import { defineConfig } from 'rolldown'
import { dts } from 'rolldown-plugin-dts'

export default defineConfig({
  input: './src/index.ts',
  plugins: [dts({ sourcemap: false, tsconfig: 'tsconfig.json', emitDtsOnly: true })],
  external: [/^@cordisjs\//, /^@inpageedit\//, /^wiki-saikou/, /^zod/],
  output: { dir: 'dist', format: 'es', cleanDir: false },
})
