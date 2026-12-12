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
  user?: { id: number; name: string | null },
  beforeStart?: (ipe: InPageEdit) => void
) {
  const ipe = new InPageEdit({
    api: { client: wiki.createClient() },
    storage: { driver },
    bootstrap: user ? { user } : undefined,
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

  it('过期缓存先确认账号再绑定偏好，并通知账号变化', async () => {
    const driver = new MemoryStorageDriver()
    const wiki = new MockWiki()
    const user = { id: MOCK_USER_INFO.id, name: MOCK_USER_INFO.name }
    const first = await boot(wiki, driver, user)
    await first.preferences.database.set('loader.example', false)
    await first.stop()

    // Revalidate stale userinfo before publishing wiki to Preferences.
    const store = driver.open('InPageEdit', 'example.com/w|wiki-metadata')
    const entry = (await store.get('userinfo'))!
    await store.set('userinfo', { ...entry, time: 0 })
    await store.delete('siteinfo')
    wiki.userinfo = OTHER_USER

    let changed!: Promise<{ previous: WikiUserInfo; current: WikiUserInfo }>
    const second = await boot(wiki, driver, user, (ipe) => {
      changed = new Promise((resolve) => ipe.on('wiki/user-changed', (change) => {
        expect(ipe.wiki.userInfo).toEqual(change.current)
        resolve(change)
      }))
    })
    const { previous, current } = await changed
    expect(previous.id).toBe(MOCK_USER_INFO.id)
    expect(current.id).toBe(OTHER_USER.id)
    expect(second.wiki.userInfo.id).toBe(OTHER_USER.id)
    expect(second.loader.isEnabled('example')).toBe(true)
    await second.stop()
  })

  it('没有启动账号信息时不会读取另一账号的新鲜缓存或插件配置', async () => {
    const driver = new MemoryStorageDriver()
    const wiki = new MockWiki()
    const first = await boot(wiki, driver)
    await first.preferences.database.set('loader.example', false)
    await first.stop()

    wiki.userinfo = OTHER_USER
    const second = await boot(wiki, driver)
    expect(second.wiki.userInfo.id).toBe(OTHER_USER.id)
    expect(second.loader.isEnabled('example')).toBe(true)
    await second.preferences.database.set('loader.example', true)
    await second.stop()

    wiki.userinfo = MOCK_USER_INFO
    const third = await boot(wiki, driver)
    expect(third.loader.isEnabled('example')).toBe(false)
    await third.stop()
  })

  it('匿名账号不共用编号为 0 的用户信息缓存', async () => {
    const driver = new MemoryStorageDriver()
    const wiki = new MockWiki()
    const anonymous = { id: 0, name: null }
    wiki.userinfo = { ...MOCK_USER_INFO, id: 0, name: '192.0.2.1' }
    const first = await boot(wiki, driver, anonymous)
    await first.stop()

    wiki.userinfo = { ...wiki.userinfo, name: '192.0.2.2' }
    const second = await boot(wiki, driver, anonymous)
    expect(second.wiki.userInfo.name).toBe('192.0.2.2')
    await second.stop()
  })
})
