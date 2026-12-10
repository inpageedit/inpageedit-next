// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { setupMockWiki } from '../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../browser'

it('localizes close controls, preference import errors, and Hong Kong upload wording', async () => {
  const fetch = window.fetch
  setupMockWiki()
  const ipe = createBrowserInPageEdit({ page: readPageContext() })
  try {
    ipe.plugin(OfficialFeatures)
    await ipe.start()
    await ipe.ready
    await ipe.i18n.setLanguage('zh-hk')

    const modal = ipe.modal.show({ title: 'Example' })
    const toast = ipe.modal.notify('error', { content: 'Example' })
    const custom = ipe.modal.createObject({ closeLabel: 'Custom label' }).init()
    const closeLabel = (window: HTMLElement) =>
      window.querySelector('.ipe-modal-modal__close')?.getAttribute('aria-label')
    expect(closeLabel(modal.get$window())).toBe('關閉')
    expect(closeLabel(toast.get$window())).toBe('關閉')
    expect(closeLabel(custom.get$window())).toBe('Custom label')
    expect(ipe.$('quickUsageUI.upload')).toBe('上載')
    expect(ipe.$('quickUsageUI.overwrite')).toBe('覆蓋上載')
    await expect(ipe.prefSync.importJSON('[]')).rejects.toThrow('偏好設定必須是有效的 JSON 物件。')
    await expect(ipe.prefSync.importJSON('{')).rejects.toThrow('偏好設定必須是有效的 JSON 物件。')

    await ipe.i18n.setLanguage('zh-tw')
    expect(ipe.$('quickUsageUI.upload')).toBe('上傳')
  } finally {
    await ipe.stop()
    window.fetch = fetch
  }
})
