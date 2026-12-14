import { describe, expect, it } from 'vitest'
import type { Context } from '@cordisjs/core'
import { bootEngine } from './utils/boot.js'
import type { InPageEdit } from '../InPageEdit.js'
import { resolveLocaleChain } from '../services/i18n/index.js'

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

  it('shows message keys and parameter names in qqx', async () => {
    const { ipe } = await bootEngine()
    await ipe.i18n.setLanguage('qqx')
    expect(ipe.$('std.cancel')).toBe('(std.cancel)')
    expect(ipe.$('std.cancel', { name: 'x', count: 2 })).toBe('(std.cancel: name, count)')
    expect(ipe.i18n.text('std.cancel')).toBe('(std.cancel)')
    expect(ipe.i18n.text('Literal label')).toBe('Literal label')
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

  it('BCP 47 语言码沿用 MediaWiki 对应内部码的回退链', () => {
    for (const [code, internal] of [
      ['zh-Hant-HK', 'zh-hk'],
      ['zh-Hant-TW', 'zh-tw'],
      ['zh-Hans-SG', 'zh-sg'],
      ['sr-Latn', 'sr-el'],
      ['de-x-formal', 'de-formal'],
      ['en-simple', 'simple'],
    ]) {
      expect(resolveLocaleChain(code)[0]).toBe(internal)
      expect(resolveLocaleChain(code)).toEqual(resolveLocaleChain(internal))
    }
    expect(resolveLocaleChain('ja-JP')).toEqual(['ja-jp', 'ja', 'en'])
  })

  it('透过任一语言码注册词条和覆盖层，都按同一回退链查找', async () => {
    const { ipe } = await bootEngine()
    ipe.plugin((ctx: Context) => {
      void (ctx as InPageEdit).i18n.define('variants', {
        'zh-Hant-HK': { regional: 'HK' },
        'zh-tw': { regional: 'TW' },
        'zh-hant': { regional: 'Hant', common: '繁體' },
        'zh-hans': { onlyHans: '简体' },
        en: { onlyEn: 'EN' },
      })
    })

    await ipe.i18n.setLanguage('zh-Hant-HK')
    expect(ipe.i18n.localeChain).toEqual(['zh-hk', 'zh-hant', 'zh-hans', 'zh', 'en'])
    expect(ipe.$('variants.regional')).toBe('HK')
    expect(ipe.$('variants.common')).toBe('繁體')
    expect(ipe.$('variants.onlyHans')).toBe('简体')
    expect(ipe.$('variants.onlyEn')).toBe('EN')

    await ipe.i18n.setLanguage('zh-Hant-TW')
    expect(ipe.i18n.localeChain).toEqual(['zh-tw', 'zh-hant', 'zh-hans', 'zh', 'en'])
    expect(ipe.$('variants.regional')).toBe('TW')
    expect(ipe.$('variants.common')).toBe('繁體')

    const fork = ipe.plugin((ctx: Context) => {
      void (ctx as InPageEdit).i18n.define('$zh-Hant-TW', { 'variants.regional': 'override' })
    })
    await ipe.i18n.setLanguage('zh-tw')
    expect(ipe.$('variants.regional')).toBe('override')
    fork.dispose()
    expect(ipe.$('variants.regional')).toBe('TW')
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

  it('define 返回的句柄绑定命名空间，并且仍是加载完成的 Promise', async () => {
    const { ipe } = await bootEngine()
    await ipe.i18n.setLanguage('en')
    let ctx!: InPageEdit
    let handle!: ReturnType<typeof define>
    const define = (c: InPageEdit) =>
      c.i18n.define('qux', {
        en: { a: 'A {name}', b: { c: 'C' }, n_one: '{count} item', n_other: '{count} items' },
      })
    ipe.plugin({
      name: 'qux',
      apply(c: Context) {
        ctx = c as InPageEdit
        handle = define(ctx)
      },
    })
    expect(handle.$('a', { name: 'x' })).toBe('A x')
    await handle
    expect(handle.namespace).toBe('qux')
    expect(handle.$('b.c')).toBe(ctx.$('qux.b.c'))
    expect(handle.$('n', { count: 2 })).toBe('2 items')
    await new Promise((r) => setTimeout(r))
    expect(handle.$('a', { name: 'later' })).toBe('A later')

    // Type checks: tsc fails if an expected error disappears or loose params stop compiling
    const typeOnly = () => {
      // @ts-expect-error plural forms are called by their base key
      handle.$('n_one')
      // @ts-expect-error unknown key
      handle.$('zz')
      handle.$('a', { anything: 1 })
    }
    expect(typeof typeOnly).toBe('function')
  })
})
