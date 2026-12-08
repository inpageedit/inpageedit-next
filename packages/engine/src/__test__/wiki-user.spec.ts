import { describe, expect, it } from 'vitest'
import { LoggerLevel } from '@inpageedit/logger'
import { InPageEdit } from '../InPageEdit.js'
import { MemoryStorageDriver } from '../services/storage/memory.js'
import { MockWiki } from './utils/mockWiki.js'
import { MOCK_USER_INFO } from './utils/constants.js'

async function boot(
  wiki: MockWiki,
  driver: MemoryStorageDriver,
  user: { id: number; name: string }
) {
  const ipe = new InPageEdit({
    api: { client: wiki.createClient() },
    storage: { driver },
    bootstrap: { user },
    logLevel: LoggerLevel.silent,
  })
  await ipe.start()
  await ipe.ready
  return ipe
}

describe('wiki 用户身份', () => {
  it('同一浏览器切换账号后，丢弃上一个账号的缓存，按当前账号识别', async () => {
    const driver = new MemoryStorageDriver()
    const wiki = new MockWiki()
    const first = await boot(wiki, driver, { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name })
    expect(first.wiki.userInfo.id).toBe(MOCK_USER_INFO.id)
    await first.stop()

    const other = { ...MOCK_USER_INFO, id: MOCK_USER_INFO.id + 1, name: 'Another user' }
    wiki.userinfo = other

    const second = new InPageEdit({
      api: { client: wiki.createClient() },
      storage: { driver },
      bootstrap: { user: { id: other.id, name: other.name } },
      logLevel: LoggerLevel.silent,
    })
    await second.start()
    await second.ready
    expect(second.wiki.userInfo.id).toBe(other.id)
    expect(second.wiki.userInfo.name).toBe('Another user')
  })
})
