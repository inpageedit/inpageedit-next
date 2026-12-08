import { describe, expect, it } from 'vitest'
import type { Context } from '@cordisjs/core'
import { bootEngine } from './utils/boot.js'
import type { InPageEdit } from '../InPageEdit.js'

describe('i18n', () => {
  it('相对 key 解析到调用方命名空间，绝对 key 不受影响', async () => {
    const { ipe } = await bootEngine()
    await ipe.i18n.setLanguage('en')
    let ctx!: InPageEdit
    ipe.plugin({
      name: 'foo',
      apply(c: Context) {
        ctx = c as InPageEdit
        ctx.i18n.define('foo', { en: { title: 'Foo {name}' } })
      },
    })
    await new Promise((r) => setTimeout(r))
    expect(ctx.$('.title', { name: 'x' })).toBe('Foo x')
    expect(ctx.$('std.cancel')).toBe('Cancel')
    expect(() => ipe.$('.title')).toThrow()
    expect(() => ctx.$('cancel')).toThrow()
  })

  it('保留 std 命名空间', async () => {
    const { ipe } = await bootEngine()
    expect(() => ipe.i18n.define('std', { en: {} })).toThrow()
  })

  it('$<locale> 覆盖层优先，插件卸载后恢复', async () => {
    const { ipe } = await bootEngine()
    await ipe.i18n.setLanguage('zh-hans')
    expect(ipe.$('std.cancel')).toBe('取消')
    const fork = ipe.plugin((ctx: Context) => {
      ;(ctx as InPageEdit).i18n.define('$zh-hans', { 'std.cancel': '算了' })
    })
    expect(ipe.$('std.cancel')).toBe('算了')
    fork.dispose()
    expect(ipe.$('std.cancel')).toBe('取消')
  })

  it('沿 fallback 链查找，并按 Intl.PluralRules 选择复数', async () => {
    const { ipe } = await bootEngine()
    let ctx!: InPageEdit
    ipe.plugin({
      name: 'bar',
      apply(c: Context) {
        ctx = c as InPageEdit
        ctx.i18n.define('bar', {
          en: { n_one: '{count} byte', n_other: '{count} bytes', onlyEn: 'EN' },
          'zh-hans': { n: '{count} 字节' },
        })
      },
    })
    await ipe.i18n.setLanguage('zh-tw')
    expect(ctx.$('.n', { count: 2 })).toBe('2 字节')
    expect(ctx.$('.onlyEn')).toBe('EN')
    await ipe.i18n.setLanguage('en')
    expect(ctx.$('.n', { count: 1 })).toBe('1 byte')
    expect(ctx.$('.n', { count: 3 })).toBe('3 bytes')
  })

  it('Intl 不认识的 MediaWiki 语言代码（zh-classical）带 count 翻译时不抛错', async () => {
    const { ipe } = await bootEngine()
    let ctx!: InPageEdit
    ipe.plugin({
      name: 'baz',
      apply(c: Context) {
        ctx = c as InPageEdit
        ctx.i18n.define('baz', {
          en: { n_one: '{count} byte', n_other: '{count} bytes' },
          'zh-hans': { n: '{count} 字节' },
        })
      },
    })
    await ipe.i18n.setLanguage('zh-classical')
    expect(ctx.$('.n', { count: 2 })).toBe('2 字节')
  })
})
