import type { InPageEdit } from '@inpageedit/engine'
import type { CustomIPEModal } from '../services/modal'
import './Lightbox.scss'

/** Borderless window with the picture at `src` at full size; any click or Esc closes it. */
export function showLightbox(ctx: InPageEdit, src: string, alt = ''): CustomIPEModal {
  const img = Object.assign(document.createElement('img'), { src, alt })
  const modal = ctx.modal.show({
    className: 'ipe-lightbox',
    sizeClass: 'auto',
    center: true,
    outSideClose: true,
    content: img,
  })
  // The window spans more than the picture: a click anywhere in it closes, like the backdrop
  modal.get$window().addEventListener('click', () => modal.close())
  return modal
}
