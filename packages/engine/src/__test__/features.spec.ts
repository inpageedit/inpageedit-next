import { describe, expect, it } from 'vitest'
import type { Context } from '@cordisjs/core'
import type { InPageEdit } from '../InPageEdit.js'
import { defineFeature, lazy } from '../services/features/index.js'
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

describe('内置功能开关', () => {
  it('优先级：锁定 > 用户设置 > 站点默认 > 开启', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    ipe.features.register(defineFeature({ name: 'demo', title: 'demo', plugins: [plugin] }))
    expect(state.alive).toBe(true)

    const site = ipe.plugin({
      name: 'site',
      apply: (ctx: Context) =>
        (ctx as InPageEdit).preferences.setDefaults('features', { demo: false }),
    })
    expect(ipe.features.isEnabled('demo')).toBe(false)
    expect(state.alive).toBe(false)

    await ipe.features.setEnabled('demo', true)
    expect(state.alive).toBe(true)

    const module = ipe.plugin({
      name: 'common-js',
      apply: (ctx: Context) => (ctx as InPageEdit).preferences.lock('features', { demo: false }),
    })
    expect(state.alive).toBe(false)
    expect(ipe.features.getLock('demo')?.source).toBe('common-js')

    module.dispose()
    expect(state.alive).toBe(true)

    // Back to the site default: the user's "on" equals nothing once the site default is gone
    site.dispose()
    await ipe.features.setEnabled('demo', true)
    expect(ipe.preferences.exportStored()).toEqual({})
  })

  it('必需的功能不能关闭', async () => {
    const { ipe } = await bootEngine()
    ipe.features.register(
      defineFeature({ name: 'core', title: 'core', required: true, plugins: [] })
    )
    await ipe.preferences.set('features', 'core', false)
    expect(ipe.features.isEnabled('core')).toBe(true)
    await expect(ipe.features.setEnabled('core', false)).rejects.toThrow()
  })

  it('插件包重复加载功能时只执行一次，卸载插件包后功能仍在', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    const feature = defineFeature({ name: 'demo', title: 'demo', plugins: [plugin] })
    ipe.features.register(feature)

    const pack = ipe.plugin({
      name: 'PluginPackDemo',
      apply: (ctx: Context) => ctx.plugin(feature),
    })
    await Promise.resolve()
    expect(state.runs).toBe(1)
    expect(ipe.features.loadedBy('demo')).toEqual(['PluginPackDemo'])

    pack.dispose()
    expect(state.alive).toBe(true)
    expect(ipe.features.loadedBy('demo')).toEqual([])
  })

  it('关闭的功能可以由插件包加载', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    const feature = defineFeature({ name: 'demo', title: 'demo', plugins: [plugin] })
    await ipe.preferences.set('features', 'demo', false)
    ipe.features.register(feature)
    expect(state.alive).toBe(false)

    ipe.plugin({ name: 'PluginPackDemo', apply: (ctx: Context) => ctx.plugin(feature) })
    expect(state.alive).toBe(true)
    expect(ipe.features.isEnabled('demo')).toBe(false)
    expect(ipe.features.loadedBy('demo')).toEqual(['PluginPackDemo'])
  })

  it('lazy 插件在安装时才加载模块，卸载后不再安装', async () => {
    const { ipe } = await bootEngine()
    const { state, plugin } = probe()
    let imports = 0
    const load = lazy(async () => {
      imports++
      return { default: plugin }
    })
    ipe.features.register(defineFeature({ name: 'demo', title: 'demo', plugins: [load] }))
    await new Promise((r) => setTimeout(r))
    expect(imports).toBe(1)
    expect(state.alive).toBe(true)

    await ipe.features.setEnabled('demo', false)
    expect(state.alive).toBe(false)
  })
})
