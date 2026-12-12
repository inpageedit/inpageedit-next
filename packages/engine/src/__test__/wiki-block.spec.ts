import { describe, expect, it } from 'vitest'
import { bootEngine } from './utils/boot.js'
import { MockWiki } from './utils/mockWiki.js'
import { MOCK_USER_INFO } from './utils/constants.js'

describe('wiki 用户封禁', () => {
  const block = {
    blockid: 42,
    blockedby: 'Admin',
    blockedbyid: 2,
    blockreason: 'Test',
    blockedtimestamp: '2020-01-01T00:00:00Z',
  }

  it.each([
    ['permanent', { ...block, blockexpiry: 'infinite' }, false],
    ['system (no ID)', { ...block, blockid: undefined, blockedbyid: 0, blockexpiry: '2999-01-01T00:00:00Z' }, false],
    ['composite (null ID)', { ...block, blockid: null, blockedbyid: 0, blockexpiry: 'infinite' }, false],
    ['partial', { ...block, blockpartial: true, blockexpiry: '2999-01-01T00:00:00Z' }, true],
    ['legacy partial', { ...block, blockpartial: '' as const, blockexpiry: '2999-01-01T00:00:00Z' }, true],
  ] as const)('recognizes an active %s block', async (_name, detail, partial) => {
    const wiki = new MockWiki()
    wiki.userinfo = { ...MOCK_USER_INFO, ...detail }
    const { ipe } = await bootEngine({ wiki })
    expect(ipe.wiki.isUserBlocked).toBe(true)
    expect(ipe.wiki.getBlockInfo()).toMatchObject({
      ...detail,
      blockid: detail.blockid ?? null,
      blockpartial: partial,
    })
    await ipe.stop()
  })

  it.each([undefined, '2000-01-01T00:00:00Z', 'invalid'])(
    'does not report a missing, expired or invalid block (%s)',
    async (blockexpiry) => {
      const wiki = new MockWiki()
      wiki.userinfo = blockexpiry ? { ...MOCK_USER_INFO, ...block, blockexpiry } : MOCK_USER_INFO
      const { ipe } = await bootEngine({ wiki })
      expect(ipe.wiki.isUserBlocked).toBe(false)
      expect(ipe.wiki.getBlockInfo()).toBeNull()
      await ipe.stop()
    }
  )
})
