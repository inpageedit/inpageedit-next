// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { setupMockWiki } from '../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../browser'

it('labels close buttons in the interface language unless the caller names them', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    await ipe.i18n.setLanguage('zh-hant')

    const closeLabel = (window: HTMLElement) =>
      window.querySelector('.ipe-modal-modal__close')?.getAttribute('aria-label')
    const localized = ipe.$('std.close')
    expect(localized).not.toBe('Close')
    expect(closeLabel(ipe.modal.show({ title: 'Example' }).get$window())).toBe(localized)
    expect(closeLabel(ipe.modal.notify('error', { content: 'Example' }).get$window())).toBe(
      localized
    )
    const custom = ipe.modal.createObject({ closeLabel: 'Custom label' }).init()
    expect(closeLabel(custom.get$window())).toBe('Custom label')

    // Malformed and non-object JSON both reject with the localized message
    for (const text of ['{', '[]']) {
      await expect(ipe.prefSync.importJSON(text)).rejects.toThrow(ipe.$('prefSync.invalidJson'))
    }
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
