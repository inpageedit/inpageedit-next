import { render, type JSX } from '@solidjs/web'
import type { IPEModal } from '@inpageedit/modal'

/**
 * Render a Solid tree into a detached `display: contents` element for a modal's title or
 * content. The tree is disposed when the modal is destroyed.
 */
export function modalNode(code: () => JSX.Element, modal: IPEModal): HTMLElement {
  const el = document.createElement('div')
  el.style.display = 'contents'
  const dispose = render(code, el)
  modal.on(modal.Event.Destroy, () => void dispose())
  return el
}

/**
 * Empty slot containers for an `*-ui/opened` event: `<div class="ipe-slot {block}__slot
 * {block}__slot--{name}" data-ipe-slot="{name}">`. Mount them as static nodes so Solid never
 * re-renders their content; slots are the stable contract for other plugins. An empty slot is
 * not displayed (`.ipe-slot:empty`), so it adds no gap to the layout around it.
 */
export function createSlots<K extends string>(block: string, names: readonly K[]) {
  const slots = {} as Record<K, HTMLElement>
  for (const name of names) {
    const el = document.createElement('div')
    el.className = `ipe-slot ${block}__slot ${block}__slot--${name}`
    el.dataset.ipeSlot = name
    slots[name] = el
  }
  return slots
}
