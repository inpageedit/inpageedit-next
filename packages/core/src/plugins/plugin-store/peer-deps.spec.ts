import { describe, expect, it } from 'vitest'
import { checkPeers, satisfies, type PeerCandidate } from './peer-deps'

describe('satisfies', () => {
  it.each([
    ['1.2.3', '^1.0.0', true],
    ['2.0.0', '^1.0.0', false],
    ['0.2.5', '^0.2.3', true],
    ['0.3.0', '^0.2.3', false],
    ['0.0.4', '^0.0.3', false],
    ['1.2.9', '~1.2.3', true],
    ['1.3.0', '~1.2.3', false],
    ['1.9.0', '1.x', true],
    ['2.0.0', '1', false],
    ['1.2.0', '>=1.0.0 <2', true],
    ['2.0.0', '>=1.0.0 <2', false],
    ['3.1.0', '1.x || >=3', true],
    ['1.5.0', '1.0.0 - 1.5', true],
    ['1.6.0', '1.0.0 - 1.5', false],
    ['5.0.0', '*', true],
    ['1.0.0', '>= 1.0.0', true],
    ['0.19.1', '^0.19.0', true],
  ])('%s 满足 %s → %s', (version, range, expected) => {
    expect(satisfies(version, range)).toBe(expected)
  })

  it('预发布版本只匹配声明了同一 x.y.z 预发布的范围', () => {
    expect(satisfies('1.0.0-canary.3', '^1.0.0')).toBe(false)
    expect(satisfies('1.0.0-canary.3', '^1.0.0-0')).toBe(true)
    expect(satisfies('1.0.0-canary.3', '>=1.0.0-canary.1')).toBe(true)
    expect(satisfies('1.0.0-canary.0', '>=1.0.0-canary.1')).toBe(false)
    expect(satisfies('1.1.0-beta.1', '^1.0.0-0')).toBe(false)
    expect(satisfies('1.0.0', '^1.0.0-0')).toBe(true)
  })

  it('预发布标识按 semver 规则排序', () => {
    expect(satisfies('1.0.0-alpha.10', '>1.0.0-alpha.9')).toBe(true)
    expect(satisfies('1.0.0-beta', '>1.0.0-alpha')).toBe(true)
    expect(satisfies('1.0.0-alpha', '>1.0.0-alpha.1')).toBe(false)
  })

  it('无效版本或范围不满足', () => {
    expect(satisfies('not-a-version', '^1.0.0')).toBe(false)
    expect(satisfies('1.0.0', 'latest')).toBe(false)
  })
})

describe('checkPeers', () => {
  const host = { '@inpageedit/core': '1.0.0', '@inpageedit/engine': '1.0.0' }

  it('宿主版本满足时可加载，不满足时给出原因', () => {
    const candidates: PeerCandidate[] = [
      { key: 'a', version: '1.0.0', peerDependencies: { '@inpageedit/core': '^1.0.0' } },
      { key: 'b', version: '1.0.0', peerDependencies: { '@inpageedit/core': '^0.19.0' } },
    ]
    const blocked = checkPeers(candidates, host)
    expect(blocked.has('a')).toBe(false)
    expect(blocked.get('b')).toEqual([
      { type: 'version', name: '@inpageedit/core', range: '^0.19.0', found: '1.0.0' },
    ])
  })

  it('依赖的插件未安装时阻止加载', () => {
    const candidates: PeerCandidate[] = [
      { key: 'a', version: '1.0.0', peerDependencies: { 'ipe-plugin-b': '^1.0.0' } },
    ]
    const blocked = checkPeers(candidates, host, ['ipe-plugin-b'])
    expect(blocked.get('a')).toEqual([{ type: 'missing', name: 'ipe-plugin-b', range: '^1.0.0' }])
  })

  it('依赖的插件版本不符时阻止加载', () => {
    const candidates: PeerCandidate[] = [
      { key: 'a', version: '1.0.0', peerDependencies: { 'ipe-plugin-b': '^2.0.0' } },
      { key: 'b', packageName: 'ipe-plugin-b', version: '1.4.0' },
    ]
    const blocked = checkPeers(candidates, host)
    expect(blocked.get('a')).toEqual([
      { type: 'version', name: 'ipe-plugin-b', range: '^2.0.0', found: '1.4.0' },
    ])
    expect(blocked.has('b')).toBe(false)
  })

  it('被依赖的插件被阻止时，依赖它的插件也被阻止', () => {
    const candidates: PeerCandidate[] = [
      { key: 'a', version: '1.0.0', peerDependencies: { 'ipe-plugin-b': '^1.0.0' } },
      {
        key: 'b',
        packageName: 'ipe-plugin-b',
        version: '1.0.0',
        peerDependencies: { '@inpageedit/core': '^0.19.0' },
      },
    ]
    const blocked = checkPeers(candidates, host)
    expect(blocked.get('b')?.[0].type).toBe('version')
    expect(blocked.get('a')).toEqual([{ type: 'missing', name: 'ipe-plugin-b', range: '^1.0.0' }])
  })

  it('忽略与插件商店无关的 peer', () => {
    const candidates: PeerCandidate[] = [
      {
        key: 'a',
        version: '1.0.0',
        peerDependencies: { '@cordisjs/core': '^3.18.1', vue: 'nope' },
      },
    ]
    expect(checkPeers(candidates, host).size).toBe(0)
  })

  it('无法解析的宿主范围视为不满足', () => {
    const candidates: PeerCandidate[] = [
      { key: 'a', version: '1.0.0', peerDependencies: { '@inpageedit/engine': 'latest' } },
    ]
    expect(checkPeers(candidates, host).get('a')).toEqual([
      { type: 'invalid', name: '@inpageedit/engine', range: 'latest' },
    ])
  })
})
