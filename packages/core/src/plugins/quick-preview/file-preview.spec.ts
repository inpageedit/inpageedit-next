// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it.each([
  new Response(null, { status: 404, headers: { 'content-type': 'text/html' } }),
  new Response(null, { status: 200 }),
])('retries a HEAD lookup with no usable MIME and reuses success', async (failed) => {
  const original = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const fetch = vi
      .spyOn(window, 'fetch')
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(new Response(null, { headers: { 'content-type': 'image/png' } }))
    const url = 'https://example.test/file'
    expect(await ipe.quickPreviewUI.getPreviewType(url)).toBe('unknown')
    expect(
      await Promise.all([
        ipe.quickPreviewUI.getPreviewType(url),
        ipe.quickPreviewUI.getPreviewType(url),
      ])
    ).toEqual(['image', 'image'])
    expect(await ipe.quickPreviewUI.getPreviewType(url)).toBe('image')
    expect(fetch.mock.calls.filter(([input]) => input === url)).toEqual([
      [url, { method: 'HEAD' }],
      [url, { method: 'HEAD' }],
    ])
  } finally {
    await ipe.stop()
    vi.restoreAllMocks()
    window.fetch = original
  }
})
