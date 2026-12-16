// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

it('can reparse an unchanged draft after a referenced file becomes available', async () => {
  const fetch = window.fetch
  const wiki = setupMockWiki()
  const originalFetch = wiki.fetch
  const input = '[[File:Newly uploaded.png]]'
  const requests: string[] = []
  let uploaded = false
  // Model the wiki returning different preview HTML for the same source after an upload.
  wiki.fetch = async (url, init) => {
    const response = await originalFetch(url, init)
    const data = await response.clone().json()
    if (typeof data?.parse?.text !== 'string') return response
    requests.push(data.parse.text)
    data.parse.text = uploaded
      ? '<img src="/files/Newly_uploaded.png" alt="Newly uploaded">'
      : '<a class="new" href="/wiki/File:Newly_uploaded.png">File missing</a>'
    return Response.json(data)
  }

  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')
    view.setText(input)
    const modal = view.modal.get$window()
    const preview = () =>
      modal.querySelector<HTMLButtonElement>('.ipe-quick-preview__quick-edit-button')!.click()
    const output = () => view.root.querySelector('.ipe-quick-preview__tab .mw-parser-output')

    expect(ipe.quickPreviewUI.prefs.get('reparseOnOpen')).toBe(false)
    preview()
    await vi.waitFor(() =>
      expect(output()?.querySelector('a.new')?.textContent).toBe('File missing')
    )
    expect(requests).toHaveLength(1)

    uploaded = true
    view.activateTab('edit')
    preview()
    expect(requests).toHaveLength(1)
    expect(output()?.querySelector('a.new')?.textContent).toBe('File missing')

    await ipe.quickPreviewUI.prefs.set('reparseOnOpen', true)
    view.activateTab('edit')
    preview()
    await vi.waitFor(() => {
      expect(output()?.querySelector('img')?.getAttribute('src')).toBe('/files/Newly_uploaded.png')
      expect(requests).toHaveLength(2)
    })
    await ipe.quickPreviewUI.prefs.set('reparseOnOpen', false)
    uploaded = false
    preview()
    await vi.waitFor(() => {
      expect(output()?.querySelector('a.new')?.textContent).toBe('File missing')
      expect(requests).toHaveLength(3)
    })
    expect(new Set(requests).size).toBe(1)
    expect(view.getText()).toBe(input)
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
