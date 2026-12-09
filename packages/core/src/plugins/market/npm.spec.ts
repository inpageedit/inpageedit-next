import { describe, expect, it } from 'vitest'
import { maxSatisfying, npmFileUrl, parseNpmSpec, resolveNpmPlugin } from './npm'

describe('parseNpmSpec', () => {
  it('拆出包名和版本范围，支持 scope', () => {
    expect(parseNpmSpec('ipe-plugin-a')).toEqual({ name: 'ipe-plugin-a', range: undefined })
    expect(parseNpmSpec('ipe-plugin-a@^1.2')).toEqual({ name: 'ipe-plugin-a', range: '^1.2' })
    expect(parseNpmSpec(' @inpageedit/plugin-x@1.0.0 ')).toEqual({
      name: '@inpageedit/plugin-x',
      range: '1.0.0',
    })
  })
  it('非法包名报错', () => {
    expect(() => parseNpmSpec('Bad Name')).toThrow(/Invalid package name/)
  })
})

describe('maxSatisfying', () => {
  it('取范围内最高版本，预发布版遵循 npm 语义', () => {
    const versions = ['1.0.0', '1.2.0', '1.10.0', '2.0.0', '2.1.0-beta.0']
    expect(maxSatisfying(versions, '^1.0.0')).toBe('1.10.0')
    expect(maxSatisfying(versions, '^2.0.0')).toBe('2.0.0')
    expect(maxSatisfying(versions, '^3.0.0')).toBeUndefined()
  })
})

describe('npmFileUrl', () => {
  it('填充模板并去掉路径开头的 ./', () => {
    expect(
      npmFileUrl('https://cdn/npm/{name}@{version}/{path}', '@a/b', '1.0.0', './dist/x.js')
    ).toBe('https://cdn/npm/@a/b@1.0.0/dist/x.js')
  })
})

describe('resolveNpmPlugin', () => {
  const fakeFetch = (packument: object, pkgs: Record<string, object | null>) =>
    (async (url: string) => {
      const path = String(url)
      if (path.startsWith('https://reg/')) {
        return new Response(JSON.stringify(packument), { status: 200 })
      }
      const version = path.match(/@([^/]+)\/package\.json$/)![1]
      const pkg = pkgs[version]
      return pkg ? new Response(JSON.stringify(pkg)) : new Response('', { status: 404 })
    }) as typeof fetch
  const base = {
    name: 'ipe-plugin-a',
    registry: 'https://reg',
    cdn: 'https://cdn/{name}@{version}/{path}',
  }
  const packument = {
    'dist-tags': { latest: '2.0.0' },
    versions: { '1.0.0': {}, '1.1.0': {}, '1.2.0': { deprecated: 'broken' }, '2.0.0': {} },
  }
  const ipe = (v: string) => ({
    version: v,
    $ipe: { entry: 'dist/index.js' },
    peerDependencies: { '@inpageedit/core': '^1' },
  })

  it('跟随范围时跳过 deprecated 版本，并报告范围外的新版本', async () => {
    const info = await resolveNpmPlugin({
      ...base,
      range: '^1.0.0',
      fetch: fakeFetch(packument, { '1.1.0': ipe('1.1.0') }),
    })
    expect(info.version).toBe('1.1.0')
    expect(info.upgrade).toBe('2.0.0')
    expect(info.manifest).toEqual({ entry: 'dist/index.js', styles: [] })
  })

  it('不给范围时用 latest，且没有升级提示', async () => {
    const info = await resolveNpmPlugin({
      ...base,
      fetch: fakeFetch(packument, { '2.0.0': ipe('2.0.0') }),
    })
    expect(info.version).toBe('2.0.0')
    expect(info.upgrade).toBeUndefined()
  })

  it('没有 $ipe 字段的包不是插件', async () => {
    await expect(
      resolveNpmPlugin({ ...base, fetch: fakeFetch(packument, { '2.0.0': { version: '2.0.0' } }) })
    ).rejects.toMatchObject({ code: 'not-a-plugin' })
  })

  it('scoped 包名编码斜杠', async () => {
    let requested = ''
    const f = (async (url: string) => {
      requested ||= String(url)
      return new Response('', { status: 404 })
    }) as typeof fetch
    await expect(
      resolveNpmPlugin({ ...base, name: '@inpageedit/plugin-x', fetch: f })
    ).rejects.toMatchObject({
      code: 'not-found',
    })
    expect(requested).toBe('https://reg/@inpageedit%2fplugin-x')
  })
})
