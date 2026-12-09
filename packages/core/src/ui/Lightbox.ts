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

/** Pictures open in the lightbox; other files in quick preview, or a new tab without it. */
export function openFile(ctx: InPageEdit, file: { url: string; mime?: string; title: string }) {
  if (file.mime?.startsWith('image/') && !file.mime.includes('pdf'))
    return void showLightbox(ctx, file.url, file.title)
  const quickPreviewUI = ctx.get('quickPreviewUI')
  if (quickPreviewUI) void quickPreviewUI.previewFile(file.url, file.title)
  else window.open(file.url, '_blank', 'noopener')
}
