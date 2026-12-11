// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

let ipe: ReturnType<typeof createBrowserInPageEdit>
let wiki: ReturnType<typeof setupMockWiki>
let fetch: typeof window.fetch

beforeEach(async () => {
  fetch = window.fetch
  wiki = setupMockWiki()
  wiki.write('Existing', 'original')
  ipe = createBrowserInPageEdit({ page: readPageContext() })
  ipe.plugin(OfficialFeatures)
  await ipe.start()
  await ipe.ready
})

afterEach(async () => {
  vi.restoreAllMocks()
  await ipe.stop()
  window.fetch = fetch
})

/** Submit the form for an existing source and wait for the conflict dialog */
async function conflict(isFile = false) {
  const get = ipe.api.get.bind(ipe.api)
  vi.spyOn(ipe.api, 'get').mockImplementation(((params: Record<string, unknown>, ...rest: []) =>
    params.prop === 'imageinfo'
      ? Promise.resolve({
          data: { query: { pages: [{ ns: 6, imagerepository: isFile ? 'local' : '' }] } },
        })
      : get(params as never, ...rest)) as typeof ipe.api.get)
  const events: { isFile: boolean }[] = []
  ipe.on('quick-redirect-ui/conflict', (payload) => void events.push(payload))
  ipe.quickRedirectUI
    .open({ from: 'Existing', to: 'Target' })
    .get$window()
    .querySelector('form')!
    .requestSubmit()
  const dialog = await vi.waitFor(() => {
    const el = document.querySelector<HTMLElement>('.ipe-quick-redirect-conflict')
    expect(el).not.toBeNull()
    return el!
  })
  const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('.ipe-modal-modal__footer button')]
  return { dialog, buttons, events }
}

const content = () => wiki.pages.get('Existing')!.revisions.at(-1)!.content

it('asks before overwriting an existing source, and overwrites only on request', async () => {
  const { buttons, events } = await conflict()
  expect(content()).toBe('original')
  expect(events).toHaveLength(1)
  // Overwrite, Quick Edit, Cancel
  buttons[0].click()
  await vi.waitFor(() => expect(content()).toBe('#REDIRECT [[:Target]]'))
})

it('leaves the source alone on cancel and opens it in Quick Edit on request', async () => {
  const open = vi.spyOn(ipe.quickEditUI, 'open').mockResolvedValue(undefined as never)
  const first = await conflict()
  first.buttons[2].click()
  expect(content()).toBe('original')
  first.dialog.remove()

  const second = await conflict()
  second.buttons[1].click()
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ title: 'Existing' }))
  expect(content()).toBe('original')
})

it('warns about a source with an uploaded file only', async () => {
  const plain = await conflict(false)
  expect(plain.events[0].isFile).toBe(false)
  const plainParagraphs = plain.dialog.querySelectorAll('p').length
  plain.dialog.remove()

  const file = await conflict(true)
  expect(file.events[0].isFile).toBe(true)
  expect(file.dialog.querySelectorAll('p').length).toBe(plainParagraphs + 1)
})
