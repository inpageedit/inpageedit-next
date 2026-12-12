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

  it('waits for a shared lazy locale and emits only for the latest language', async () => {
    const { ipe } = await bootEngine()
    try {
      await ipe.i18n.setLanguage('en')
      let requests = 0
      const shared = deferred<{ title: string }>()
      const stale = deferred<{ title: string }>()
      await ipe.i18n.define('asyncLocales', {
        'zh-hans': () => { requests++; return shared.promise },
        ja: () => stale.promise,
      })
      const events: string[] = []
      ipe.on('i18n/changed', ({ language }) => events.push(language))
      const outdated = ipe.i18n.setLanguage('ja')
      const first = ipe.i18n.setLanguage('zh-cn')
      const latest = ipe.i18n.setLanguage('zh-hans')
      let finished = false
      void latest.then(() => { finished = true })
      await firstTick()
      expect(requests).toBe(1)
      expect(finished).toBe(false)
      expect(events).toEqual([])
      shared.resolve({ title: '简体' })
      await Promise.all([first, latest])
      expect(ipe.$('asyncLocales.title')).toBe('简体')
      expect(events).toEqual(['zh-hans'])
      stale.resolve({ title: '日本語' })
      await outdated
      expect(ipe.i18n.language).toBe('zh-hans')
      expect(events).toEqual(['zh-hans'])
    } finally {
      await ipe.stop()
    }
  })

  it('does not put translations back after their namespace is unloaded', async () => {
    const { ipe } = await bootEngine()
    try {
      await ipe.i18n.setLanguage('en')
      let registered!: Promise<void>
      const pending = deferred<{ old: string }>()
      const started = deferred<void>()
      const fork = ipe.plugin((ctx: Context) => {
        registered = (ctx as InPageEdit).i18n.define('gone', {
          en: () => { started.resolve(); return pending.promise },
        })
      })
      await started.promise
      fork.dispose()
      pending.resolve({ old: 'old' })
      await registered
      expect(ipe.i18n.has('gone.old')).toBe(false)
    } finally {
      await ipe.stop()
    }
  })

  it('replacing a namespace gives it new messages and independent load state', async () => {
    const { ipe } = await bootEngine()
    try {
      await ipe.i18n.setLanguage('en')
      let oldLoad!: Promise<void>
      const old = deferred<{ key: string }>()
      const started = deferred<void>()
      const original = ipe.plugin((ctx: Context) => {
        oldLoad = (ctx as InPageEdit).i18n.define('replaceable', {
          en: { title: 'old title', obsolete: 'old only' },
          ja: () => { started.resolve(); return old.promise },
        })
      })
      expect(ipe.$('replaceable.title')).toBe('old title')
      await oldLoad
      const oldLanguage = ipe.i18n.setLanguage('ja')
      await started.promise
      let replacementLoad!: Promise<void>
      const replacement = ipe.plugin((ctx: Context) => {
        replacementLoad = (ctx as InPageEdit).i18n.define('replaceable', {
          en: { title: 'new title' },
          ja: async () => ({ key: 'new' }),
        })
      })
      await replacementLoad
      old.resolve({ key: 'old' })
      await oldLanguage
      original.dispose()
      expect(ipe.$('replaceable.key')).toBe('new')
      expect(ipe.$('replaceable.title')).toBe('new title')
      expect(ipe.i18n.has('replaceable.obsolete')).toBe(false)
      replacement.dispose()
      expect(ipe.i18n.has('replaceable.key')).toBe(false)
    } finally {
      await ipe.stop()
    }
  })

  it('allows a failed lazy locale to be retried', async () => {
    const { ipe } = await bootEngine()
    try {
      await ipe.i18n.setLanguage('en')
      let calls = 0
      await ipe.i18n.define('flaky', {
        ja: async () => {
          if (++calls === 1) throw new Error('temporary failure')
          return { title: 'loaded' }
        },
      })
      await ipe.i18n.setLanguage('ja')
      expect(ipe.i18n.has('flaky.title')).toBe(false)
      await ipe.i18n.setLanguage('ja')
      expect(ipe.$('flaky.title')).toBe('loaded')
      expect(calls).toBe(2)
    } finally {
      await ipe.stop()
    }
  })

  it('unloads locale overrides independently, out of registration order', async () => {
    const { ipe } = await bootEngine()
    try {
      await ipe.i18n.setLanguage('en')
      const a = ipe.plugin((ctx: Context) => {
        void (ctx as InPageEdit).i18n.define('$en', { 'std.cancel': 'first', 'custom.first': 'first' })
      })
      const b = ipe.plugin((ctx: Context) => {
        void (ctx as InPageEdit).i18n.define('$en', { 'std.cancel': 'second' })
      })
      expect(ipe.$('std.cancel')).toBe('second')
      a.dispose()
      expect(ipe.$('std.cancel')).toBe('second')
      expect(ipe.i18n.has('custom.first')).toBe(false)
      b.dispose()
      expect(ipe.$('std.cancel')).toBe('Cancel')
    } finally {
      await ipe.stop()
    }
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

const firstTick = () => new Promise<void>((resolve) => setTimeout(resolve))
