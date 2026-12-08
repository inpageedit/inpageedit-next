import { describe, expect, it } from 'vitest'
import type { Context } from '@cordisjs/core'
import type { InPageEdit } from '../InPageEdit.js'
import { bootEngine } from './utils/boot.js'

describe('preset 选择', () => {
  it('优先级：use() 锁定 > 用户设置 > 站点默认 > standard', async () => {
    const { ipe } = await bootEngine()
    for (const name of ['standard', 'site', 'user', 'code']) {
      ipe.preset.register({ name, title: name, plugins: [] })
    }
    expect(ipe.preset.active).toBe('standard')

    ipe.preferences.setDefaults('preset', { name: 'site' })
    expect(ipe.preset.active).toBe('site')

    await ipe.preferences.set('preset', 'name', 'user')
    expect(ipe.preset.active).toBe('user')

    const module = ipe.plugin({
      name: 'common-js',
      apply: (ctx: Context) => (ctx as InPageEdit).preset.use('code'),
    })
    expect(ipe.preset.active).toBe('code')

    module.dispose()
    expect(ipe.preset.active).toBe('user')
  })

  it('存储的 preset 晚于其他 preset 注册时，注册后立即生效', async () => {
    const { ipe } = await bootEngine()
    await ipe.preferences.set('preset', 'name', 'minimal')
    ipe.preset.register({ name: 'standard', title: 'standard', plugins: [] })
    ipe.preset.register({ name: 'minimal', title: 'minimal', plugins: [] })
    expect(ipe.preset.active).toBe('minimal')
  })

  it('注销生效中的 preset 时卸载它的插件', async () => {
    const { ipe } = await bootEngine()
    let alive = false
    const plugin = (ctx: Context) => {
      alive = true
      ctx.effect(() => () => void (alive = false))
    }
    const unregister = ipe.preset.register({
      name: 'standard',
      title: 'standard',
      plugins: [plugin],
    })
    expect(ipe.preset.active).toBe('standard')
    expect(alive).toBe(true)

    unregister()
    expect(ipe.preset.active).toBeUndefined()
    expect(alive).toBe(false)
  })
})
