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
