import { describe, expect, it } from 'vitest'
import type { Context } from '@cordisjs/core'
import type { InPageEdit } from '../InPageEdit.js'
import { lazy } from '../services/loader/index.js'
import { bootEngine } from './utils/boot.js'

/** A plugin that counts how many times it runs and whether it is alive */
function probe() {
  const state = { runs: 0, alive: false }
  const plugin = (ctx: Context) => {
    state.runs++
    state.alive = true
    ctx.effect(() => () => void (state.alive = false))
  }
  return { state, plugin }
}

const tick = () => new Promise((r) => setTimeout(r))

describe('插件加载器', () => {
  it('优先级：锁定 > 用户设置 > 站点默认 > 开启', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    ipe.loader.add({ id: 'demo', plugin })
    expect(state.alive).toBe(true)

    const site = ipe.plugin({
      name: 'site',
      apply: (ctx: Context) =>
        (ctx as InPageEdit).preferences.setDefaults('loader', { demo: false }),
    })
    expect(ipe.loader.isEnabled('demo')).toBe(false)
    expect(state.alive).toBe(false)

    await ipe.loader.setEnabled('demo', true)
    expect(state.alive).toBe(true)

    const module = ipe.plugin({
      name: 'common-js',
      apply: (ctx: Context) => (ctx as InPageEdit).preferences.lock('loader', { demo: false }),
    })
    expect(state.alive).toBe(false)
    expect(ipe.loader.getLock('demo')?.source).toBe('common-js')

    module.dispose()
    expect(state.alive).toBe(true)

    // Without the site default, "on" is the default again and nothing is stored
    site.dispose()
    await ipe.loader.setEnabled('demo', true)
    expect(ipe.preferences.exportStored()).toEqual({})
  })

  it('必需的条目不能关闭', async () => {
    const { ipe } = await bootEngine()
    ipe.loader.add({ id: 'core', required: true, plugin: () => {} })
    await ipe.preferences.set('loader', 'core', false)
    expect(ipe.loader.isEnabled('core')).toBe(true)
    await expect(ipe.loader.setEnabled('core', true)).resolves.toBeUndefined()
    await expect(ipe.loader.setEnabled('core', false)).rejects.toThrow()
  })

  it('条目随调用方移除，插件一并卸载', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    const owner = ipe.plugin({
      name: 'owner',
      apply: (ctx: Context) => void (ctx as InPageEdit).loader.add({ id: 'demo', plugin }),
    })
    expect(state.alive).toBe(true)
    owner.dispose()
    expect(state.alive).toBe(false)
    expect(ipe.loader.get('demo')).toBeUndefined()
  })

  it('异步获取的插件：加载中 → 正常；失败时为出错；关闭后迟到的结果被丢弃', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    let release!: () => void
    ipe.loader.add({
      id: 'remote',
      load: () => new Promise((resolve) => (release = () => resolve(plugin))),
    })
    expect(ipe.loader.state('remote')?.status).toBe('loading')
    await ipe.loader.setEnabled('remote', false)
    release()
    await tick()
    expect(state.alive).toBe(false)
    expect(ipe.loader.state('remote')?.status).toBe('disabled')

    await ipe.loader.setEnabled('remote', true)
    release()
    await tick()
    expect(state.alive).toBe(true)
    expect(ipe.loader.state('remote')?.status).toBe('active')

    ipe.loader.add({ id: 'broken', load: () => Promise.reject(new Error('404')) })
    await tick()
    expect(ipe.loader.state('broken')?.status).toBe('error')
  })

  it('插件包重复加载时只执行一次，卸载插件包后仍在；关闭的条目可由插件包加载', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    const feature = { name: 'demo', apply: plugin }
    await ipe.preferences.set('loader', 'demo', false)
    ipe.loader.add({ id: 'demo', plugin: feature })
    expect(state.alive).toBe(false)

    const pack = ipe.plugin({
      name: 'PluginPackDemo',
      apply: (ctx: Context) => ctx.plugin(feature),
    })
    expect(state.alive).toBe(true)
    expect(ipe.loader.loadedBy('demo')).toEqual(['PluginPackDemo'])

    await ipe.loader.setEnabled('demo', true)
    expect(state.runs).toBe(1)
    expect(ipe.loader.loadedBy('demo')).toEqual(['PluginPackDemo'])

    pack.dispose()
    expect(state.alive).toBe(true)
    expect(ipe.loader.loadedBy('demo')).toEqual([])
  })

  it('lazy 插件在安装时才加载模块', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    let imports = 0
    await ipe.preferences.set('loader', 'demo', false)
    ipe.loader.add({
      id: 'demo',
      plugin: lazy(async () => {
        imports++
        return { default: plugin }
      }),
    })
    await tick()
    expect(imports).toBe(0)
    await ipe.loader.setEnabled('demo', true)
    await tick()
    expect(imports).toBe(1)
    expect(state.alive).toBe(true)
  })

  it('waits for nested Cordis dependencies and async initialization', async () => {
    const { ipe } = await bootEngine()
    ipe.provide('loaderProbe')
    let complete!: () => void
    const dependency = {
      inject: ['loaderProbe'],
      async apply() {
        await new Promise<void>((resolve) => {
          complete = resolve
        })
      },
    }
    ipe.loader.add({
      id: 'feature',
      plugin: lazy(async () => dependency),
    })
    await tick()
    expect(ipe.loader.state('feature')?.status).toBe('loading')
    ipe.set('loaderProbe', true)
    await tick()
    expect(ipe.loader.state('feature')?.status).toBe('loading')
    complete()
    await tick()
    expect(ipe.loader.state('feature')?.status).toBe('active')
    await ipe.stop()
  })

  it('stays active without an optional toolbox integration', async () => {
    const { ipe } = await bootEngine()
    ipe.provide('toolboxProbe')
    let installed = false
    ipe.loader.add({
      id: 'editor',
      plugin: lazy(async () => ({
        apply(ctx) {
          ctx.inject(['toolboxProbe'], () => {
            installed = true
          })
        },
      })),
    })
    await tick()
    expect(ipe.loader.state('editor')?.status).toBe('active')
    expect(installed).toBe(false)
    ipe.set('toolboxProbe', true)
    await tick()
    expect(ipe.loader.state('editor')?.status).toBe('active')
    expect(installed).toBe(true)
    await ipe.stop()
  })

  it('handles rejected Cordis startup, sync loaders and invalid resolved plugins', async () => {
    const { ipe } = await bootEngine()
    const failure = new Error('expected test failure')
    let shouldFail = true
    ipe.loader.add({
      id: 'startup',
      plugin: async () => {
        if (shouldFail) throw failure
      },
    })
    ipe.loader.add({
      id: 'sync',
      required: true,
      load: () => {
        if (shouldFail) throw failure
        return Promise.resolve(() => {})
      },
    })
    ipe.loader.add({
      id: 'invalid',
      load: async () => ({}) as never,
    })
    expect(ipe.loader.state('sync')).toEqual({ status: 'error', error: failure })
    await tick()
    expect(ipe.loader.state('startup')).toEqual({ status: 'error', error: failure })
    expect(ipe.loader.state('invalid')?.status).toBe('error')

    shouldFail = false
    await ipe.loader.setEnabled('startup', true)
    await ipe.loader.setEnabled('sync', true)
    await tick()
    expect(ipe.loader.state('startup')?.status).toBe('active')
    expect(ipe.loader.state('sync')?.status).toBe('active')
    await ipe.stop()
  })

  it('rejects missing or ambiguous plugin sources without registering them', async () => {
    const { ipe } = await bootEngine()
    expect(() => ipe.loader.add({ id: 'missing' } as never)).toThrow('exactly one')
    expect(() =>
      ipe.loader.add({
        id: 'both',
        plugin: () => {},
        load: async () => () => {},
      } as never)
    ).toThrow('exactly one')
    expect(ipe.loader.list()).toEqual([])
    await ipe.stop()
  })
})
