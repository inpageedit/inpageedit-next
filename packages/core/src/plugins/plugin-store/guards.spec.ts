import { describe, expect, it } from 'vitest'
import { findPackageOwner, httpUrl, trustedHomepage } from './guards'
import type { PluginStorePackage, PluginStoreRegistry } from './schema'

const registry = (homepage?: string) =>
  ({ homepage, packages: [] }) as unknown as PluginStoreRegistry

describe('httpUrl', () => {
  it('只放行 http(s) 绝对地址', () => {
    expect(httpUrl('https://example.com/a')).toBe('https://example.com/a')
    expect(httpUrl('http://example.com')).toBe('http://example.com')
    expect(httpUrl('javascript:alert(1)')).toBeUndefined()
    expect(httpUrl('data:text/html,<b>x</b>')).toBeUndefined()
    expect(httpUrl('/relative')).toBeUndefined()
    expect(httpUrl(undefined)).toBeUndefined()
  })
})

describe('trustedHomepage', () => {
  it('主页与市场同源时可信', () => {
    expect(
      trustedHomepage(registry('https://ipe.wiki/plugins/'), 'https://ipe.wiki/registry.v2.json')
    ).toBe('https://ipe.wiki/plugins/')
  })

  it('主页与市场不同源时不可信', () => {
    expect(
      trustedHomepage(registry('https://ipe.wiki/'), 'https://fork.example/registry.v2.json')
    ).toBeUndefined()
  })

  it('data: 市场的 javascript: 主页不可信（两者 origin 都是 "null"）', () => {
    expect(
      trustedHomepage(registry('javascript:alert(1)'), 'data:application/json,{}')
    ).toBeUndefined()
  })

  it('没有主页时返回空', () => {
    expect(trustedHomepage(registry(), 'https://ipe.wiki/registry.v2.json')).toBeUndefined()
    expect(trustedHomepage(undefined, 'https://ipe.wiki/registry.v2.json')).toBeUndefined()
  })
})

describe('findPackageOwner', () => {
  const npmPkg = (id: string, name: string) =>
    ({ id, source: { type: 'npm', package: name } }) as unknown as PluginStorePackage
  const installed = [
    { registry: 'https://a.example/registry.json', id: 'foo', pkg: npmPkg('foo', 'ipe-foo') },
    { registry: 'npm:', id: 'ipe-bar', pkg: npmPkg('ipe-bar', 'ipe-bar') },
  ]

  it('同一个 npm 包已从其他来源安装时返回该来源', () => {
    expect(findPackageOwner(installed, 'npm:', 'ipe-foo', 'ipe-foo')).toBe(
      'https://a.example/registry.json'
    )
  })

  it('重新安装自身不算冲突', () => {
    expect(findPackageOwner(installed, 'npm:', 'ipe-bar', 'ipe-bar')).toBeUndefined()
  })

  it('没有包名或包名未安装时不冲突', () => {
    expect(findPackageOwner(installed, 'npm:', 'x', undefined)).toBeUndefined()
    expect(findPackageOwner(installed, 'npm:', 'ipe-baz', 'ipe-baz')).toBeUndefined()
  })

  it('优先读 package_name 字段', () => {
    const pkg = {
      id: 'self-hosted',
      package_name: 'ipe-qux',
      source: { type: 'files' },
    } as unknown as PluginStorePackage
    expect(
      findPackageOwner([{ registry: 'r', id: 'self-hosted', pkg }], 'npm:', 'ipe-qux', 'ipe-qux')
    ).toBe('r')
  })
})
