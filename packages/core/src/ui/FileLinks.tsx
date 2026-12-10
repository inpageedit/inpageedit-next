import { Show } from 'solid-js'
import './FileLinks.scss'

/**
 * Insert or copy wikitext for a file, using the full title when known, or copy its bare name.
 */
export function FileLinks(props: {
  filename: string
  title?: string
  labels: { insert: string; copy: string; filename: string }
  onCopy: (text: string) => void
  onInsert?: (text: string) => void
}) {
  const title = () => {
    const candidate = props.title?.trim() ?? ''
    const colon = candidate.indexOf(':')
    return colon > 0 && candidate.slice(colon + 1).trim() ? candidate : `File:${props.filename}`
  }
  const link = (suffix = '') => `[[${title()}${suffix}]]`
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
            <code>{`[[${title().split(':', 1)[0]}]]`}</code>
          </button>
          <button type="button" onClick={() => props.onCopy(link('|thumb'))}>
            <code>|thumb</code>
          </button>
        </div>
      </div>
    </div>
  )
}
