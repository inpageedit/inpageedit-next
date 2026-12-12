import { describe, expect, it } from 'vitest'
import { Context } from '@cordisjs/core'
import { LoggerLevel } from '@inpageedit/logger'
import { BUILTIN_SERVICES, InPageEdit } from '../InPageEdit.js'
import { MemoryStorageDriver } from '../services/storage/memory.js'
import { bootEngine } from './utils/boot.js'
import { MockWiki } from './utils/mockWiki.js'

describe('引擎生命周期', () => {
  it('内置服务启动失败时，ready 以该错误 reject', async () => {
    const client = new MockWiki().createClient()
    const failure = new Error('network down')
    client.get = () => Promise.reject(failure)
    const ipe = new InPageEdit({
      api: { client },
      storage: { driver: new MemoryStorageDriver() },
      logLevel: LoggerLevel.silent,
    })
    ipe.on('internal/error', () => {})
    await ipe.start()
    await expect(ipe.ready).rejects.toBe(failure)
  })

  it('初始化期间停止会拒绝 ready，晚到的请求不会填充缓存', async () => {
    const wiki = new MockWiki()
    const fetch = wiki.fetch
    let unblock!: () => void
    const release = new Promise<void>((resolve) => { unblock = resolve })
    let requested!: () => void
    const requestStarted = new Promise<void>((resolve) => { requested = resolve })
    wiki.fetch = async (...args) => {
      requested()
      await release
      return fetch(...args)
    }
    const client = wiki.createClient()
    const driver = new MemoryStorageDriver()
    const ipe = new InPageEdit({ api: { client }, storage: { driver }, logLevel: LoggerLevel.silent })
    ipe.on('internal/error', () => {})
    const start = ipe.start()
    await requestStarted
    await ipe.stop()
    await expect(ipe.ready).rejects.toThrow('stopped before it was ready')
    unblock()
    await start
    const store = driver.open('InPageEdit', 'example.com/w|wiki-metadata')
    expect(await store.get('userinfo')).toBeUndefined()
    expect(await store.get('siteinfo')).toBeUndefined()
  })

  it('停止后的同一实例不会假装重新启动成功', async () => {
    const { ipe } = await bootEngine()
    await ipe.stop()
    await expect(ipe.start()).rejects.toThrow('cannot restart a stopped instance')
  })

  it('ready 之后，所有内置服务都带 builtin 标记（包括声明了 inject 的服务）', async () => {
    const { ipe } = await bootEngine()
    for (const name of BUILTIN_SERVICES) {
      expect(ipe[Context.internal][name], name).toMatchObject({ type: 'service', builtin: true })
    }
  })

  it('插件可以用 ctx.Schema 声明偏好，不必自带 Schemastery', async () => {
    const { ipe } = await bootEngine()
    let value: number | undefined
    ipe.plugin((ctx: InPageEdit) => {
      const prefs = ctx.preferences.define('schemaDemo', {
        schema: ctx.Schema.object({ count: ctx.Schema.number().default(3) }),
      })
      value = prefs.get('count')
      // @ts-expect-error undeclared keys are rejected by the handle's types
      prefs.get('missing')
    })
    expect(value).toBe(3)
  })
})
