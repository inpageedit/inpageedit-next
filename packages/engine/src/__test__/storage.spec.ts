import { describe, expect, it } from 'vitest'
import { WikiSaikouCore } from 'wiki-saikou/core'
import { LoggerLevel } from '@inpageedit/logger'
import { InPageEdit } from '../InPageEdit.js'
import { MemoryStorageDriver } from '../services/storage/memory.js'
import { MockWiki } from './utils/mockWiki.js'

async function bootAt(endpoint: string, driver: MemoryStorageDriver) {
  const wiki = new MockWiki()
  const client = new WikiSaikouCore({
    baseURL: endpoint,
    fexiosConfigs: { fetch: wiki.fetch },
    throwOnApiError: true,
  })
  const ipe = new InPageEdit({
    api: { client },
    storage: { driver },
    logLevel: LoggerLevel.silent,
  })
  await ipe.start()
  await ipe.ready
  return ipe
}

describe('storage 按 wiki 隔离', () => {
  it('memory reads and iteration return independent structured clones', async () => {
    const store = new MemoryStorageDriver().open('namespace', 'store')
    const value = { labels: ['original'], when: new Date(0) }
    await store.set('key', { time: 42, value, version: 1 })
    value.labels.push('mutated input')

    const fromGet = (await store.get('key'))!
    ;(fromGet.value as typeof value).labels.push('mutated get')
    fromGet.time = 11
    for await (const [, entry] of store.entries()) {
      ;(entry.value as typeof value).labels.push('mutated entries')
      entry.version = 2
    }

    expect(await store.get('key')).toEqual({
      time: 42,
      value: { labels: ['original'], when: new Date(0) },
      version: 1,
    })
  })

  it('同一 driver 下不同 wiki 的同名库互不可见，scope: global 的库共享', async () => {
    const driver = new MemoryStorageDriver()
    const a = await bootAt('https://a.example.org/w/api.php', driver)
    const b = await bootAt('https://b.example.org/w/api.php', driver)

    await a.storage.createDatabase('notes').set('k', 'from a')
    expect(await b.storage.createDatabase('notes').get('k')).toBeUndefined()
    expect(await a.storage.createDatabase('notes').get('k')).toBe('from a')

    await a.storage.createDatabase('shared', { scope: 'global' }).set('k', 'from a')
    expect(await b.storage.createDatabase('shared', { scope: 'global' }).get('k')).toBe('from a')
  })
})
