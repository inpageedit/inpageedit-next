import type { InPageEdit } from '@inpageedit/core'
import { setupMockWiki } from '../../../../packages/core/dev/mock.js'

/**
 * Run the real autoloader against an in-memory wiki, so visitors can try IPE on the docs site.
 * Configuration goes through `__IPE_MODULES__`, the same path wiki users have.
 */
export async function useMockInPageEdit(): Promise<InPageEdit> {
  setupMockWiki()
  // Pushed, not assigned: page components (the spotlight) may have queued modules already
  ;(window.__IPE_MODULES__ ||= []).push(function docsSiteDemo(ctx: InPageEdit) {
    // Never send usage data from the docs site
    ctx.preferences.lock('analytics', { enabled: false })
    // The docs theme reads IPE's tokens (theme/brick.scss), so IPE's light/dark must follow
    // VitePress's `html.dark` by default, or the site would mix two palettes
    ctx.preferences.setDefaults('theme', { theme: 'site' })
    ctx.inject(['theme'], (ctx) => {
      let observer: MutationObserver | undefined
      ctx.theme.registerSiteThemeAdapter({
        name: 'VitePress',
        match: () => true,
        getCurrentTheme: () =>
          document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        startObserving(onChange) {
          observer ??= new MutationObserver(onChange)
          observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class'],
          })
        },
        stopObserving() {
          observer?.disconnect()
          observer = undefined
        },
      })
    })
    // Docs URLs are not wiki links, so after VitePress navigates (pushState) the current page
    // would resolve to no title and every editing tool would turn disabled. Keep pretending each
    // docs page is the mock "Example"; prepended so the tools re-check against it.
    ctx.inject(['currentPage', 'wikiTitle'], (ctx) => {
      ctx.on(
        'current-page/changed',
        () => void (ctx.currentPage.wikiTitle = ctx.wikiTitle.newTitle('Example')),
        { prepend: true }
      )
    })
    ctx.on('quick-edit-ui/opened', (view) => {
      const notice = document.createElement('div')
      notice.textContent =
        "This is a simulated interface. Feel free to click the Save button -- it won't break anything."
      notice.style.cssText =
        'background: #f0f0f0; border-radius: 0.5em; margin-bottom: 1em; color: #333; border-left: 6px solid #007bff; padding: 0.5em; padding-left: 1.5em; font-size: 14px;'
      view.slots.notices.append(notice)
    })
  })
  await import('@inpageedit/core/style.css')
  await import('@inpageedit/core')
  return window.ipe!
}
