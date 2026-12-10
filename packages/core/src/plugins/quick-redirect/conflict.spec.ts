// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

let ipe: ReturnType<typeof createBrowserInPageEdit>
let wiki: ReturnType<typeof setupMockWiki>
let fetch: typeof window.fetch
const source = 'File:Source.png'
const target = 'File:Target.png'

beforeEach(async () => {
  fetch = window.fetch
  wiki = setupMockWiki()
  wiki.write(source, 'Original description')
  ipe = createBrowserInPageEdit({ page: readPageContext() })
  ipe.plugin(OfficialFeatures)
  await ipe.start()
  await ipe.ready
  await ipe.i18n.setLanguage('en')
})

afterEach(async () => {
  vi.restoreAllMocks()
  await ipe.stop()
  window.fetch = fetch
})

function button(root: ParentNode, label: string) {
  return Array.from(root.querySelectorAll('button')).find((el) => el.textContent?.trim() === label)
}

async function submit() {
  const form = ipe.quickRedirectUI.open({ from: source, to: target }).get$window()
  expect(form.querySelector('[name=overwrite]')).toBeNull()
  form.querySelector('form')!.requestSubmit()
  const conflict = await vi.waitFor(() => {
    const dialog = Array.from(document.querySelectorAll('.ipe-quick-redirect-conflict')).at(-1)
    expect(dialog).toBeDefined()
    return dialog!
  })
  expect(wiki.pages.get(source)?.revisions.at(-1)?.content).toBe('Original description')
  return conflict
}

it('offers Quick Edit, but not Quick Delete to a user without the delete right', async () => {
  vi.spyOn(ipe.wiki, 'hasRight').mockReturnValue(false)
  const open = vi.spyOn(ipe.quickEditUI, 'open').mockResolvedValue(undefined)
  const conflict = await submit()
  expect(button(conflict, ipe.$('quickRedirectUI.conflict.quickDelete'))).toBeUndefined()
  button(conflict, ipe.$('quickRedirectUI.conflict.quickEdit'))!.click()
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ title: source }))
})

it('requires separate confirmation before deleting the source and does not create a redirect', async () => {
  const fetchWiki = wiki.fetch
  const pageId = wiki.pages.get(source)!.pageid
  const deletes: URLSearchParams[] = []
  wiki.fetch = async (input, init) => {
    const request = new Request(input, init)
    if (request.method === 'POST') {
      const body = request.clone()
      const params = body.headers.get('content-type')?.includes('multipart/form-data')
        ? new URLSearchParams(
            Array.from((await body.formData()).entries(), ([k, v]) => [k, String(v)])
          )
        : new URLSearchParams(await body.text())
      if (params.get('action') === 'delete') {
        deletes.push(params)
        wiki.delete(source)
        return Response.json({ delete: { title: source, reason: params.get('reason'), logid: 1 } })
      }
    }
    return fetchWiki(request)
  }
  const conflict = await submit()
  expect(ipe.wiki.hasRight('delete')).toBe(true)
  expect(
    button(conflict, ipe.$('quickRedirectUI.conflict.quickDelete')),
    conflict.textContent ?? ''
  ).toBeDefined()
  button(conflict, ipe.$('quickRedirectUI.conflict.quickDelete'))!.click()
  const confirmation = await vi.waitFor(() => {
    const dialog = document.querySelector('.ipe-quick-redirect-delete')
    expect(dialog?.textContent).toContain(
      ipe.$('quickRedirectUI.conflict.confirmFile', { from: source })
    )
    return dialog!
  })
  expect(deletes).toHaveLength(0)
  button(confirmation, ipe.$('quickRedirectUI.conflict.delete'))!.click()
  await vi.waitFor(() => {
    expect(deletes).toHaveLength(1)
    expect(document.body.textContent).toContain(ipe.$('quickRedirectUI.conflict.deleted'))
  })
  expect(deletes[0].get('pageid')).toBe(String(pageId))
  expect(wiki.pages.has(source)).toBe(false)
  expect(wiki.requests.filter((request) => request.action === 'edit')).toHaveLength(1)
})
