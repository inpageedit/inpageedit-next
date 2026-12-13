import { describe, expect, it, vi } from 'vitest'
import { loadRegistryFromSource } from './registry-source'
import { resolveResourceUrl, type MarketRegistry } from './schema'

const official = 'https://registry.ipe.wiki/registry.v2.json'
const mirror = 'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json'
const registry: MarketRegistry = {
  manifest_version: 2,
  name: 'Official',
  base_url: './v2/',
  packages: [],
}

describe('official market registry sources', () => {
  it('does not request the mirror when the official index loads', async () => {
    const load = vi.fn().mockResolvedValue(registry)
    await expect(loadRegistryFromSource(official, true, load)).resolves.toBe(registry)
    expect(load.mock.calls).toEqual([[official]])
  })

  it('keeps relative plugin assets on the mirror when the index falls back', async () => {
    const load = vi.fn().mockRejectedValueOnce(new TypeError('Offline')).mockResolvedValue(registry)
    const result = await loadRegistryFromSource(official, true, load)
    expect(load.mock.calls).toEqual([[official], [mirror]])
    expect(resolveResourceUrl('sample/dist/index.mjs', result.base_url, official)).toBe(
      'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/v2/sample/dist/index.mjs'
    )
  })

  it('does not retry a user-selected registry on the official mirror', async () => {
    const custom = 'https://custom.example/registry.v2.json'
    const failure = new Error('Unavailable')
    const load = vi.fn().mockRejectedValue(failure)
    await expect(loadRegistryFromSource(custom, false, load)).rejects.toBe(failure)
    expect(load.mock.calls).toEqual([[custom]])
  })
})
