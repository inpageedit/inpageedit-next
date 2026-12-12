import { describe, it, expect } from 'vitest'
import type { ApiClient as MediaWikiApi } from '../../services/api.js'
import { createWikiPageModel } from './index.js'

const CURTIMESTAMP = '2026-12-03T10:00:00Z'
const REV_TIMESTAMP = '2026-01-01T00:00:00Z'

function createFakeApi() {
  const calls: { method: string; params: Record<string, any> }[] = []
  const queryResponse = {
    data: {
      curtimestamp: CURTIMESTAMP,
      query: {
        pages: [
          {
            pageid: 1,
            ns: 0,
            title: 'Foo',
            touched: '2020-01-01T00:00:00Z',
            revisions: [{ revid: 10, timestamp: REV_TIMESTAMP, content: 'foo' }],
          },
        ],
      },
    },
  }
  const editResponse = { data: { edit: { result: 'Success', title: 'Foo', pageid: 1 } } }
  const api = {
    get: async (params: Record<string, any>) => {
      calls.push({ method: 'get', params })
      return queryResponse
    },
    post: async (params: Record<string, any>) => {
      calls.push({ method: 'post', params })
      return queryResponse
    },
    postWithEditToken: async (params: Record<string, any>) => {
      calls.push({ method: 'edit', params })
      return editResponse
    },
  }
  return { api: api as unknown as MediaWikiApi, calls }
}

describe('WikiPage 编辑时间戳', () => {
  it('取页时记录服务器时间，编辑时作为 starttimestamp 发送', async () => {
    const { api, calls } = createFakeApi()
    const WikiPage = createWikiPageModel(api)
    const page = await WikiPage.newFromApi({ titles: 'Foo' })

    expect(calls[0].params.curtimestamp).toBeTruthy()
    expect(page.fetchedAt).toBe(CURTIMESTAMP)

    await page.edit({ text: 'bar' })
    const edit = calls.find((c) => c.method === 'edit')!.params
    expect(edit.starttimestamp).toBe(CURTIMESTAMP)
    expect(edit.basetimestamp).toBe(REV_TIMESTAMP)
  })

  it('批量取页同样记录服务器时间', async () => {
    const { api } = createFakeApi()
    const WikiPage = createWikiPageModel(api)
    const [page] = await WikiPage.newBatchFromApi({ titles: ['Foo'] })
    expect(page.fetchedAt).toBe(CURTIMESTAMP)
  })

  it('未取页的空白页面不发送任何时间戳', async () => {
    const { api, calls } = createFakeApi()
    const WikiPage = createWikiPageModel(api)
    await WikiPage.newBlankPage({ title: 'Foo' }).edit({ text: 'bar' })

    const edit = calls.find((c) => c.method === 'edit')!.params
    expect(edit.starttimestamp).toBeUndefined()
    expect(edit.basetimestamp).toBeUndefined()
  })
})

describe('WikiPage defaults', () => {
  it('keeps mutable default page fields local to each instance', () => {
    const { api } = createFakeApi()
    const WikiPage = createWikiPageModel(api)
    const first = WikiPage.newBlankPage({ title: 'First' })
    const second = WikiPage.newBlankPage({ title: 'Second' })
    first.pageInfo.actions.move = true
    first.pageInfo.restrictiontypes.push('edit')
    expect(second.pageInfo.actions.move).toBe(false)
    expect(second.pageInfo.restrictiontypes).toEqual([])
    expect(second.revisions).not.toBe(first.revisions)
  })
})
