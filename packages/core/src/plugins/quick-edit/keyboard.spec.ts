// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'

function setInnerHeight(px: number) {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: px, writable: true })
}

function mockNarrowScreen(realMatchMedia: typeof window.matchMedia) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
    query === '(max-width: 600px)'
      ? ({
          matches: true,
          media: query,
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
          dispatchEvent: () => true,
        } as MediaQueryList)
      : realMatchMedia.call(window, query)
  )
}

it('marks the window keyboard-open while editing and the layout viewport is shrunk', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  const realInnerHeight = window.innerHeight
  const realMatchMedia = window.matchMedia
  try {
    mockNarrowScreen(realMatchMedia)
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')

    const $window = view.modal.get$window()
    const base = window.innerHeight
    // happy-dom moves focus to a stray BUTTON on its own; pin activeElement to the textarea so
    // the focus check models a real keyboard instead of the test environment.
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(view.textarea)
    view.textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    setInnerHeight(base - 200)
    window.dispatchEvent(new Event('resize'))
    await vi.waitFor(() => expect($window.classList.contains('ipe-is-keyboard-open')).toBe(true))

    setInnerHeight(base)
    window.dispatchEvent(new Event('resize'))
    await vi.waitFor(() => expect($window.classList.contains('ipe-is-keyboard-open')).toBe(false))
  } finally {
    vi.restoreAllMocks()
    setInnerHeight(realInnerHeight)
    await ipe.stop()
    window.fetch = fetch
  }
})

it('ignores a shrunk viewport when focus is outside the window', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  const realInnerHeight = window.innerHeight
  const realMatchMedia = window.matchMedia
  try {
    mockNarrowScreen(realMatchMedia)
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    const view = await ipe.quickEditUI.open({ title: 'Example', reloadAfterSave: false })
    if (!view) throw new Error('Quick Edit did not open')

    const $window = view.modal.get$window()
    const base = window.innerHeight
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(document.body)
    document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))

    setInnerHeight(base - 200)
    window.dispatchEvent(new Event('resize'))
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    expect($window.classList.contains('ipe-is-keyboard-open')).toBe(false)
  } finally {
    vi.restoreAllMocks()
    setInnerHeight(realInnerHeight)
    await ipe.stop()
    window.fetch = fetch
  }
})
