// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

let ipe: ReturnType<typeof createBrowserInPageEdit>
let wiki: ReturnType<typeof setupMockWiki>
let fetch: typeof window.fetch
const source = 'File:Source.png'
const target = 'File:Target.png'
const article = 'Existing page'
const summary = 'Custom redirect summary'
const $ = (key: string, vars?: Record<string, string>) =>
  ipe.$(`quickRedirectUI.conflict.${key}`, vars)

beforeEach(async () => {
  fetch = window.fetch
  wiki = setupMockWiki()
  wiki.write(source, 'Original description')
  wiki.write(article, 'Original description')
  const mockFetch = wiki.fetch
  wiki.fetch = async (input, init) => {
    const request = new Request(input, init)
    const params = new URL(request.url).searchParams
    const response = await mockFetch(request)
    if (params.get('prop') !== 'info' || params.get('titles') !== source) return response
    const data = await response.json()
    data.query.pages[0].ns = 6
    return Response.json(data)
  }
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

async function submit(from = source) {
  // Legacy JS callers can still pass overwrite, but the form must ignore it.
  const options = { from, to: target, reason: summary, overwrite: true }
  const form = ipe.quickRedirectUI.open(options).get$window()
  expect(form.querySelector('[name=overwrite]')).toBeNull()
  form.querySelector('form')!.requestSubmit()
  const conflict = await vi.waitFor(() => {
    const dialog = Array.from(document.querySelectorAll('.ipe-quick-redirect-conflict')).at(-1)
    expect(dialog).toBeDefined()
    return dialog!
  })
  expect(wiki.pages.get(from)?.revisions.at(-1)?.content).toBe('Original description')
  return conflict
}

it('offers Quick Edit, but not Quick Delete to a user without the delete right', async () => {
  vi.spyOn(ipe.wiki, 'hasRight').mockReturnValue(false)
  const open = vi.spyOn(ipe.quickEditUI, 'open').mockResolvedValue(undefined)
  const conflict = await submit()
  expect(button(conflict, ipe.$('quickRedirectUI.conflict.quickDelete'))).toBeUndefined()
  button(conflict, ipe.$('quickRedirectUI.conflict.quickEdit'))!.click()
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ title: source, summary }))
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
  const reason = confirmation.querySelector<HTMLInputElement>('input[name=reason]')!
  reason.value = 'Custom deletion reason'
  reason.dispatchEvent(new Event('input', { bubbles: true }))
  button(confirmation, ipe.$('quickRedirectUI.conflict.delete'))!.click()
  await vi.waitFor(() => {
    expect(deletes).toHaveLength(1)
    expect(document.body.textContent).toContain(ipe.$('quickRedirectUI.conflict.deleted'))
  })
  expect(deletes[0].get('pageid')).toBe(String(pageId))
  expect(deletes[0].get('reason')).toBe('Custom deletion reason')
  const lookup = wiki.requests.find(
    (request) => request.prop === 'info' && request.titles === source
  )
  expect(lookup).toBeDefined()
  for (const key of ['tllimit', 'tilimit', 'imlimit', 'piprop', 'rvprop', 'rvslots']) {
    expect(lookup).not.toHaveProperty(key)
  }
  expect(wiki.pages.has(source)).toBe(false)
  expect(wiki.requests.filter((request) => request.action === 'edit')).toHaveLength(1)
})

it('uses the ordinary warning when deleting a non-file source', async () => {
  const conflict = await submit(article)
  button(conflict, $('quickDelete'))!.click()
  await vi.waitFor(() => {
    const dialog = document.querySelector('.ipe-quick-redirect-delete')
    expect(dialog?.textContent).toContain($('confirm', { from: article }))
    expect(dialog?.textContent).not.toContain($('confirmFile', { from: article }))
  })
})

it('closes the conflict dialog when the source disappears, leaving the redirect form open', async () => {
  const conflict = await submit()
  wiki.delete(source)
  button(conflict, $('quickDelete'))!.click()
  await vi.waitFor(() => {
    expect(document.body.textContent).toContain($('missing'))
    expect(document.querySelector('.ipe-quick-redirect-conflict')).toBeNull()
  })
  expect(document.querySelector('.ipe-quick-redirect-delete')).toBeNull()
  expect(document.querySelector('.ipe-quick-redirect form')).not.toBeNull()
})

it('shows deletion errors and restores the confirmation controls', async () => {
  const remove = vi.spyOn(ipe.wikiPage.WikiPage.prototype, 'delete')
  let reject!: (error: Error) => void
  remove.mockImplementation(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail
      })
  )
  const conflict = await submit()
  button(conflict, $('quickDelete'))!.click()
  const confirmation = await vi.waitFor(() => {
    const dialog = document.querySelector('.ipe-quick-redirect-delete')
    expect(dialog).not.toBeNull()
    return dialog!
  })
  const confirm = button(confirmation, $('delete'))!
  confirm.click()
  expect(confirm.disabled).toBe(true)
  reject(new Error('Deletion refused by the wiki'))
  await vi.waitFor(() => {
    expect(document.body.textContent).toContain('Deletion refused by the wiki')
    expect(confirm.disabled).toBe(false)
  })
  expect(wiki.pages.has(source)).toBe(true)
})
