import { Show } from 'solid-js'
import './FileLinks.scss'

/**
 * Buttons for a wiki file (`.ipe-file-links`): insert `[[File:…]]` (when `onInsert` is given) and
 * copy the name, `[[File:…]]` or `[[File:…|thumb]]`. Labels come from the calling plugin.
 */
export function FileLinks(props: {
  filename: string
  /** Prefixed title as the wiki writes it (e.g. `文件:A.png`); defaults to `File:<filename>` */
  title?: string
  labels: { insert: string; copy: string; filename: string }
  onCopy: (text: string) => void
  onInsert?: (text: string) => void
}) {
  const link = (suffix = '') => `[[${props.title ?? `File:${props.filename}`}${suffix}]]`
  return (
    <div class="ipe-file-links">
      <Show when={props.onInsert}>
        {(insert) => (
          <button
            type="button"
            class="ipe-modal-btn ipe-is-primary"
            onClick={() => insert()(link())}
          >
            {props.labels.insert}
          </button>
        )}
      </Show>
      <div class="ipe-file-links__copy">
        <span class="ipe-file-links__label">{props.labels.copy}</span>
        <div class="ipe-file-links__group">
          <button type="button" onClick={() => props.onCopy(props.filename)}>
            {props.labels.filename}
          </button>
          <button type="button" onClick={() => props.onCopy(link())}>
            <code>[[File]]</code>
          </button>
          <button type="button" onClick={() => props.onCopy(link('|thumb'))}>
            <code>|thumb</code>
          </button>
        </div>
      </div>
    </div>
  )
}
