import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@cordisjs/core'
import { Schema } from '../schema.js'
import { bootEngine } from './utils/boot.js'
import { MemoryStorageDriver } from '../services/storage/memory.js'
import type { KVStore } from '../services/storage/index.js'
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

  it('serializes one key and publishes only committed writes in order', async () => {
    const pending: Array<{ value: unknown; complete: () => void }> = []
    const driver = new (class extends MemoryStorageDriver {
      override open(namespace: string, name: string): KVStore {
        const kv = super.open(namespace, name)
        if (!name.includes('|preferences:')) return kv
        return {
          get: kv.get.bind(kv),
          entries: kv.entries.bind(kv),
          clear: kv.clear.bind(kv),
          async set(key, entry) {
            await new Promise<void>((complete) => pending.push({ value: entry.value, complete }))
            await kv.set(key, entry)
          },
          async delete() {
            throw new Error('delete failed')
          },
        }
      }
    })()
    const { ipe } = await bootEngine({ driver })
    const prefs = ipe.preferences.define('demo', { schema })
    const events: string[] = []
    prefs.watch('text', (value) => events.push(value))
    const first = prefs.set('text', 'first')
    const second = prefs.set('text', 'second')
    await vi.waitFor(() => expect(pending.map(({ value }) => value)).toEqual(['first']))
    expect(prefs.get('text')).toBe('a')
    expect(events).toEqual([])
    pending[0]!.complete()
    await first
    await vi.waitFor(() => expect(pending.map(({ value }) => value)).toEqual(['first', 'second']))
    expect(prefs.get('text')).toBe('first')
    expect(events).toEqual(['first'])
    pending[1]!.complete()
    await second
    expect(prefs.get('text')).toBe('second')
    expect(events).toEqual(['first', 'second'])
    await expect(prefs.set('text', undefined)).rejects.toThrow('delete failed')
    expect(prefs.get('text')).toBe('second')
    expect(await ipe.preferences.database.get('demo.text')).toBe('second')
    expect(events).toEqual(['first', 'second'])
    await ipe.stop()
  })

  it('uses parsed values for stored inputs and configuration layers without returning mutable state', async () => {
    const { ipe } = await bootEngine()
    ipe.preferences.define('demo', {
      schema: Schema.object({
        transformed: Schema.transform(Schema.string(), (input) => `${input}!`),
        list: Schema.array(Schema.string()),
      }),
    })
    await ipe.preferences.set('demo', 'transformed', 'user')
    expect(ipe.preferences.get('demo', 'transformed')).toBe('user!')
    const inputs = { list: ['site'] }
    ipe.preferences.setDefaults('demo', inputs)
    inputs.list.push('changed')
    const result = ipe.preferences.get('demo', 'list') as string[]
    result.push('changed')
    expect(ipe.preferences.get('demo', 'list')).toEqual(['site'])
    ipe.preferences.lock('demo', { transformed: 'locked' })
    expect(ipe.preferences.getLock('demo', 'transformed')?.value).toBe('locked!')
    await ipe.stop()
  })

  it('restores the latest surviving definition after non-LIFO unloads', async () => {
    const { ipe } = await bootEngine()
    const register = (name: string) =>
      ipe.plugin({
        name,
        apply(ctx: Context) {
          ;(ctx as InPageEdit).preferences.define('demo', {
            schema: Schema.object({ label: Schema.string().default(name) }),
          })
        },
      })
    const base = register('base')
    const middle = register('middle')
    const newest = register('newest')
    expect(ipe.preferences.get('demo', 'label')).toBe('newest')
    middle.dispose()
    expect(ipe.preferences.get('demo', 'label')).toBe('newest')
    newest.dispose()
    expect(ipe.preferences.get('demo', 'label')).toBe('base')
    base.dispose()
    expect(ipe.preferences.getDefinition('demo')).toBeUndefined()
    await ipe.stop()
  })
})
