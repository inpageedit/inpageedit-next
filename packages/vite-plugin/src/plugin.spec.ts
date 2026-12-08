import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { rewriteDefaultExport } from './hmr.js'
import { checkManifest } from './index.js'

describe('rewriteDefaultExport', () => {
  it('具名 class 保留声明，模块内仍可按名字引用', () => {
    const out = rewriteDefaultExport('export default class Foo {}\nFoo.inject = ["x"]\n')!
    expect(out).toMatch(/^class Foo \{\}/)
    expect(out).toContain('Foo.inject')
    expect(out).toContain('const __ipe_hmr_default = Foo\nexport default __ipe_hmr_default')
  })

  it('具名 function / async function 同样保留声明', () => {
    expect(rewriteDefaultExport('export default function apply(ctx) {}')).toMatch(/^function apply/)
    expect(rewriteDefaultExport('export default async function apply(ctx) {}')).toMatch(
      /^async function apply/
    )
  })

  it('表达式形式绑定到本地变量', () => {
    const out = rewriteDefaultExport('export default { name: "x", apply() {} }')!
    expect(out).toMatch(/^const __ipe_hmr_default = \{ name/)
    expect(out.match(/export default/g)).toHaveLength(1)
  })

  it('没有默认导出时返回 undefined', () => {
    expect(rewriteDefaultExport('export const a = 1')).toBeUndefined()
    expect(rewriteDefaultExport('export default interface Foo {}')).toBeUndefined()
  })
})

describe('checkManifest', () => {
  const pkg = ($ipe?: unknown) => {
    const dir = mkdtempSync(join(tmpdir(), 'ipe-vite-'))
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', $ipe }))
    return dir
  }

  it('$ipe 与产物一致时通过', () => {
    const root = pkg({ entry: './dist/index.js', styles: ['dist/style.css'] })
    expect(() => checkManifest(root, ['dist/index.js', 'dist/style.css'])).not.toThrow()
  })

  it('缺少 $ipe 时失败并给出建议写法', () => {
    expect(() => checkManifest(pkg(), ['dist/index.js'])).toThrow(/"entry":"dist\/index.js"/)
  })

  it('entry 指向不存在的产物时失败', () => {
    expect(() => checkManifest(pkg({ entry: 'lib/main.js' }), ['dist/index.js'])).toThrow(
      /lib\/main.js/
    )
  })

  it('构建出的 CSS 没写进 styles 时失败', () => {
    expect(() =>
      checkManifest(pkg({ entry: 'dist/index.js' }), ['dist/index.js', 'dist/style.css'])
    ).toThrow(/dist\/style.css was built/)
  })
})
