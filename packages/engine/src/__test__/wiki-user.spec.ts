import { describe, expect, it } from 'vitest'
import { LoggerLevel } from '@inpageedit/logger'
import { InPageEdit } from '../InPageEdit.js'
import { MemoryStorageDriver } from '../services/storage/memory.js'
import type { WikiUserInfo } from '../types/WikiMetadata.js'
import { MockWiki } from './utils/mockWiki.js'
import { MOCK_USER_INFO } from './utils/constants.js'

async function boot(
  wiki: MockWiki,
  driver: MemoryStorageDriver,
  user: { id: number; name: string },
  beforeStart?: (ipe: InPageEdit) => void
) {
  const ipe = new InPageEdit({
    api: { client: wiki.createClient() },
    storage: { driver },
    bootstrap: { user },
    logLevel: LoggerLevel.silent,
  })
  beforeStart?.(ipe)
  await ipe.start()
  await ipe.ready
  return ipe
}

const OTHER_USER = { ...MOCK_USER_INFO, id: MOCK_USER_INFO.id + 1, name: 'Another user' }

describe('wiki 用户身份', () => {
  it('同一浏览器切换账号后，丢弃上一个账号的缓存，按当前账号识别', async () => {
    const driver = new MemoryStorageDriver()
    const wiki = new MockWiki()
    const first = await boot(wiki, driver, { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name })
    expect(first.wiki.userInfo.id).toBe(MOCK_USER_INFO.id)
    await first.stop()

    wiki.userinfo = OTHER_USER
    const second = await boot(wiki, driver, { id: OTHER_USER.id, name: OTHER_USER.name })
    expect(second.wiki.userInfo.id).toBe(OTHER_USER.id)
    expect(second.wiki.userInfo.name).toBe('Another user')
  })

  it('过期的 userinfo 缓存在后台刷新，发现账号变化时更新并发出 wiki/user-changed', async () => {
    const driver = new MemoryStorageDriver()
    const wiki = new MockWiki()
    const user = { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name }
    const first = await boot(wiki, driver, user)
    await first.stop()

    // Stale userinfo, no siteinfo: the userinfo revalidation can finish before siteinfo arrives
    const store = driver.open('InPageEdit', 'example.com/w|wiki-metadata')
    const entry = (await store.get('userinfo'))!
    await store.set('userinfo', { ...entry, time: 0 })
    await store.delete('siteinfo')
    wiki.userinfo = OTHER_USER

    let changed!: Promise<{ previous: WikiUserInfo; current: WikiUserInfo }>
    const second = await boot(wiki, driver, user, (ipe) => {
      changed = new Promise((resolve) => ipe.on('wiki/user-changed', resolve))
    })
    const { previous, current } = await changed
    expect(previous.id).toBe(MOCK_USER_INFO.id)
    expect(current.id).toBe(OTHER_USER.id)
    expect(second.wiki.userInfo.id).toBe(OTHER_USER.id)
  })
})
