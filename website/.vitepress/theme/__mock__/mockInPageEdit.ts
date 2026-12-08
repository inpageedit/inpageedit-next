import type { InPageEdit } from '@inpageedit/core'
import { setupMockWiki } from '../../../../packages/core/dev/mock.js'

/**
 * Run the real autoloader against an in-memory wiki, so visitors can try IPE on the docs site.
 * Configuration goes through `__IPE_MODULES__`, the same path wiki users have.
 */
export async function useMockInPageEdit(): Promise<InPageEdit> {
  setupMockWiki()
  window.__IPE_MODULES__ = [
    function docsSiteDemo(ctx: InPageEdit) {
      // Never send usage data from the docs site
      ctx.preferences.lock('analytics', { enabled: false })
      ctx.on('quick-edit-ui/opened', (view) => {
        const notice = document.createElement('div')
        notice.textContent =
          "This is a simulated interface. Feel free to click the Save button -- it won't break anything."
        notice.style.cssText =
          'background: #f0f0f0; border-radius: 0.5em; margin-bottom: 1em; color: #333; border-left: 6px solid #007bff; padding: 0.5em; padding-left: 1.5em; font-size: 14px;'
        view.slots.notices.append(notice)
      })
    },
  ]
  await import('@inpageedit/core/style.css')
  await import('@inpageedit/core')
  return window.ipe!
}
