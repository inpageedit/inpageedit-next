/**
 * Dev server only (vite.config.ts imports it ahead of the autoloader): keep core's own
 * stylesheets where a release keeps style.css, at the head of IPE's style slot.
 *
 * Vite appends each <style> to the end of <head>, after every market plugin stylesheet, so in dev
 * core wins every tie with a plugin while in a release the plugin wins: a skin that works on a
 * wiki looks broken here. Core's styles move in front of the first plugin stylesheet instead.
 */
import { styleSlotAnchor } from '../src/services/resource-loader'

/** Styles of core and of the modal package; not the dev pages' own (dev/*.scss) */
const CORE_STYLE = /\/packages\/(?:core\/src|modal)\//

function isCoreStyle(node: Node): node is HTMLStyleElement {
  return (
    node instanceof HTMLStyleElement && CORE_STYLE.test(node.getAttribute('data-vite-dev-id') ?? '')
  )
}

/** Front of the slot: the first plugin stylesheet, or the slot's end when there is none */
function slotFront(): Element {
  return document.head.querySelector('link[data-ipe^="style:"]') ?? styleSlotAnchor()
}

function place(style: HTMLStyleElement) {
  const front = slotFront()
  // Already ahead of it: leave it, or the move would wake the observer again
  if (style.compareDocumentPosition(front) & Node.DOCUMENT_POSITION_FOLLOWING) return
  front.before(style)
}

// Before front, one after another: core keeps its own cascade order
document.head.querySelectorAll('style[data-vite-dev-id]').forEach((node) => {
  if (isCoreStyle(node)) place(node)
})
new MutationObserver((records) => {
  for (const record of records)
    record.addedNodes.forEach((node) => isCoreStyle(node) && place(node))
}).observe(document.head, { childList: true })
