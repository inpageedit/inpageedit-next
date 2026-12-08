import type { InPageEdit } from '@inpageedit/engine'

/**
 * Bridge to MediaWiki's `wikipage.content` hook, the one `mw` API (besides `InPageEdit.ready`)
 * the browser layer uses: gadgets initialise collapsibles, tabs etc. through it, and MediaWiki
 * fires it for content it replaces itself (live preview, ajax). Everything goes through RLQ,
 * so it waits for `mw` without blocking startup, and is a no-op where `mw` never loads.
 */
function whenMw(callback: (mw: any, jQuery: any) => void) {
  const w = window as any
  ;(w.RLQ ||= []).push(() => {
    if (w.mw?.hook) callback(w.mw, w.jQuery)
  })
}

/** Let gadgets enhance HTML that IPE rendered (e.g. a preview). */
export function fireWikipageContent(element: HTMLElement) {
  whenMw((mw, jQuery) => mw.hook('wikipage.content').fire(jQuery ? jQuery(element) : element))
}

/** Run `callback` whenever MediaWiki (or a gadget) announces new page content. Removed with `ctx`. */
export function onWikipageContent(ctx: InPageEdit, callback: (element: HTMLElement) => void) {
  const handler = ($content: any) => {
    const element = $content?.[0] ?? $content
    if (element instanceof HTMLElement) callback(element)
  }
  let disposed = false
  let mwRef: any
  whenMw((mw) => {
    if (disposed) return
    mwRef = mw
    mw.hook('wikipage.content').add(handler)
  })
  ctx.effect(() => () => {
    disposed = true
    mwRef?.hook('wikipage.content').remove(handler)
  })
}
