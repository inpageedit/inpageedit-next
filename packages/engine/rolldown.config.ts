import { defineConfig, type RolldownOptions } from 'rolldown'
import { dts } from 'rolldown-plugin-dts'

// Type declarations only; the JavaScript comes from Vite.
const build = (input: string, external: RegExp[] = []): RolldownOptions => ({
  input,
  plugins: [dts({ sourcemap: false, tsconfig: 'tsconfig.json', dtsOnly: true })],
  external: [/^@cordisjs\//, /^@inpageedit\//, /^wiki-saikou/, /^zod/, ...external],
  output: { dir: 'dist', format: 'es', cleanDir: false },
})

// zod.d.ts must stay a file of its own. Bundled into index.d.ts, `export * as z` becomes a
// namespace that drops `export type * from 'zod'`, and consumers lose `z.infer`, `z.ZodRawShape`…
export default defineConfig([build('./src/index.ts', [/^\.\/zod\.js$/]), build('./src/zod.ts')])
