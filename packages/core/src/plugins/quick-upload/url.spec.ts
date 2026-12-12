// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'
import { parseUploadUrl } from './url'

it('derives the name from the path while preserving the URL query and omitting the fragment', () => {
  expect(parseUploadUrl('https://example.test/%E6%98%9F%E6%B5%B7.png?token=a%2Bb#file')).toEqual({
    url: 'https://example.test/%E6%98%9F%E6%B5%B7.png?token=a%2Bb',
    suggestedName: '星海.png',
  })
  expect(parseUploadUrl('https://example.test/a%2Fb.png')?.suggestedName).toBe('')
})

it.each([
  '/picture.png',
  'file:///picture.png',
  'javascript:alert(1)',
  'https://user:passwd@example.test/photo.png',
])('rejects invalid or credentialed URL %s', (url) => {
  expect(parseUploadUrl(url)).toBeUndefined()
})

it.each([
  { enabled: false, rights: ['upload', 'upload_by_url'], shown: false },
  { enabled: true, rights: ['upload'], shown: false },
  { enabled: true, rights: ['upload', 'upload_by_url'], shown: true },
])('gates and submits a URL from the existing queue ($enabled, $shown)', async (scenario) => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    ipe.preferences.setDefaults('quickUpload', { allowUrlUploads: scenario.enabled })

    const target = await ipe.quickUpload.getTarget()
    await ipe.quickUpload.getLicenses()
    const targetGet = target.client.get.bind(target.client)
    const get = vi.spyOn(target.client, 'get').mockImplementation(((params: { meta?: string }) => {
      if (params.meta === 'userinfo') {
        return Promise.resolve({ data: { query: { userinfo: { rights: scenario.rights } } } })
      }
      return targetGet(params)
    }) as typeof target.client.get)
    const view = await ipe.quickUploadUI.open()
    if (!view) throw new Error('Quick Upload did not open')
    const remote = () => view.root.querySelector<HTMLFormElement>('.ipe-quick-upload__remote form')
    if (!scenario.shown) {
      expect(remote()).toBeNull()
      expect(get.mock.calls.some(([params]) => params.meta === 'userinfo')).toBe(scenario.enabled)
      return
    }

    await vi.waitFor(() => expect(remote()).not.toBeNull())
    const reqs = vi.spyOn(ipe.quickUpload, 'upload').mockImplementation(async (request) => {
      if (request.filekey === 'remote-stash') throw new Error('Stash expired')
      return {
        result: 'Warning',
        filename: '.hidden.png',
        warnings: { exists: true },
        filekey: 'remote-stash',
      }
    })
    const input = remote()!.querySelector<HTMLInputElement>('input[type=url]')!
    const name = remote()!.querySelector<HTMLInputElement>('input[type=text]')!
    const change = (field: HTMLInputElement, value: string) => {
      field.value = value
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const submit = () =>
      remote()!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))

    change(input, 'https://example.test/.png')
    await vi.waitFor(() => expect(name.placeholder).toBe('.png'))
    submit()
    await vi.waitFor(() => expect(remote()!.querySelector('.ipe-alert')).not.toBeNull())
    expect(view.queueItems()).toHaveLength(0)

    change(input, 'https://example.test/.hidden.png?download=1')
    await vi.waitFor(() => expect(name.placeholder).toBe('.hidden.png'))
    change(name, '.png')
    await vi.waitFor(() => expect(remote()!.querySelector('.ipe-alert')).toBeNull())
    submit()
    await vi.waitFor(() => expect(remote()!.querySelector('.ipe-alert')).not.toBeNull())
    expect(view.queueItems()).toHaveLength(0)

    change(name, '')
    await vi.waitFor(() => expect(remote()!.querySelector('.ipe-alert')).toBeNull())
    submit()
    expect(view.items()).toHaveLength(0)
    await vi.waitFor(() => expect(view.queueItems()).toHaveLength(1))
    const item = view.queueItems()[0]
    expect(item).not.toHaveProperty('file')
    if (!('url' in item)) throw new Error('URL entry was not queued')
    expect(item.state().filename).toBe('.hidden.png')
    expect(reqs).not.toHaveBeenCalled()

    const local = new File(['test contents'], 'Local.png', { type: 'image/png' })
    view.addFiles([local])
    await vi.waitFor(() => expect(view.items()).toHaveLength(1))
    const localItem = view.items()[0]
    expect(localItem.file).toBe(local)
    expect(view.queueItems()).toEqual([item, localItem])
    view.root.querySelector<HTMLButtonElement>('.ipe-quick-upload__toolbar button')!.click()
    await vi.waitFor(() => expect(view.editableSelection()).toEqual([item, localItem]))

    localItem.update({ status: 'pending' })
    expect(view.editableSelection()).toEqual([item])
    view.root.querySelector<HTMLInputElement>('input[aria-label="Local.png"]')!.click()

    view.modal
      .get$window()
      .querySelector<HTMLButtonElement>('.ipe-is-primary.ipe-quick-upload__action')!
      .click()
    await vi.waitFor(() => expect(item.state().status).toBe('warning'))
    expect(reqs.mock.calls[0][0]).toMatchObject({
      url: 'https://example.test/.hidden.png?download=1',
      filename: '.hidden.png',
      ignoreWarnings: false,
    })
    expect(reqs.mock.calls[0][0]).not.toHaveProperty('file')

    const confirm = () =>
      view.root.querySelector<HTMLButtonElement>(
        '.ipe-quick-upload__warning-actions .ipe-is-danger'
      )
    await vi.waitFor(() => expect(confirm()).not.toBeNull())
    confirm()!.click()
    await vi.waitFor(() => expect(reqs).toHaveBeenCalledTimes(3))
    expect(reqs.mock.calls[1][0]).toMatchObject({ filekey: 'remote-stash', ignoreWarnings: true })
    expect(reqs.mock.calls[1][0]).not.toHaveProperty('url')
    expect(reqs.mock.calls[2][0]).toMatchObject({ url: item.url, ignoreWarnings: false })
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
