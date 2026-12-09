import { describe, expect, it } from 'vitest'
import type { Context } from '@cordisjs/core'
import { Schema } from '../schema.js'
import { bootEngine } from './utils/boot.js'
import { MemoryStorageDriver } from '../services/storage/memory.js'
import type { InPageEdit } from '../InPageEdit.js'

const schema = Schema.object({
  text: Schema.string().default('a'),
  list: Schema.array(Schema.string()).default(['x']),
})

describe('preferences 分层', () => {
  it('schema 默认 < 站点默认 < 用户值 < 锁定', async () => {
    const { ipe } = await bootEngine()
    const prefs = ipe.preferences.define('demo', { schema })
    expect(prefs.get('text')).toBe('a')

    ipe.preferences.setDefaults('demo', { text: 'site' })
    expect(prefs.get('text')).toBe('site')

    await prefs.set('text', 'user')
    expect(prefs.get('text')).toBe('user')

    const lock = ipe.plugin({
      name: 'common-js',
      apply: (ctx: Context) => (ctx as InPageEdit).preferences.lock('demo', { text: 'locked' }),
    })
    expect(prefs.get('text')).toBe('locked')
    expect(ipe.preferences.getLock('demo', 'text')?.source).toBe('common-js')
    await expect(prefs.set('text', 'again')).rejects.toThrow()

    lock.dispose()
    expect(prefs.get('text')).toBe('user')
  })

  it('getAll of a namespace without a schema lists keys from every layer', async () => {
    const { ipe } = await bootEngine()
    await ipe.preferences.set('dyn', 'mine', { a: 1 })
    ipe.preferences.setDefaults('dyn', { site: {}, mine: false })
    ipe.preferences.lock('dyn', { fixed: {} })
    expect(ipe.preferences.getAll('dyn')).toEqual({ mine: { a: 1 }, site: {}, fixed: {} })
  })

  it('等于有效默认值（深比较）的值不持久化，从而跟随默认值变化', async () => {
    const driver = new MemoryStorageDriver()
    const { ipe } = await bootEngine({ driver })
    const prefs = ipe.preferences.define('demo', { schema })
    await prefs.set('list', ['x'])
    await prefs.set('text', 'b')
    expect(ipe.preferences.exportStored()).toEqual({ 'demo.text': 'b' })

    await prefs.set('text', 'a')
    expect(ipe.preferences.exportStored()).toEqual({})
  })

  it('无效的存储值与锁定值被忽略', async () => {
    const driver = new MemoryStorageDriver()
    const first = await bootEngine({ driver })
    await first.ipe.preferences.database.set('demo.text', 123)
    const { ipe } = await bootEngine({ driver })
    const prefs = ipe.preferences.define('demo', { schema })
    expect(ipe.preferences.exportStored()).toEqual({ 'demo.text': 123 })
    expect(prefs.get('text')).toBe('a')

    ipe.preferences.lock('demo', { text: 456 })
    expect(prefs.get('text')).toBe('a')
    await expect(prefs.set('text', 1 as any)).rejects.toThrow()
  })

  it('用户值跨实例持久化', async () => {
    const driver = new MemoryStorageDriver()
    const first = await bootEngine({ driver })
    await first.ipe.preferences.define('demo', { schema }).set('text', 'kept')
    const second = await bootEngine({ driver })
    expect(second.ipe.preferences.define('demo', { schema }).get('text')).toBe('kept')
  })
})
