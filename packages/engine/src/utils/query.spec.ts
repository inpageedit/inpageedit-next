import { describe, expect, it, vi } from 'vitest'
import { MediaWikiApiError } from 'wiki-saikou/core'
import { withThumbFallback } from './query.js'

describe('withThumbFallback', () => {
  it('retries without thumbnail parameters when a file cannot be scaled', async () => {
    const run = vi.fn(async (thumb: Record<string, unknown>) => {
      if (thumb.iiurlwidth) {
        throw new MediaWikiApiError([{ code: 'urlparamnormal', text: 'x' } as any])
      }
      return 'listed'
    })
    await expect(withThumbFallback({ iiurlwidth: 320 }, run)).resolves.toBe('listed')
    expect(run).toHaveBeenLastCalledWith({})
  })

  it('rethrows other errors', async () => {
    const error = new MediaWikiApiError([{ code: 'readapidenied', text: 'x' } as any])
    const run = vi.fn(async () => {
      throw error
    })
    await expect(withThumbFallback({ iiurlwidth: 320 }, run)).rejects.toBe(error)
    expect(run).toHaveBeenCalledTimes(1)
  })
})
