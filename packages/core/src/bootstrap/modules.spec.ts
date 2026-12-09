import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InPageEdit } from '@inpageedit/engine'
import { installModuleQueue, type IPEModule } from './modules'

function fakeIpe() {
  const installed: IPEModule[] = []
  const ctx = { plugin: (mod: IPEModule) => installed.push(mod) }
  const ipe = {
    logger: () => ({ error: vi.fn() }),
    ready: Promise.resolve(ctx),
  } as unknown as InPageEdit
  return { ipe, installed }
}

const flush = () => new Promise((resolve) => setTimeout(resolve))

describe('__IPE_MODULES__ 模块队列', () => {
  afterEach(() => {
    delete (window as any).__IPE_MODULES__
  })

  it('启动前放入的模块在启动后安装', async () => {
    const early = () => {}
    window.__IPE_MODULES__ = [early]
    const { ipe, installed } = fakeIpe()
    await installModuleQueue(ipe)
    expect(installed).toEqual([early])
  })

  it('启动后 push 的模块立即排队安装，返回值为累计数量', async () => {
    window.__IPE_MODULES__ = [() => {}]
    const { ipe, installed } = fakeIpe()
    await installModuleQueue(ipe)
    const late = () => {}
    expect(window.__IPE_MODULES__.push(late)).toBe(2)
    await flush()
    expect(installed).toHaveLength(2)
    expect(installed[1]).toBe(late)
  })

  it('启动后赋值数组会安装其中每个模块', async () => {
    const { ipe, installed } = fakeIpe()
    await installModuleQueue(ipe)
    const a = () => {}
    const b = { apply: () => {} }
    window.__IPE_MODULES__ = [a, b]
    await flush()
    expect(installed).toEqual([a, b])
  })

  it('把队列赋值给自身不会安装任何东西', async () => {
    const { ipe, installed } = fakeIpe()
    await installModuleQueue(ipe)
    window.__IPE_MODULES__ = window.__IPE_MODULES__ || []
    await flush()
    expect(installed).toEqual([])
  })

  it('匿名模块按序号命名，已有名字的保持不变', async () => {
    const named = { name: 'mine', apply: () => {} }
    window.__IPE_MODULES__ = [() => {}, { apply: () => {} }, named]
    const { ipe, installed } = fakeIpe()
    await installModuleQueue(ipe)
    expect(installed.map((m) => (m as { name?: string }).name)).toEqual([
      '__IPE_MODULES__#1',
      '__IPE_MODULES__#2',
      'mine',
    ])
  })
})
